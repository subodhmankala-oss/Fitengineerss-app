import { describe, it, expect } from 'vitest';
import { buildProgrammingBrief } from './programmingBrief.js';
import { briefPromptRules, briefClientLines, checkDraftDay, weeklySetsByMuscle, weeklySetWarnings, briefSummary, conditioningFor } from './programmingBriefDraft.js';
import { EXERCISE_TAGS } from '../data/exerciseTags.js';

const CUSTOM = { name: "Coach's Sandbag Shoulder Toss", muscle: 'Shoulders', category: 'Shoulders' };
const CATALOG = [...EXERCISE_TAGS.map(([name]) => ({ name, muscle: '', category: '' })), CUSTOM];
const make = (over = {}) => buildProgrammingBrief({
  profile: { age: 30, heightCm: 175, weightKg: 70, sex: 'male', goal: 'Muscle Building' },
  level: 'intermediate',
  catalog: CATALOG,
  ...over
});
const s = (name, setCount = 3, reps = 10) => ({ name, type: 'strength', setCount, reps, durationMinutes: null, notes: null });

describe('briefPromptRules', () => {
  it('states the brief as hard limits', () => {
    const { brief, preferred } = make({ injuryAreas: ['knee'], profile: { age: 62, heightCm: 170, weightKg: 95.4, sex: 'female', goal: 'Fat Loss' }, level: 'beginner' });
    const text = briefPromptRules({ brief, preferred });
    expect(text).toMatch(/^CLIENT PROGRAMMING RULES/);
    expect(text).toMatch(/Each day: 4 to 5 exercises, the 2 big compound lifts first/);
    expect(text).toMatch(/Reps per set: main compound lifts 10 to 15, accessories 10 to 15/);
    expect(text).toMatch(/large muscles .* about 8, never above 10/);
    expect(text).toMatch(/Cardio: finish every day with 10 to 15 min of easy cardio to finish every day, using Cross Trainer or Cycling or Incline Walk/);
    expect(text).toMatch(/one balance exercise every day/);
    expect(text).toMatch(/No impact: no jumps, landings or running\. Standing exercises with both feet down are fine/);
    expect(text).toMatch(/Prefer machines and seated or supported exercises/);
    expect(text).toMatch(/Knee injury: .* Good substitutes: Glute Bridge/);
  });

  it('is empty without a brief', () => {
    expect(briefPromptRules({ brief: null })).toBe('');
  });

  it('client lines carry no name and no placeholder weight', () => {
    const { brief } = make({ profile: { age: 30, heightCm: 175, sex: 'male', goal: 'Fat Loss' } });
    expect(briefClientLines(brief)).toEqual(['Age: 30', 'Sex: male', 'Height: 175 cm', 'Goal: Fat Loss']);
  });
});

