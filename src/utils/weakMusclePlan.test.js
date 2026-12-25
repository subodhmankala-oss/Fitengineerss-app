import { describe, it, expect } from 'vitest';
import { getWeekMuscleView } from './weekMuscleView';
import { getWeakMuscles, isPickable, weakPlanName, buildWeakMusclePlan, plannedSetsFor } from './weakMusclePlan';
import { getMuscleWeight } from './muscleGroups';

const DAY = '2026-12-23';
const sets = (exercise_name, n, log_date = DAY) => Array.from({ length: n }, (_, i) => ({ log_date, exercise_name, set_number: i + 1, reps: 10, weight_kg: 40 }));
const viewOf = (logs) => getWeekMuscleView(logs, [], DAY, 'intermediate');
const total = (m) => m.exercises.reduce((s, e) => s + e.sets, 0);

describe('getWeakMuscles', () => {
  it('lists untrained first, then the furthest behind, and skips on-target ones', () => {
    const weak = getWeakMuscles(viewOf([...sets('Bench Press', 14), ...sets('Lat Pulldown', 4)]).statsAll).map(s => s.muscle);
    expect(weak).not.toContain('Chest');
    expect(weak).not.toContain('Tibialis');
    expect(weak.indexOf('Hamstrings')).toBeLessThan(weak.indexOf('Back'));
  });
});

describe('isPickable', () => {
  const view = viewOf(sets('Bench Press', 14));
  it('takes weak muscles, and a weak part of a muscle that is on target', () => {
    expect(isPickable(view, 'Hamstrings')).toBe(true);
    expect(isPickable(view, 'Chest')).toBe(false);
    expect(isPickable(view, 'Chest', 'Mid Chest')).toBe(false);
    expect(isPickable(view, 'Chest', 'Upper Chest')).toBe(true);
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

describe('buildWeakMusclePlan', () => {
  it('gives each muscle its share of one session with exercises that train it', () => {
    const plan = buildWeakMusclePlan(viewOf([]), ['Hamstrings', 'Calves', 'Back']);
    expect(plan.map(m => m.muscle)).toEqual(['Hamstrings', 'Calves', 'Back']);
    plan.forEach(m => {
      expect(total(m)).toBe(6);
      m.exercises.forEach(e => expect(getMuscleWeight(e.name, m.muscle)).toBeGreaterThanOrEqual(0.5));
    });
    const names = plan.flatMap(m => m.exercises.map(e => e.name));
    expect(new Set(names).size).toBe(names.length);
  });

  it('tops a half-done muscle up to its weekly target, no further', () => {
    const view = viewOf(sets('Leg Curl (Lying)', 9));
    expect(total(buildWeakMusclePlan(view, ['Hamstrings'])[0])).toBe(7);
  });

  it('targets the weak part of an on-target muscle', () => {
    const [chest] = buildWeakMusclePlan(viewOf(sets('Bench Press', 14)), ['Chest']);
    expect(chest.exercises.some(e => /incline/i.test(e.name))).toBe(true);
    expect(chest.exercises.some(e => e.name === 'Bench Press')).toBe(false);
  });

  it('prefers what the client already does', () => {
    const [cal] = buildWeakMusclePlan(viewOf([]), ['Calves'], { recentNames: ['Seated Calf Raise', 'Running'] });
    expect(cal.exercises.map(e => e.name)).toContain('Seated Calf Raise');
    expect(cal.exercises.map(e => e.name)).not.toContain('Running');
  });

  it('leads with staple lifts and skips warm-up style moves', () => {
    const view = viewOf([]);
    const names = (m, recentNames) => buildWeakMusclePlan(view, [m], { recentNames })[0].exercises.map(e => e.name);
    expect(names('Back').slice(0, 2)).toEqual(['Barbell Row', 'Lat Pulldown']);
    expect(names('Calves', ['Jumping Jack'])).not.toContain('Jumping Jack');
  });

  it('keeps an everything-is-grey Monday to a sane size', () => {
    const view = viewOf([]);
    const all = getWeakMuscles(view.statsAll).map(s => s.muscle);
    const plan = buildWeakMusclePlan(view, all);
    expect(plan.reduce((s, m) => s + total(m), 0)).toBeLessThanOrEqual(24);
  });
});

describe('plannedSetsFor', () => {
  it('counts working sets only', () => {
    expect(plannedSetsFor([{ name: 'Leg Curl (Lying)', sets: [{}, {}, { isWarmup: true }] }], 'Hamstrings')).toBe(2);
  });
});
