import { describe, it, expect } from 'vitest';
import { splitCoachPlans, planSizeLine, doneLine, setsLabel } from './coachPlanSplit';

const plans = [
  { id: 'a', planName: 'Pull Day', createdAt: '2026-11-24T10:00:00Z', exercises: [{ name: 'Row', sets: [{}, {}, {}] }, { name: 'Curl', sets: [{}, {}] }] },
  { id: 'b', planName: 'Core + cardio', exercises: [] },
  { id: 'c', planName: 'Leg day', exercises: [] },
];
const logs = [
  { date: '2026-11-26', planName: 'core + cardio ', durationSeconds: 42 * 60, caloriesBurned: 310.4 },
  { date: '2026-11-22', planName: 'Leg day' },
  { date: '2026-11-20', planName: 'Leg day' },
];

describe('splitCoachPlans', () => {
  it('puts never-logged plans in to do and the rest in done, latest first', () => {
    const { todo, done } = splitCoachPlans(plans, logs);
    expect(todo.map(t => t.plan.id)).toEqual(['a']);
    expect(done.map(d => d.plan.id)).toEqual(['b', 'c']);
    expect(done[1].timesDone).toBe(2);
    expect(done[1].latest.date).toBe('2026-11-22');
  });
});

describe('lines', () => {
  it('counts exercises and sets', () => {
    expect(planSizeLine(plans[0])).toBe('2 exercises · 5 sets · sent Nov 24');
  });
  it('shows time and kcal for one finish, count for repeats', () => {
    const { done } = splitCoachPlans(plans, logs);
    expect(doneLine(done[0])).toBe('Done Nov 26 · 42 min · 310 kcal');
    expect(doneLine(done[1])).toBe('Done ×2 · last Nov 22');
  });
});

describe('setsLabel', () => {
  it('reads "sets × reps" when every set matches', () => {
    expect(setsLabel({ sets: [{ reps: 12 }, { reps: '12' }, { reps: 12 }] })).toBe('3 × 12');
  });
  it('shows a range when reps differ', () => {
    expect(setsLabel({ sets: [{ reps: 8 }, { reps: 10 }, { reps: 12 }] })).toBe('3 × 8–12');
  });
  it('falls back to a set count with no reps, and nothing with no sets', () => {
    expect(setsLabel({ sets: [{}, {}] })).toBe('2 sets');
    expect(setsLabel({ sets: [] })).toBe('');
  });
});