describe('checkDraftDay', () => {
  it('removes excluded exercises with the reason, maps spellings, drops repeats', () => {
    const { brief, excluded } = make({ injuryAreas: ['knee'] });
    const r = checkDraftDay({ dayLabel: 'Day 1', exercises: [s('bench press (barbell)'), s('Leg Press'), s('Bench Press (Barbell)'), s('Face Pulls')] }, { brief, catalog: CATALOG, excluded });
    expect(r.day.exercises.map(e => e.name)).toEqual(['Bench Press (Barbell)', 'Face Pull']);
    expect(r.warnings).toContain('Day 1: removed Leg Press (knee injury).');
  });

  it('names every reason an exercise was removed', () => {
    const { brief, excluded } = make({ level: 'beginner', profile: { age: 65, heightCm: 175, weightKg: 70, goal: 'Fat Loss' } });
    const r = checkDraftDay({ dayLabel: 'Mon', exercises: [s('Push Press'), s('Chest Press (Machine)')] }, { brief, catalog: CATALOG, excluded });
    expect(r.warnings[0]).toBe('Mon: removed Push Press (too advanced for the level, age rule).');
    const jumpy = checkDraftDay({ dayLabel: 'Mon', exercises: [s('Box jump'), s('Chest Press (Machine)')] }, { brief, catalog: CATALOG, excluded });
    expect(jumpy.warnings[0]).toBe('Mon: removed Box jump (impact limit, too advanced for the level).');
  });

  it('clamps sets and reps: the first compound lifts use main-lift reps, the rest accessory reps', () => {
    const { brief, excluded } = make(); // intermediate MB: sets 3, main 8–10, accessories 10–12
    const r = checkDraftDay({ dayLabel: 'D', exercises: [s('Bench Press (Barbell)', 5, 5), s('Barbell Row', 3, 9), s('Lateral Raise', 1, 20)] }, { brief, catalog: CATALOG, excluded });
    expect(r.day.exercises.map(e => [e.setCount, e.reps])).toEqual([[3, 8], [3, 9], [3, 12]]);
    expect(r.warnings).toContain("D: sets/reps adjusted on 2 exercises to fit the client's ranges.");
  });

  it('clamps hold and cardio minutes', () => {
    const { brief, excluded } = make({ profile: { age: 30, heightCm: 175, weightKg: 70, sex: 'male', goal: 'Fat Loss' } });
    const r = checkDraftDay({ dayLabel: 'D', exercises: [
      { name: 'Plank', type: 'timed', setCount: 3, reps: null, durationMinutes: 3, notes: null },
      { name: 'Cycling', type: 'cardio', setCount: 1, reps: null, durationMinutes: 40, notes: null }
    ] }, { brief, catalog: CATALOG, excluded });
    expect(r.day.exercises[0].durationMinutes).toBe(0.75); // 45 s max for intermediate
    expect(r.day.exercises[1].durationMinutes).toBe(15);
  });

  it('flags untagged exercises only when the brief says to', () => {
    const withInjury = make({ injuryAreas: ['knee'] });
    const day = { dayLabel: 'D', exercises: [s(CUSTOM.name), s('Face Pull'), s('Cable Curl')] };
    expect(checkDraftDay(day, { ...withInjury, catalog: CATALOG }).warnings)
      .toContain(`D: ${CUSTOM.name} has no safety tags (custom or new exercise) — check it suits this client.`);
    const plain = make();
    expect(checkDraftDay(day, { ...plain, catalog: CATALOG }).warnings.join(' ')).not.toMatch(/safety tags/);
  });

  it('returns null when nothing survives', () => {
    const { brief, excluded } = make({ injuryAreas: ['knee'] });
    expect(checkDraftDay({ dayLabel: 'D', exercises: [s('Leg Press'), s('Not A Real Move')] }, { brief, catalog: CATALOG, excluded }).day).toBeNull();
  });
});

describe('weekly sets', () => {
  it('counts the main muscle fully and a second muscle at half', () => {
    const totals = weeklySetsByMuscle([{ exercises: [s('Bench Press (Barbell)', 3), s('Cycling', 1)] }], CATALOG);
    expect(totals.get('Chest')).toBe(3);
    expect(totals.get('Triceps')).toBe(1.5);
    expect(totals.has('Quads')).toBe(false);
  });

  it('warns per muscle over the level cap', () => {
    const { brief } = make({ level: 'beginner' });
    const days = [{ exercises: [s('Chest Press (Machine)', 3), s('Pec Deck Fly', 3), s('Cable Fly', 3)] }, { exercises: [s('Chest Press (Machine)', 3)] }];
    expect(weeklySetWarnings(days, brief, CATALOG)).toEqual(['Chest: 12 sets this week, above the 10-set cap for a beginner client. Consider trimming one Chest exercise.']);
    expect(weeklySetWarnings(days, null, CATALOG)).toEqual([]);
  });
});

describe('briefSummary', () => {
  it('carries what the coach sees above the draft', () => {
    const { brief, excluded } = make({ injuryAreas: ['knee', 'shoulder'], profile: { goal: 'Fat Loss' } });
    expect(briefSummary(brief, excluded)).toMatchObject({
      level: 'intermediate', injuries: ['Knee', 'Shoulder'], impactCap: null,
      reps: { mainLifts: [8, 12], accessories: [12, 15] },
      missing: ['age', 'sex', 'height', 'weight'], excludedCount: excluded.length
    });
    expect(briefSummary(null)).toBeNull();
  });
});

describe('checkDraftDay: short days and missing cardio', () => {
  it('notes a day below the brief range and a missing cardio finisher, and reports non-library names', () => {
    const { brief, excluded } = make({ level: 'beginner', profile: { age: 34, heightCm: 165, weightKg: 87, sex: 'female', goal: 'Fat Loss' } });
    const r = checkDraftDay({ dayLabel: 'Day 3', exercises: [s('Goblet Squat'), s('Chest Press (Machine)'), s('Seated Cable Row'), s('Made Up Move')] }, { brief, catalog: CATALOG, excluded });
    expect(r.dropped).toEqual(['Made Up Move']);
    expect(r.warnings).toContain("Day 3: only 3 exercises (this client's range is 4 to 5) — add one or regenerate this day.");
    expect(r.warnings).toContain('Day 3: no cardio finisher, though Fat Loss calls for 10 to 15 min every day — add one or regenerate this day.');
  });

  it('is quiet for a full day with cardio, and when cardio is optional', () => {
    const { brief, excluded } = make({ level: 'beginner', profile: { age: 34, heightCm: 165, weightKg: 70, goal: 'Fat Loss' } });
    const day = { dayLabel: 'D', exercises: [s('Goblet Squat'), s('Chest Press (Machine)'), s('Seated Cable Row'), s('Lateral Raise'), { name: 'Cycling', type: 'cardio', setCount: 1, reps: null, durationMinutes: 12, notes: null }] };
    expect(checkDraftDay(day, { brief, catalog: CATALOG, excluded }).warnings.join(' ')).not.toMatch(/only|cardio finisher/);
    const mb = make({ level: 'beginner' });
    const noCardio = { dayLabel: 'D', exercises: day.exercises.slice(0, 4) };
    expect(checkDraftDay(noCardio, { brief: mb.brief, catalog: CATALOG, excluded: mb.excluded }).warnings.join(' ')).not.toMatch(/cardio finisher/);
  });
});

