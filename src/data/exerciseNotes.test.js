import { describe, it, expect } from 'vitest';
import { getExerciseNote, EXERCISE_NOTE_COUNT } from './exerciseNotes';

describe('written exercise notes', () => {
  it('covers the whole library', () => {
    expect(EXERCISE_NOTE_COUNT).toBeGreaterThanOrEqual(420);
  });
  it('finds notes across spelling and equipment variants', () => {
    expect(getExerciseNote('Lat Pull Down')).toMatch(/collarbone/);
    expect(getExerciseNote('Lat Pulldown')).toMatch(/collarbone/);
    expect(getExerciseNote('Incline Dumbbell Press')).toMatch(/45°/);
    expect(getExerciseNote('Bench Press (Barbell)')).toBeTruthy();
  });
  it('returns empty for an unknown or custom exercise', () => {
    expect(getExerciseNote('My Made Up Move')).toBe('');
    expect(getExerciseNote('')).toBe('');
  });
});

describe('library top-up notes (2026-12-02)', () => {
  it('every added exercise has a short note', async () => {
    const { EXERCISE_ADDITIONS } = await import('../../sql/exercise_library_additions_data.mjs');
    EXERCISE_ADDITIONS.forEach(([name]) => {
      const note = getExerciseNote(name);
      expect(note, name).toBeTruthy();
      expect(note.length, name).toBeLessThanOrEqual(50);
    });
  });
});
