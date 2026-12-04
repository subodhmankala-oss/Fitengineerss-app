import { describe, it, expect } from 'vitest';
import { buildPlanTrack, parseDay, exerciseLine, lastKgByExercise } from './planTrack';

const plan = (id, planName, createdAt) => ({ id, planName, createdAt, exercises: [] });

describe('parseDay', () => {
  it('reads the program and day number', () => {
    expect(parseDay('Full Body – Day 3')).toEqual({ program: 'full body', day: 3 });
    expect(parseDay('Upper day 12')).toEqual({ program: 'upper', day: 12 });
    expect(parseDay('Push A')).toBeNull();
  });
});

describe('buildPlanTrack', () => {
  // Day 3 sent last, as the coach did it.
  const plans = [
    plan('3', 'Full Body – Day 3', '2026-12-04T08:00:00Z'),
    plan('2', 'Full Body – Day 2', '2026-11-30T08:00:00Z'),
    plan('1', 'Full Body – Day 1', '2026-11-29T08:00:00Z'),
    plan('old', 'Push A', '2026-10-01T08:00:00Z'),
  ];

  it('orders a program by day, not by when it was sent, and leaves other plans out', () => {
    const { steps, isProgram } = buildPlanTrack(plans, []);
    expect(isProgram).toBe(true);
    expect(steps.map(s => s.label)).toEqual(['Day 1', 'Day 2', 'Day 3']);
  });

  it('up next is the first day never done; done days carry their date and last stats', () => {
    const logs = [
      { planName: 'Full Body – Day 1', date: '2026-12-01', durationSeconds: 3120, caloriesBurned: 340 },
      { planName: 'Full Body – Day 2', date: '2026-12-03' },
    ];
    const { steps, upNext } = buildPlanTrack(plans, logs);
    expect(upNext).toBe(2);
    expect(steps[0]).toMatchObject({ status: 'done', note: 'Done Dec 1', lastStats: '52 min · 340 kcal' });
    expect(steps[2]).toMatchObject({ status: 'new', note: 'Not done yet' });
  });

  it('a day done twice says so', () => {
    const logs = [
      { planName: 'Full Body – Day 1', date: '2026-12-01' },
      { planName: 'Full Body – Day 1', date: '2026-12-04' },
    ];
    expect(buildPlanTrack(plans, logs).steps[0].note).toBe('Done ×2 · last Dec 4');
  });

  it('when every day is done, up next is the one done longest ago', () => {
    const logs = [
      { planName: 'Full Body – Day 1', date: '2026-12-05' },
      { planName: 'Full Body – Day 2', date: '2026-12-02' },
      { planName: 'Full Body – Day 3', date: '2026-12-04' },
    ];
    expect(buildPlanTrack(plans, logs).upNext).toBe(1);
  });

  it('plans without day numbers go in the order they were sent, newest copy of a name only', () => {
    const { steps, isProgram } = buildPlanTrack([
      plan('b', 'Legs', '2026-12-02T00:00:00Z'),
      plan('a', 'Arms', '2026-12-01T00:00:00Z'),
      plan('a2', 'arms', '2026-12-03T00:00:00Z'),
    ], []);
    expect(isProgram).toBe(false);
    expect(steps.map(s => s.plan.id)).toEqual(['b', 'a2']);
    expect(steps[0].label).toBe('Legs');
  });

  it('no plans → no steps', () => {
    expect(buildPlanTrack([], []).steps).toEqual([]);
  });
});

describe('exercise lines', () => {
  it('shows sets × reps, a rep range, and the last weight before the plan weight', () => {
    const ex = { name: 'Back Squat', sets: [{ reps: 8, weight: 40 }, { reps: 8, weight: 40 }, { reps: 10, weight: 40 }] };
    expect(exerciseLine(ex)).toEqual({ main: '3 × 8–10', kg: 40 });
    const last = lastKgByExercise([
      { exercise_name: 'Back Squat', log_date: '2026-11-20', weight_kg: 70 },
      { exercise_name: 'Back Squat', log_date: '2026-12-01', weight_kg: 60 },
      { exercise_name: 'Back Squat', log_date: '2026-12-01', weight_kg: 62.5 },
    ]);
    expect(exerciseLine(ex, last)).toEqual({ main: '3 × 8–10', kg: 62.5 });
    expect(exerciseLine({ name: 'Plank', sets: [{}, {}] })).toEqual({ main: '2 sets', kg: null });
  });
});
