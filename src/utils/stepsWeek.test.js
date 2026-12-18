import { describe, it, expect } from 'vitest';
import { stepsStats, readStepGoal, saveStepGoal, DEFAULT_STEP_GOAL } from './stepsWeek.js';

const days = [8000, 12000, 4000, 11000, 9000, 3000, 7200].map((steps, i) => ({ day: `2026-12-${12 + i}`, steps }));

describe('stepsStats', () => {
  it('gives today, the average of the days before, the best day and goal days', () => {
    const s = stepsStats(days, 10000);
    expect(s.today).toBe(7200);
    expect(s.avg).toBe(7833);
    expect(s.best).toBe(12000);
    expect(s.hit).toBe(2);
    expect(s.count).toBe(7);
  });
  it('is all zeros with no days', () => {
    expect(stepsStats([], 10000)).toEqual({ today: 0, avg: 0, best: 0, hit: 0, count: 0 });
  });
  it('averages today when it is the only day', () => {
    expect(stepsStats([{ day: 'd', steps: 5000 }]).avg).toBe(5000);
  });
});

describe('step goal', () => {
  const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
  it('defaults to 10,000 and keeps only the offered goals', () => {
    const s = mem();
    expect(readStepGoal(s)).toBe(DEFAULT_STEP_GOAL);
    saveStepGoal(8000, s);
    expect(readStepGoal(s)).toBe(8000);
    saveStepGoal(123, s);
    expect(readStepGoal(s)).toBe(8000);
  });
});
