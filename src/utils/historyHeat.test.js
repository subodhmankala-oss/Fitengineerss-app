import { describe, it, expect } from 'vitest';
import { monthTotals, heatLevels, volumeChangePct } from './historyHeat';

const byDate = {
  '2026-10-05': { volume: 1000, sets: 10, kcal: 100 },
  '2026-10-20': { volume: 1000, sets: 10, kcal: 100 },
  '2026-11-02': { volume: 500, sets: 8, kcal: 400 },
  '2026-11-03': { volume: 900, sets: 12, kcal: 80 },
  '2026-11-10': { volume: 800, sets: 10, kcal: 250 },
  '2026-11-30': { volume: 999, sets: 9, kcal: 9 },
};

describe('historyHeat', () => {
  it('totals a month and skips days after today', () => {
    expect(monthTotals(byDate, 2026, 10, '2026-11-29')).toEqual({ volume: 2200, sets: 30, workouts: 3, kcal: 730 });
  });

  it('levels days by kcal against the month\'s hardest day', () => {
    const lv = heatLevels(byDate, 2026, 10);
    expect(lv['2026-11-02']).toBe(4);
    expect(lv['2026-11-10']).toBe(3);
    expect(lv['2026-11-03']).toBe(1);
    expect(lv['2026-11-04']).toBeUndefined();
  });

  it('falls back to sets when no day has kcal', () => {
    const lv = heatLevels({ '2026-11-01': { sets: 20 }, '2026-11-02': { sets: 6 } }, 2026, 10);
    expect(lv).toEqual({ '2026-11-01': 4, '2026-11-02': 2 });
  });

  it('compares the current month with the same days of last month', () => {
    // Nov 1–9 → 1400 kg vs Oct 1–9 → 1000 kg
    expect(volumeChangePct(byDate, 2026, 10, '2026-11-09')).toBe(40);
    // A past month compares whole months: Oct 2000 vs Sep 0 → null
    expect(volumeChangePct(byDate, 2026, 9, '2026-11-29')).toBeNull();
  });
});
