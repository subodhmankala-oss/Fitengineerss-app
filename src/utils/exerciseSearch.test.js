import { describe, it, expect } from 'vitest';
import { searchExercises } from './exerciseSearch';

const ex = (name, category, primary_muscle, secondary_muscle = '') => ({ name, category, primary_muscle, secondary_muscle });
const LIB = [
  ex('Arnold Press', 'Shoulders', 'Anterior Deltoids, Lateral Deltoids', 'Triceps, Upper Pectorals'),
  ex('Bench Press (Barbell)', 'Chest', 'Chest'),
  ex('Bench Press (Dumbbell)', 'Chest', 'Chest'),
  ex('Cable Fly', 'Chest', 'Pectoralis Major (Sternal Head / Mid Chest)', 'Anterior Deltoids'),
  ex('Chest-Supported Dumbbell Row', 'Back', 'Latissimus Dorsi, Rhomboids, Trapezius (Middle/Lower)', 'Biceps Brachii'),
  ex('Romanian Deadlift', 'Legs', 'Hamstrings, Glutes', 'Lower Back, Traps, Forearms'),
  ex('Lat Pull Down', 'Back', 'Back / Lats'),
  ex('Lateral Raise', 'Shoulders', 'Side Delts'),
  ex('Leg Extension', 'Legs', 'Quadriceps'),
  ex('Push Up', 'Chest', 'Chest', 'Triceps, Anterior Deltoids, Core'),
  ex('Squat', 'Legs', 'Quadriceps')
];
const find = (q) => searchExercises(q, LIB).map(e => e.name);

describe('searchExercises', () => {
  it('finds everything for a muscle, that muscle first', () => {
    expect(find('chest')).toEqual([
      'Bench Press (Barbell)', 'Bench Press (Dumbbell)', 'Cable Fly', 'Push Up', // chest exercises
      'Arnold Press', 'Chest-Supported Dumbbell Row' // chest helps, or is only in the name
    ]);
    expect(find('pecs')).toEqual(expect.arrayContaining(['Bench Press (Barbell)', 'Push Up']));
  });

  it('finds equipment in the plural, misspelt, shortened or missing from the name', () => {
    const dumbbell = ['Arnold Press', 'Bench Press (Dumbbell)', 'Chest-Supported Dumbbell Row', 'Lateral Raise'];
    for (const q of ['dumbbell', 'dumbbells', 'Dumbell', 'dumbbels', 'db', 'dumb']) expect(find(q).sort()).toEqual(dumbbell);
  });

  it('needs every word, in any order', () => {
    expect(find('dumbbell chest')[0]).toBe('Bench Press (Dumbbell)');
    expect(find('chest dumbbells')).toEqual(find('dumbbell chest'));
    expect(find('dumbbell chest')).not.toContain('Bench Press (Barbell)');
  });

  it('keeps exact and spelling-variant names on top', () => {
    expect(find('pushups')).toEqual(['Push Up']);
    expect(find('lat pulldown')).toEqual(['Lat Pull Down']);
    expect(find('chest supported')[0]).toBe('Chest-Supported Dumbbell Row');
  });

  it('does not read a plural as the start of another word', () => {
    expect(find('lats')).toEqual(['Lat Pull Down', 'Chest-Supported Dumbbell Row']);
  });

  it('keeps muscles that share a word apart', () => {
    expect(find('quads')).toEqual(['Leg Extension', 'Squat']);
  });

  it('corrects a typo only when nothing matches, and leaves nonsense empty', () => {
    expect(find('sqaut')).toEqual(['Squat']);
    expect(find('xyzabc')).toEqual([]);
  });

  it('returns the list untouched for an empty search', () => {
    expect(searchExercises('  ', LIB)).toBe(LIB);
  });
});