describe('HIIT / bodyweight block', () => {
  it('turns on only when the instructions ask, with moves the client may do', () => {
    const { allowedCatalog } = make();
    expect(conditioningFor('Upper/lower hypertrophy', allowedCatalog, CATALOG)).toBeNull();
    const c = conditioningFor('Strength plus HIIT and bodyweight work', allowedCatalog, CATALOG);
    expect(c.available).toBe(true);
    expect(c.names).toEqual(expect.arrayContaining(['Burpee', 'Jump Squat', 'Mountain Climber', 'Push Up']));
    // Beginner (difficulty 1): no Burpee; BMI 35+ (no impact): no jumps at all.
    const beginner = make({ level: 'beginner' });
    expect(conditioningFor('add a circuit', beginner.allowedCatalog, CATALOG).names).not.toContain('Burpee');
    const heavy = make({ profile: { age: 30, heightCm: 170, weightKg: 110, goal: 'Fat Loss' } });
    const hc = conditioningFor('HIIT finisher', heavy.allowedCatalog, CATALOG);
    expect(hc.names).not.toContain('Jumping Jack');
    expect(hc.names).toContain('Mountain Climber');
  });

  it('is a hard rule in the prompt, on top of the day\'s exercises, and replaces easy cardio', () => {
    const { brief, allowedCatalog } = make({ profile: { age: 30, heightCm: 175, weightKg: 70, goal: 'Fat Loss' } });
    const conditioning = conditioningFor('hiit', allowedCatalog, CATALOG);
    const text = briefPromptRules({ brief, conditioning });
    expect(text).toMatch(/HIIT \/ bodyweight block .*REQUIRED.*end EVERY day with 3 to 4 moves/);
    expect(text).toMatch(/EXTRA, on top of the day's 5 to 6 exercises/);
    expect(text).toMatch(/HIIT \/ bodyweight block below is this client's daily finisher/);
    expect(text).not.toMatch(/easy cardio to finish every day/);
  });

  it('gives block moves their own ranges and notes a missing or short block', () => {
    const { brief, excluded, allowedCatalog } = make({ profile: { age: 30, heightCm: 175, weightKg: 70, goal: 'Fat Loss' } });
    const conditioning = conditioningFor('hiit', allowedCatalog, CATALOG);
    const main = [s('Bench Press (Barbell)', 4, 8), s('Barbell Row'), s('Leg Press'), s('Lateral Raise'), s('Face Pulls'), s('Leg Curl (Machine)')];
    const full = checkDraftDay({ dayLabel: 'D', exercises: [...main, s('Burpee', 3, 15), s('Mountain Climber', 6, 40), { name: 'High Knees', type: 'cardio', setCount: 3, reps: null, durationMinutes: 5, notes: null }] },
      { brief, catalog: CATALOG, excluded, conditioning });
    const by = (n) => full.day.exercises.find(e => e.name === n);
    expect(by('Burpee')).toMatchObject({ setCount: 3, reps: 15 });
    expect(by('Mountain Climber')).toMatchObject({ setCount: 4, reps: 20 });
    expect(by('High Knees').durationMinutes).toBe(2);
    expect(full.warnings.join(' ')).not.toMatch(/HIIT|only \d|cardio finisher/);
    const none = checkDraftDay({ dayLabel: 'D', exercises: main }, { brief, catalog: CATALOG, excluded, conditioning });
    expect(none.warnings).toContain('D: no HIIT / bodyweight block, though your instructions asked for one — add 3 to 4 moves or regenerate this day.');
    const short = checkDraftDay({ dayLabel: 'D', exercises: [...main, s('Burpee', 3, 15)] }, { brief, catalog: CATALOG, excluded, conditioning });
    expect(short.warnings.join(' ')).toMatch(/only 1 HIIT \/ bodyweight move \(asked for 3 to 4\)/);
  });
});
