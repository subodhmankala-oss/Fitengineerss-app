// Heart rate by exercise, worked out from the watch's heart-rate points and the
// time each set was ticked. Pure, so it is tested without a phone.
//
//   samples:  [[ms, bpm], ...] oldest first (from Health, for the workout window)
//   setTimes: [{ name, times: [ms, ...] }] when each set of each exercise was ticked
//
// A set is ticked when it ends, so the minute after each tick is the rest. How
// far the heart rate falls in that rest is the recovery: a bigger drop, in a
// shorter rest, is a fitter heart.
import { getMuscleGroupsForExercise, getMuscleWeight } from './muscleGroups.js';

export const ZONES = [
  { key: 'light', label: 'Light', from: 0, color: '#60a5fa' },
  { key: 'moderate', label: 'Moderate', from: 0.6, color: '#34d399' },
  { key: 'hard', label: 'Hard', from: 0.7, color: '#fbbf24' },
  { key: 'peak', label: 'Peak', from: 0.8, color: '#f87171' },
];

// Max heart rate: 220 minus age; 190 when the age isn't known.
export const hrMaxFor = (age) => {
  const a = Number(age);
  return a >= 10 && a <= 90 ? 220 - Math.round(a) : 190;
};

export function zoneFor(bpm, hrMax) {
  if (!(bpm > 0) || !(hrMax > 0)) return null;
  const pct = bpm / hrMax;
  return [...ZONES].reverse().find((z) => pct >= z.from) || ZONES[0];
}

const inWindow = (samples, from, to) => samples.filter(([t]) => t >= from && t <= to);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

const S = 1000;
const MIN_REST_S = 15;          // a rest shorter than this can't show recovery
const SET_TAIL_S = 35;          // the next set starts about this long before it is ticked

function recoveryAfterSet(samples, tick, nextTick) {
  const peakPts = inWindow(samples, tick - 20 * S, tick + 10 * S);
  const restEnd = Math.min(tick + 90 * S, nextTick ? nextTick - SET_TAIL_S * S : tick + 90 * S);
  const restPts = inWindow(samples, tick + 10 * S, restEnd);
  if (peakPts.length < 1 || restPts.length < 2 || (restEnd - (tick + 10 * S)) < MIN_REST_S * S) return null;
  const peak = Math.max(...peakPts.map((p) => p[1]));
  const trough = Math.min(...restPts.map((p) => p[1]));
  return { drop: Math.max(0, peak - trough), restSec: nextTick ? Math.round((nextTick - tick) / S) : null };
}

export function verdictFor(drop, restSec) {
  if (drop == null) return null;
  if (drop >= 18) return { key: 'good', label: 'Rest just right' };
  if (restSec != null && restSec < 75) return { key: 'short', label: 'Rest a bit short' };
  return { key: 'slow', label: 'Slow to settle' };
}

// About 80 points across the workout, for the line.
function downsample(samples, startMs, endMs, n = 80) {
  if (!samples.length || endMs <= startMs) return [];
  const step = (endMs - startMs) / n;
  const out = [];
  for (let i = 0; i < n; i++) {
    const pts = inWindow(samples, startMs + i * step, startMs + (i + 1) * step);
    if (pts.length) out.push([Math.round((startMs + (i + 0.5) * step - startMs) / S), Math.round(mean(pts.map((p) => p[1])))]);
  }
  return out;
}

export function buildHeart({ samples, setTimes, startMs, endMs, hrMax }) {
  const pts = (samples || []).filter((p) => Array.isArray(p) && p[1] > 30 && p[1] < 230).sort((a, b) => a[0] - b[0]);
  if (pts.length < 10) return null;
  const all = [];
  (setTimes || []).forEach((ex) => (ex.times || []).forEach((t) => all.push(t)));
  const exercises = (setTimes || []).map((ex) => {
    const times = (ex.times || []).filter(Number.isFinite).sort((a, b) => a - b);
    if (!times.length) return null;
    const own = inWindow(pts, times[0] - 45 * S, times.at(-1) + 15 * S);
    const rec = times.map((t) => {
      const next = all.filter((x) => x > t + 1000).sort((a, b) => a - b)[0] || null;
      return recoveryAfterSet(pts, t, next);
    }).filter(Boolean);
    const drop = rec.length ? Math.round(mean(rec.map((r) => r.drop))) : null;
    const rests = rec.map((r) => r.restSec).filter((x) => x != null);
    const restSec = rests.length ? Math.round(mean(rests)) : null;
    return {
      name: ex.name,
      sets: times.length,
      avg: own.length >= 3 ? Math.round(mean(own.map((p) => p[1]))) : null,
      peak: own.length >= 3 ? Math.max(...own.map((p) => p[1])) : null,
      drop,
      restSec,
      verdict: verdictFor(drop, restSec)?.key || null,
    };
  }).filter(Boolean);
  const bpms = pts.map((p) => p[1]);
  return {
    hrMax,
    avg: Math.round(mean(bpms)),
    peak: Math.max(...bpms),
    line: downsample(pts, startMs, endMs),
    exercises,
  };
}

// How hard the heart worked while each muscle was trained: the muscle's average
// heart rate, weighting each exercise by its sets and by how much of the
// movement the muscle does. -> { [muscle]: { avg, zone } }
export function muscleEffort(exercises, hrMax) {
  const acc = {};
  (exercises || []).forEach((ex) => {
    if (!(ex.avg > 0)) return;
    getMuscleGroupsForExercise(ex.name).forEach((m) => {
      const w = getMuscleWeight(ex.name, m) * ex.sets;
      const a = acc[m] || (acc[m] = { sum: 0, w: 0 });
      a.sum += ex.avg * w;
      a.w += w;
    });
  });
  const out = {};
  Object.entries(acc).forEach(([m, a]) => {
    if (a.w <= 0) return;
    const avg = Math.round(a.sum / a.w);
    out[m] = { avg, zone: zoneFor(avg, hrMax) };
  });
  return out;
}

// When each completed set was ticked, per exercise, in the shape workout_heart.set_times
// keeps it. Sets without a tick time (older drafts) are left out; exercises with none are too.
export function setTimesFromExercises(exercises) {
  return (exercises || []).map((ex) => ({
    name: ex.name,
    times: (ex.sets || []).filter((s) => s.isCompleted && Number.isFinite(s.completedAt)).map((s) => s.completedAt),
  })).filter((ex) => ex.name && ex.times.length);
}
