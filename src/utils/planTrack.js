import { buildSessionStatPhrase } from './liveWorkoutTimer';

// The start screen's program track: the coach's plans as steps in the order
// they're meant to be done (Day 1 → Day 2 → Day 3), each marked done or new,
// with one step flagged "up next".

const nameKey = (s) => String(s || '').trim().toLowerCase();
const shortDate = (d) => {
  if (!d) return '';
  const dt = new Date(String(d).length === 10 ? `${d}T00:00:00` : d);
  return Number.isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const created = (p) => Date.parse(p?.createdAt || '') || 0;

// "Full Body – Day 3" → { program: 'full body', day: 3 }. Null when the name
// has no trailing day number.
export function parseDay(name) {
  const m = String(name || '').trim().match(/^(.*?)[\s\-–—:·|]*\bday\s*(\d{1,2})$/i);
  if (!m) return null;
  return { program: nameKey(m[1]), day: Number(m[2]) };
}

/**
 * plans: the coach's plans for this client. logs: their saved sessions
 * ({ planName, date, durationSeconds, caloriesBurned }), any order.
 *
 * When the newest plan is a "… Day N", the track is every plan of that
 * program, sorted by day. Otherwise it's the latest `max` plans in the order
 * they were sent. Up next = the first step never done; when all are done,
 * the one done longest ago, so the program loops by itself.
 */
export function buildPlanTrack(plans, logs, { max = 7 } = {}) {
  // One plan per name — the newest copy wins.
  const byName = new Map();
  for (const p of plans || []) {
    const key = nameKey(p?.planName);
    if (!key) continue;
    const prev = byName.get(key);
    if (!prev || created(p) >= created(prev)) byName.set(key, p);
  }
  const unique = [...byName.values()];
  if (unique.length === 0) return { steps: [], upNext: 0 };

  const newest = unique.reduce((a, b) => (created(b) > created(a) ? b : a));
  const newestDay = parseDay(newest.planName);
  let picked;
  if (newestDay) {
    picked = unique
      .filter(p => parseDay(p.planName)?.program === newestDay.program)
      .sort((a, b) => parseDay(a.planName).day - parseDay(b.planName).day);
  } else {
    picked = [...unique].sort((a, b) => created(a) - created(b)).slice(-max);
  }

  const newestFirst = [...(logs || [])].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const steps = picked.map(plan => {
    const sessions = newestFirst.filter(s => nameKey(s.planName) === nameKey(plan.planName));
    const day = newestDay ? parseDay(plan.planName)?.day : null;
    const label = day != null ? `Day ${day}` : plan.planName;
    if (sessions.length === 0) {
      return { plan, label, status: 'new', note: 'Not done yet', timesDone: 0, lastDate: null, lastStats: '' };
    }
    const latest = sessions[0];
    const when = shortDate(latest.date);
    return {
      plan, label, status: 'done',
      timesDone: sessions.length,
      lastDate: String(latest.date || '').slice(0, 10),
      note: sessions.length > 1 ? `Done ×${sessions.length} · last ${when}` : `Done ${when}`,
      short: sessions.length > 1 ? `Done ×${sessions.length}` : `Done ${when}`,
      lastStats: buildSessionStatPhrase(latest.durationSeconds ?? null, latest.caloriesBurned ?? null).replace(' and ', ' · '),
    };
  });

  let upNext = steps.findIndex(s => s.status === 'new');
  if (upNext === -1) {
    upNext = steps.reduce((best, s, i) => (s.lastDate < steps[best].lastDate ? i : best), 0);
  }
  return { steps, upNext, isProgram: Boolean(newestDay) };
}

// One exercise line for the start screen's list: "4 × 8" (or "3 × 8–12"),
// plus the client's last weight for it, else the plan's own.
export function exerciseLine(ex, lastKgByName = {}) {
  const sets = (ex?.sets || []).filter(s => !s?.isWarmup && s?.setType !== 'warmup');
  const count = sets.length || (ex?.sets || []).length;
  const reps = sets.map(s => Number(s?.reps)).filter(n => Number.isFinite(n) && n > 0);
  let main = `${count} set${count === 1 ? '' : 's'}`;
  if (reps.length) {
    const lo = Math.min(...reps);
    const hi = Math.max(...reps);
    main = `${count} × ${lo === hi ? lo : `${lo}–${hi}`}`;
  }
  const planKg = Math.max(0, ...sets.map(s => Number(s?.weight) || 0));
  const kg = lastKgByName[nameKey(ex?.name)] ?? (planKg > 0 ? planKg : null);
  return { main, kg: kg != null && kg > 0 ? kg : null };
}

// Last weight lifted per exercise (heaviest set on the latest day), from
// saved set rows ({ exercise_name, log_date, weight_kg }).
export function lastKgByExercise(rows) {
  const best = {};
  for (const r of rows || []) {
    const key = nameKey(r?.exercise_name);
    const kg = Number(r?.weight_kg);
    if (!key || !(kg > 0) || r?.set_type === 'warmup') continue;
    const date = String(r.log_date || '');
    const cur = best[key];
    if (!cur || date > cur.date || (date === cur.date && kg > cur.kg)) best[key] = { date, kg };
  }
  return Object.fromEntries(Object.entries(best).map(([k, v]) => [k, v.kg]));
}
