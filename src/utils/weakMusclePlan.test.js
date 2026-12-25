import { describe, it, expect } from 'vitest';
import { getWeekMuscleView } from './weekMuscleView';
import { getWeakMuscles, weakPlanName, planFromPicks, plannedSetsFor } from './weakMusclePlan';

const DAY = '2026-12-23';
const sets = (exercise_name, n, log_date = DAY) => Array.from({ length: n }, (_, i) => ({ log_date, exercise_name, set_number: i + 1, reps: 10, weight_kg: 40 }));
const viewOf = (logs) => getWeekMuscleView(logs, [], DAY, 'intermediate');

describe('getWeakMuscles', () => {
  it('lists untrained first, then the furthest behind, and skips on-target ones', () => {
    const weak = getWeakMuscles(viewOf([...sets('Bench Press', 14), ...sets('Lat Pulldown', 4)]).statsAll).map(s => s.muscle);
    expect(weak).not.toContain('Chest');
    expect(weak).not.toContain('Tibialis');
    expect(weak.indexOf('Hamstrings')).toBeLessThan(weak.indexOf('Back'));
  });
});

describe('weakPlanName', () => {
  it('names up to three muscles, then counts the rest', () => {
    expect(weakPlanName(['Back'])).toBe('Back');
    expect(weakPlanName(['Back', 'Calves'])).toBe('Back & Calves');
    expect(weakPlanName(['Hamstrings', 'Calves', 'Back'])).toBe('Hamstrings, Calves & Back');
    expect(weakPlanName(['A', 'B', 'C', 'D', 'E'])).toBe('A, B & 3 more');
  });
});

describe('planFromPicks', () => {
  const of = { 'leg curl (lying)': 'Hamstrings', 'romanian deadlift': 'Hamstrings', 'seated calf raise': 'Calves', 'bench press': 'Chest' };

  it('keeps exactly the ticked exercises, in order, named after their muscles', () => {
    const plan = planFromPicks(viewOf([]), ['Seated Calf Raise', 'Leg Curl (Lying)'], of);
    expect(plan.exercises.map(e => e.name)).toEqual(['Seated Calf Raise', 'Leg Curl (Lying)']);
    expect(plan.planName).toBe('Calves & Hamstrings');
    expect(plan.muscles.map(m => m.muscle)).toEqual(['Calves', 'Hamstrings']);
  });

  it('spreads what the muscle is short of over its picks, 2 to 4 sets each', () => {
    const view = viewOf(sets('Leg Curl (Lying)', 11)); // 5 short of 16
    expect(planFromPicks(view, ['Leg Curl (Lying)', 'Romanian Deadlift'], of).exercises.map(e => e.sets)).toEqual([3, 3]);
    expect(planFromPicks(viewOf([]), ['Leg Curl (Lying)'], of).exercises[0].sets).toBe(4);
  });

  it('gives 3 sets when the muscle is already on target', () => {
    expect(planFromPicks(viewOf(sets('Bench Press', 18)), ['Bench Press'], of).exercises[0].sets).toBe(3);
  });
});

describe('plannedSetsFor', () => {
  it('counts working sets only', () => {
    expect(plannedSetsFor([{ name: 'Leg Curl (Lying)', sets: [{}, {}, { isWarmup: true }] }], 'Hamstrings')).toBe(2);
  });
});
