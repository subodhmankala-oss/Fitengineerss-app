import { describe, it, expect } from 'vitest';
import {
  inferCategory, isCardioExercise, isTimedExercise, isBodyweightExercise,
  isWarmupExercise, isStretchExercise, isLoadedCarryExercise, EXERCISE_CATEGORIES,
} from './exerciseLibrary.js';
import { getMuscleGroupsForExercise } from '../utils/muscleGroups.js';
import { estimateSetKcal } from '../utils/liveWorkoutTimer.js';
import { isWarmupMove } from '../utils/warmupBlocks.js';
import { EXERCISE_ADDITIONS } from '../../sql/exercise_library_additions_data.mjs';

describe('library top-up (2026-12-02)', () => {
  it('has a Stretch chip and every added row uses a real chip', () => {
    expect(EXERCISE_CATEGORIES).toContain('Stretch');
    EXERCISE_ADDITIONS.forEach(([name, category]) => {
      expect(EXERCISE_CATEGORIES, name).toContain(category);
    });
  });

  it('mobility drills are zero-contribution warm-ups, never cardio or bodyweight', () => {
    ['Walking Knee Hug', 'Walking Quad Pull', 'Spiderman Lunge', 'Scapular Push-up', "World's Greatest Stretch"].forEach(n => {
      expect(isWarmupExercise(n), n).toBe(true);
      expect(isCardioExercise(n), n).toBe(false);
      expect(isBodyweightExercise(n), n).toBe(false);
      expect(isStretchExercise(n), n).toBe(false);
      expect(inferCategory(n), n).toBe('Warm Up');
      expect(getMuscleGroupsForExercise(n), n).toEqual([]);
      expect(isWarmupMove(n), n).toBe(true);
    });
  });

  it('stretches are timed, burn nothing and credit no muscle', () => {
    ['Hamstring Stretch', "Child's Pose", 'Downward Dog', 'Cobra Stretch'].forEach(n => {
      expect(isStretchExercise(n), n).toBe(true);
      expect(isTimedExercise(n), n).toBe(true);
      expect(isWarmupExercise(n), n).toBe(false);
      expect(inferCategory(n), n).toBe('Stretch');
      expect(getMuscleGroupsForExercise(n), n).toEqual([]);
      expect(estimateSetKcal(n, { time: '01:00' }, 80), n).toBe(0);
    });
  });

  it('Walking Lunge is a leg exercise, not KM+TIME cardio', () => {
    expect(isCardioExercise('Walking Lunge')).toBe(false);
    expect(inferCategory('Walking Lunge')).toBe('Legs');
    expect(getMuscleGroupsForExercise('Walking Lunge')).toContain('Quads');
  });

  it('new cardio picks the right log shape', () => {
    ['Assault Bike', 'Rowing Machine', 'Swimming', 'Sprint Intervals'].forEach(n => expect(isCardioExercise(n), n).toBe(true));
    ['Stair Climber', 'Shadow Boxing', 'Heavy Bag'].forEach(n => {
      expect(isCardioExercise(n), n).toBe(false);
      expect(isTimedExercise(n), n).toBe(true);
      expect(estimateSetKcal(n, { time: '05:00' }, 80), n).toBeGreaterThan(0);
    });
    expect(isBodyweightExercise('Jump Rope')).toBe(true);
  });

  it('holds, carries and machines', () => {
    ['L-Sit', 'Copenhagen Plank', 'RKC Plank'].forEach(n => {
      expect(isTimedExercise(n), n).toBe(true);
      expect(isBodyweightExercise(n), n).toBe(true);
    });
    expect(isTimedExercise('Plate Pinch')).toBe(true);
    expect(isLoadedCarryExercise('Overhead Carry')).toBe(true);
    expect(isLoadedCarryExercise('Suitcase Carry')).toBe(true);
    expect(isBodyweightExercise('Ab Crunch Machine')).toBe(false);
    expect(isBodyweightExercise('Pull-up (Band-Assisted)')).toBe(true);
    expect(isBodyweightExercise('Band Row')).toBe(true);
    expect(isBodyweightExercise('Band Pull Apart')).toBe(false);
  });

  it('credits the right muscles where a broad rule would not', () => {
    expect(getMuscleGroupsForExercise('Reverse Nordic')).toEqual(['Quads']);
    expect(getMuscleGroupsForExercise('Nordic Hamstring Curl')).toContain('Hamstrings');
    expect(getMuscleGroupsForExercise('Pike Push-up')[0]).toBe('Shoulders');
    expect(getMuscleGroupsForExercise('Bench Dip')).toEqual(['Triceps']);
    expect(getMuscleGroupsForExercise('Med Ball Rotational Throw')[0]).toBe('Core');
    expect(getMuscleGroupsForExercise('Glute Ham Raise')[0]).toBe('Hamstrings');
  });
});
