import { describe, it, expect } from 'vitest';
import { buildWeekSummary } from './weekSummary';

const week = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];

describe('buildWeekSummary', () => {
  const grouped = {
    // last week
    '2026-11-16': { sets: 10, volume: 1000, caloriesBurned: 100 },
    '2026-11-18': { sets: 10, volume: 1000, caloriesBurned: 100 },
    '2026-11-21': { sets: 40, volume: 1000, caloriesBurned: 100 }, // Saturday
    // this week
    '2026-11-23': { sets: 12, volume: 2000.4, caloriesBurned: 150.6 },
    '2026-11-25': { sets: 12, volume: 1500, caloriesBurned: 200 },
  };

  it('totals the viewed week and lines last week up day by day', () => {
    const w = buildWeekSummary(week, grouped, '2026-11-29');
    expect(w.days).toBe(2);
    expect(w.totalSets).toBe(24);
    expect(w.volume).toBe(3500);
    expect(w.kcal).toBe(351);
    expect(w.sets).toEqual([12, 0, 12, 0, 0, 0, 0]);
    expect(w.lastWeekSets).toEqual([10, 0, 10, 0, 0, 40, 0]);
  });

  it('compares only the days so far in the current week', () => {
    // Wednesday: 24 sets vs last Mon–Wed 20 → +20%, Saturday's 40 ignored
    expect(buildWeekSummary(week, grouped, '2026-11-25').changePct).toBe(20);
    // Whole week: 24 vs 60 → −60%
    expect(buildWeekSummary(week, grouped, '2026-12-05').changePct).toBe(-60);
  });

  it('has no change when last week was empty', () => {
    expect(buildWeekSummary(week, { '2026-11-23': { sets: 5 } }, '2026-11-29').changePct).toBeNull();
  });
});
