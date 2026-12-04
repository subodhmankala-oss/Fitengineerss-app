import { buildSessionStatPhrase } from './liveWorkoutTimer';

const nameKey = (s) => String(s || '').trim().toLowerCase();
const shortDate = (d) => {
  if (!d) return '';
  const dt = new Date(String(d).length === 10 ? `${d}T00:00:00` : d);
  return Number.isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

// Splits coach plans into to-do (never logged) and done (logged at least
// once, by plan name). `logs` is newest first, so the first match is the
// latest time the plan was done.
export function splitCoachPlans(plans, logs) {
  const todo = [];
  const done = [];
  for (const plan of plans || []) {
    const key = nameKey(plan.planName);
    const sessions = (logs || []).filter(s => nameKey(s.planName) === key);
    if (sessions.length === 0) todo.push({ plan });
    else done.push({ plan, latest: sessions[0], timesDone: sessions.length });
  }
  done.sort((a, b) => String(b.latest.date || '').localeCompare(String(a.latest.date || '')));
  return { todo, done };
}

export function planSizeLine(plan) {
  const exercises = plan.exercises || [];
  const sets = exercises.reduce((n, ex) => n + (ex.sets?.length || 0), 0);
  const bits = [`${exercises.length} exercise${exercises.length === 1 ? '' : 's'}`];
  if (sets > 0) bits.push(`${sets} sets`);
  const sent = shortDate(plan.createdAt);
  if (sent) bits.push(`sent ${sent}`);
  return bits.join(' · ');
}

export function doneLine({ latest, timesDone }) {
  if (timesDone > 1) return `Done ×${timesDone} · last ${shortDate(latest.date)}`;
  const stats = buildSessionStatPhrase(latest.durationSeconds ?? null, latest.caloriesBurned ?? null).replace(' and ', ' · ');
  return [`Done ${shortDate(latest.date)}`, stats].filter(Boolean).join(' · ');
}

// "3 × 12" when every set has the same reps, else "3 × 8–12"; a timed set
// shows seconds.
export function setsLabel(ex) {
  const sets = ex.sets || [];
  if (sets.length === 0) return '';
  const reps = sets.map(s => parseInt(s.reps, 10)).filter(n => Number.isFinite(n) && n > 0);
  const secs = sets.map(s => parseInt(s.duration ?? s.seconds, 10)).filter(n => Number.isFinite(n) && n > 0);
  const range = (ns, unit = '') => {
    const lo = Math.min(...ns);
    const hi = Math.max(...ns);
    return lo === hi ? `${lo}${unit}` : `${lo}–${hi}${unit}`;
  };
  if (reps.length) return `${sets.length} × ${range(reps)}`;
  if (secs.length) return `${sets.length} × ${range(secs, ' s')}`;
  return `${sets.length} set${sets.length === 1 ? '' : 's'}`;
}
