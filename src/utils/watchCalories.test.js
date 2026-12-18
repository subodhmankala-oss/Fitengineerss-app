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
