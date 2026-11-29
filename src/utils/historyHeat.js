// Monthly History "heat calendar": each logged day gets a level 1–4 by how
// hard it was compared with the hardest day of that month. Effort is kcal
// when the month has any (cardio days count too), else sets.

const pad = n => String(n).padStart(2, '0');
export const monthDateStr = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`;

/** Totals for one calendar month (year, 0-based month). Days after todayStr are skipped. */
export function monthTotals(byDate, year, month, todayStr) {
  const days = new Date(year, month + 1, 0).getDate();
  let volume = 0, sets = 0, workouts = 0, kcal = 0;
  for (let d = 1; d <= days; d++) {
    const key = monthDateStr(year, month, d);
    if (todayStr && key > todayStr) break;
    const s = byDate[key];
    if (!s) continue;
    volume += s.volume || 0;
    sets += s.sets || 0;
    kcal += s.kcal || 0;
    workouts += 1;
  }
  return { volume: Math.round(volume), sets, workouts, kcal: Math.round(kcal) };
}

/** { dateStr: 1..4 } for every logged day of the month. */
export function heatLevels(byDate, year, month) {
  const days = new Date(year, month + 1, 0).getDate();
  const entries = [];
  for (let d = 1; d <= days; d++) {
    const key = monthDateStr(year, month, d);
    if (byDate[key]) entries.push([key, byDate[key]]);
  }
  const useKcal = entries.some(([, s]) => (s.kcal || 0) > 0);
  const effort = s => (useKcal ? s.kcal || 0 : s.sets || 0);
  const max = Math.max(0, ...entries.map(([, s]) => effort(s)));
  const out = {};
  entries.forEach(([key, s]) => {
    const r = max > 0 ? effort(s) / max : 0;
    out[key] = r > 0.75 ? 4 : r > 0.5 ? 3 : r > 0.25 ? 2 : 1;
  });
  return out;
}

/**
 * Change in kg lifted vs the previous month, as a whole percent. Null when
 * there's nothing fair to compare (no previous kg, or nothing lifted yet).
 * For the current month the previous month is cut at the same day number, so
 * "Nov 1–29" is compared with "Oct 1–29", not the whole of October.
 */
export function volumeChangePct(byDate, year, month, todayStr) {
  const cur = monthTotals(byDate, year, month, todayStr);
  const py = month === 0 ? year - 1 : year;
  const pm = month === 0 ? 11 : month - 1;
  const isCurrent = todayStr && todayStr.slice(0, 7) === `${year}-${pad(month + 1)}`;
  const cut = isCurrent ? monthDateStr(py, pm, Math.min(Number(todayStr.slice(8, 10)), new Date(py, pm + 1, 0).getDate())) : null;
  const prev = monthTotals(byDate, py, pm, cut);
  if (!prev.volume || !cur.volume) return null;
  return Math.round(((cur.volume - prev.volume) / prev.volume) * 100);
}
