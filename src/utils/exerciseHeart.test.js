import { describe, it, expect } from 'vitest';
import { buildHeart, muscleEffort, zoneFor, hrMaxFor, verdictFor } from './exerciseHeart.js';

const T0 = Date.parse('2026-12-18T10:00:00Z');
const S = 1000;

// A heart rate that climbs during a set and falls during the rest after it.
function makeSamples({ sets, restDrop }) {
  const pts = [];
  let t = T0;
  let base = 100;
  sets.forEach((len) => {
    for (let i = 0; i < len; i++) { t += 5 * S; base = Math.min(165, base + 4); pts.push([t, base]); }
    const peak = base;
    for (let i = 0; i < 10; i++) { t += 5 * S; pts.push([t, Math.round(peak - restDrop * ((i + 1) / 10))]); }
    base = peak - restDrop;
  });
  return pts;
}

describe('zones', () => {
  it('uses 220 minus age, or 190', () => {
    expect(hrMaxFor(30)).toBe(190);
    expect(hrMaxFor('')).toBe(190);
    expect(hrMaxFor(5)).toBe(190);
  });
  it('puts a heart rate in its zone', () => {
    expect(zoneFor(100, 190).key).toBe('light');
    expect(zoneFor(125, 190).key).toBe('moderate');
    expect(zoneFor(140, 190).key).toBe('hard');
    expect(zoneFor(160, 190).key).toBe('peak');
    expect(zoneFor(0, 190)).toBeNull();
  });
});

describe('verdictFor', () => {
  it('good recovery is just right, a short rest is flagged, otherwise slow', () => {
    expect(verdictFor(24, 90).key).toBe('good');
    expect(verdictFor(12, 60).key).toBe('short');
    expect(verdictFor(12, 120).key).toBe('slow');
    expect(verdictFor(null, 60)).toBeNull();
  });
});

describe('buildHeart', () => {
  // 3 sets of 40 s (8 points), each followed by a 50 s rest (10 points of 5 s)
  const samples = makeSamples({ sets: [8, 8, 8], restDrop: 25 });
  const setEnds = [T0 + 40 * S, T0 + 40 * S + 90 * S, T0 + 40 * S + 180 * S];
  const heart = buildHeart({
    samples, setTimes: [{ name: 'Incline Dumbbell Press', times: setEnds }], startMs: T0, endMs: T0 + 300 * S, hrMax: 190,
  });

  it('works out each exercise', () => {
    expect(heart.exercises).toHaveLength(1);
    const ex = heart.exercises[0];
    expect(ex.sets).toBe(3);
    expect(ex.avg).toBeGreaterThan(100);
    expect(ex.peak).toBeGreaterThanOrEqual(ex.avg);
    expect(ex.drop).toBeGreaterThan(10);
  });
  it('gives a line of at most about 80 points and the session numbers', () => {
    expect(heart.line.length).toBeGreaterThan(5);
    expect(heart.line.length).toBeLessThanOrEqual(80);
    expect(heart.peak).toBe(Math.max(...samples.map((p) => p[1])));
    expect(heart.hrMax).toBe(190);
  });
  it('gives nothing when the watch left too few points', () => {
    expect(buildHeart({ samples: samples.slice(0, 5), setTimes: [], startMs: T0, endMs: T0 + 60 * S, hrMax: 190 })).toBeNull();
  });
  it('skips a heart-rate point that cannot be real', () => {
    const noisy = [...samples, [T0 + 400 * S, 400], [T0 + 401 * S, 0]];
    expect(buildHeart({ samples: noisy, setTimes: [], startMs: T0, endMs: T0 + 410 * S, hrMax: 190 }).peak).toBeLessThan(230);
  });
});

describe('muscleEffort', () => {
  it('colours the muscles an exercise trains by its average heart rate', () => {
    const out = muscleEffort([{ name: 'Bench Press', sets: 4, avg: 160 }], 190);
    expect(out.Chest.avg).toBe(160);
    expect(out.Chest.zone.key).toBe('peak');
    expect(out.Biceps).toBeUndefined();
  });
  it('averages two exercises on the same muscle by their sets', () => {
    const out = muscleEffort([{ name: 'Bench Press', sets: 3, avg: 140 }, { name: 'Bench Press', sets: 1, avg: 160 }], 190);
    expect(out.Chest.avg).toBe(145);
  });
  it('ignores an exercise with no heart rate', () => {
    expect(muscleEffort([{ name: 'Bench Press', sets: 3, avg: null }], 190)).toEqual({});
  });
});

import { setTimesFromExercises } from './exerciseHeart.js';

describe('setTimesFromExercises', () => {
  it('keeps the tick time of each completed set, per exercise', () => {
    const out = setTimesFromExercises([
      { name: 'Bench Press', sets: [{ isCompleted: true, completedAt: 5 }, { isCompleted: false, completedAt: 9 }, { isCompleted: true }] },
      { name: 'Fly', sets: [{ isCompleted: false }] },
    ]);
    expect(out).toEqual([{ name: 'Bench Press', times: [5] }]);
  });
});
