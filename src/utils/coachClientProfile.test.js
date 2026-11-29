import { describe, it, expect } from 'vitest';
import { levelKey, profileRows, storedLevel } from './coachClientProfile';

const rows = (args) => Object.fromEntries(profileRows(args));

describe('level casing', () => {
  it('saves the spelling the database accepts and reads it back', () => {
    expect(storedLevel('beginner')).toBe('Beginner');
    expect(storedLevel('')).toBe('');
    expect(levelKey('Advanced')).toBe('advanced');
    expect(rows({ client: {}, level: 'Advanced' }).Level).toBe('Advanced');
  });
});

describe('profileRows', () => {
  it('lists the full profile, blanks as a dash', () => {
    const r = rows({
      client: { userGoal: 'Muscle Building', userSecondaryGoal: 'Fat Loss', userHeight: '176', userAge: 29, userCalorieTarget: 2400.4, userProteinTarget: '' },
      level: 'intermediate', weight: 74.25, injuries: '  Left knee ', plan: '5 of 24 sessions · ends 12 Jan',
    });
    expect(r).toEqual({
      Goal: 'Muscle Building · Fat Loss', Level: 'Intermediate', Weight: '74.3 kg', Height: '176 cm', Age: '29',
      Calories: '2400 kcal / day', Protein: '-', Plan: '5 of 24 sessions · ends 12 Jan', Injuries: 'Left knee',
    });
  });

  it('nothing saved yet', () => {
    const r = rows({ client: {}, level: '', weight: null, injuries: '', plan: null });
    expect([r.Goal, r.Level, r.Weight, r.Plan, r.Injuries]).toEqual(['-', '-', '-', 'Not set', 'None']);
  });
});
