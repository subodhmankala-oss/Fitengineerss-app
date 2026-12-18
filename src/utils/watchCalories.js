// When a workout is saved on the iPhone, Apple Health may hold the watch's own
// calories and heart rate for the workout's start-to-finish window. This
// decides whether that watch number is good enough to replace the calculated
// one (from the sets ticked, utils/liveWorkoutTimer.js).
//
// A watch only records heart rate densely when a workout is started on it. With
// no workout running it samples every few minutes, and the calories it writes
// for that time are far too low. So a thin reading is not trusted: the
// calculated number stays. Strict on purpose; loosen it here if needed.
export const MIN_HR_SAMPLES = 20;
// The watch number is ignored when it is under half or over three times the
// calculated one: far under means the watch wasn't really recording, far over
// usually means another workout (a run) overlaps the window.
export const MIN_RATIO = 0.5;
export const MAX_RATIO = 3;

/**
 * stats: { kcal, avgHr, maxHr, hrCount } from Health, or null.
 * Returns { kcal, avgHr, maxHr } to use, or null to keep the calculated number.
 */
export function pickWatchStats(stats, calculatedKcal) {
  if (!stats) return null;
  const { kcal, avgHr, maxHr, hrCount } = stats;
  if (![kcal, avgHr, maxHr, hrCount].every(Number.isFinite)) return null;
  if (hrCount < MIN_HR_SAMPLES || avgHr <= 0 || kcal <= 0) return null;
  if (Number.isFinite(calculatedKcal) && calculatedKcal > 0) {
    const ratio = kcal / calculatedKcal;
    if (ratio < MIN_RATIO || ratio > MAX_RATIO) return null;
  }
  return { kcal: Math.round(kcal), avgHr: Math.round(avgHr), maxHr: Math.round(maxHr) };
}

// The label a saved workout gets: heart rate saved with it means the watch
// measured it (heart rate is only ever stored from a watch).
export const isWatchMeasured = (avgHeartRate) => Number.isFinite(avgHeartRate) && avgHeartRate > 0;

// Day totals can mix workouts the watch measured with ones it did not.
export function calorieSource(watchSessions, sessions) {
  if (!sessions || !watchSessions) return 'calculated';
  return watchSessions >= sessions ? 'watch' : 'mixed';
}
