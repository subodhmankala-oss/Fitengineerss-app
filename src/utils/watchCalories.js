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

// The workout's real window in ms, for asking Health about it: from the timer's
// start to just after the last ticked set (not the moment Save was pressed,
// which can be long after the workout, with a walk home counted in between).
// null when there is no timer start or the window is too short to mean anything.
const TAIL_MS = 2 * 60 * 1000;
export const MIN_WINDOW_MS = 5 * 60 * 1000;
export function sessionWindowMs(exercises, startMs, nowMs = Date.now()) {
  if (!Number.isFinite(startMs) || startMs <= 0) return null;
  let last = 0;
  (exercises || []).forEach((ex) => (ex.sets || []).forEach((s) => {
    if (s.isCompleted && Number.isFinite(s.completedAt) && s.completedAt > last) last = s.completedAt;
  }));
  const end = last > startMs ? Math.min(nowMs, last + TAIL_MS) : nowMs;
  return end - startMs >= MIN_WINDOW_MS ? { start: startMs, end } : null;
}

// Same window as the ISO strings saved on workout_logs (started_at / ended_at).
export function sessionWindowIso(exercises, startMs, nowMs) {
  const w = sessionWindowMs(exercises, startMs, nowMs);
  return { startedAt: w ? new Date(w.start).toISOString() : null, endedAt: w ? new Date(w.end).toISOString() : null };
}
