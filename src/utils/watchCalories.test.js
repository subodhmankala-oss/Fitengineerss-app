import { describe, it, expect } from 'vitest';
import { pickWatchStats, isWatchMeasured, calorieSource } from './watchCalories.js';

const good = { kcal: 348, avgHr: 126, maxHr: 158, hrCount: 300 };

describe('pickWatchStats', () => {
  it('uses a solid watch reading', () => {
    expect(pickWatchStats(good, 310)).toEqual({ kcal: 348, avgHr: 126, maxHr: 158 });
  });
  it('keeps the calculated number with no watch data', () => {
    expect(pickWatchStats(null, 300)).toBeNull();
    expect(pickWatchStats({ kcal: 0, avgHr: 0, maxHr: 0, hrCount: 0 }, 300)).toBeNull();
  });
  it('does not trust a thin heart-rate reading', () => {
    expect(pickWatchStats({ ...good, hrCount: 9 }, 300)).toBeNull();
  });
  it('ignores a watch number far under or far over the calculated one', () => {
    expect(pickWatchStats({ ...good, kcal: 90 }, 300)).toBeNull();
    expect(pickWatchStats({ ...good, kcal: 1100 }, 300)).toBeNull();
  });
  it('trusts the watch when there is nothing calculated to compare with', () => {
    expect(pickWatchStats(good, null)).toEqual({ kcal: 348, avgHr: 126, maxHr: 158 });
  });
  it('rejects garbage values', () => {
    expect(pickWatchStats({ ...good, kcal: NaN }, 300)).toBeNull();
  });
});

describe('isWatchMeasured / calorieSource', () => {
  it('is watch-measured only with a real heart rate', () => {
    expect(isWatchMeasured(126)).toBe(true);
    expect(isWatchMeasured(null)).toBe(false);
    expect(isWatchMeasured(0)).toBe(false);
  });
  it('says calculated, watch or mixed', () => {
    expect(calorieSource(0, 3)).toBe('calculated');
    expect(calorieSource(3, 3)).toBe('watch');
    expect(calorieSource(1, 3)).toBe('mixed');
    expect(calorieSource(0, 0)).toBe('calculated');
  });
});

import { sessionWindowMs, sessionWindowIso } from './watchCalories.js';

describe('sessionWindowMs', () => {
  const start = Date.parse('2026-12-18T10:00:00Z');
  const ex = (completedAt) => [{ sets: [{ isCompleted: true, completedAt }, { isCompleted: false }] }];
  it('ends two minutes after the last ticked set', () => {
    const w = sessionWindowMs(ex(start + 50 * 60000), start, start + 90 * 60000);
    expect(w).toEqual({ start, end: start + 52 * 60000 });
  });
  it('never ends after now', () => {
    expect(sessionWindowMs(ex(start + 50 * 60000), start, start + 51 * 60000).end).toBe(start + 51 * 60000);
  });
  it('falls back to now when no set has a time', () => {
    expect(sessionWindowMs([{ sets: [{ isCompleted: true }] }], start, start + 40 * 60000).end).toBe(start + 40 * 60000);
  });
  it('is null with no start or a window under 5 minutes', () => {
    expect(sessionWindowMs(ex(start + 1000), null, start + 60000)).toBeNull();
    expect(sessionWindowMs(ex(start + 1000), start, start + 2 * 60000)).toBeNull();
  });
  it('gives ISO strings for the database, or nulls', () => {
    const iso = sessionWindowIso(ex(start + 50 * 60000), start, start + 60 * 60000);
    expect(iso.startedAt).toBe('2026-12-18T10:00:00.000Z');
    expect(iso.endedAt).toBe('2026-12-18T10:52:00.000Z');
    expect(sessionWindowIso([], null, 0)).toEqual({ startedAt: null, endedAt: null });
  });
});
