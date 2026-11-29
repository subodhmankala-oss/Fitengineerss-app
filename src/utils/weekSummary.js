import { getLocalDateString, parseLocalDateString } from './dateUtils';

const shiftDays = (dateStr, days) => {
  const d = parseLocalDateString(dateStr);
  d.setDate(d.getDate() + days);
  return getLocalDateString(d);
};

/**
 * Everything the coach's Weekly tab shows, from the Mon→Sun `weekDays` of the
 * viewed week and the per-date sessions (each with `sets`, `volume`,
 * `caloriesBurned`). `lastWeekSets` lines up day for day with `sets`.
 * `changePct` compares sets with the same days of the week before — for the
 * current week only the days up to today, so a Wednesday isn't measured
 * against a full week. null when last week had nothing to compare with.
 */
export function buildWeekSummary(weekDays, groupedByDate, todayStr = getLocalDateString()) {
  const sets = weekDays.map(d => groupedByDate[d]?.sets || 0);
  const lastWeekSets = weekDays.map(d => groupedByDate[shiftDays(d, -7)]?.sets || 0);
  let days = 0, volume = 0, kcal = 0;
  weekDays.forEach(d => {
    const s = groupedByDate[d];
    if (!s) return;
    days += 1;
    volume += s.volume || 0;
    kcal += s.caloriesBurned || 0;
  });
  const upto = weekDays.filter(d => d <= todayStr).length;
  const thisSum = sets.slice(0, upto).reduce((a, b) => a + b, 0);
  const lastSum = lastWeekSets.slice(0, upto).reduce((a, b) => a + b, 0);
  const changePct = lastSum > 0 ? Math.round(((thisSum - lastSum) / lastSum) * 100) : null;
  return {
    sets,
    lastWeekSets,
    days,
    totalSets: sets.reduce((a, b) => a + b, 0),
    volume: Math.round(volume),
    kcal: Math.round(kcal),
    changePct,
  };
}
