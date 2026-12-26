// Keyword search over exercises, shared by every exercise search box (Add
// Exercise, Swap, the "More" sheet, the admin library).
//
// Every word typed has to match something about the exercise: a word of its
// name, its category, the muscles it trains or the equipment it uses, under
// any of the everyday words for them ("pecs" = chest, "db" = dumbbell).
// Plurals don't matter, nor does word order. When nothing matches, a likely
// typo is corrected and the search is tried once more.

import { subgroupSearchText } from '../data/exerciseSubgroups';
import { getMuscleGroupsForExercise } from './muscleGroups';
import { getExerciseTags } from './exerciseTags';
import { exerciseNameKey, foldExerciseDashes } from './exerciseName';

const singular = (w) => {
  if (w === 'calves') return 'calf';
  if (w === 'flies' || w === 'flyes') return 'fly';
  if (/(ss|ch|sh)es$/.test(w)) return w.slice(0, -2);
  return w.length >= 3 && /[^sui]s$/.test(w) ? w.slice(0, -1) : w;
};
const rawWords = (text) => foldExerciseDashes(text).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const words = (text) => rawWords(text).map(singular);

// Words for the same muscle. One in an exercise's muscle text adds the rest.
const MUSCLE_WORDS = [
  ['chest', 'pec', 'pectoral', 'pectoralis'],
  ['lat', 'latissimus'],
  ['trap', 'trapezius'],
  ['shoulder', 'delt', 'deltoid'],
  ['bicep', 'brachialis'],
  ['tricep'],
  ['forearm', 'brachioradialis', 'grip', 'wrist'],
  ['ab', 'abdominal', 'abdominis', 'core', 'stomach', 'belly', 'tummy'],
  ['oblique', 'waist'],
  ['quad', 'quadricep'],
  ['hamstring', 'hammy'],
  ['glute', 'gluteus', 'butt', 'booty', 'bum'],
  ['calf', 'gastrocnemius'],
  ['adductor', 'groin'],
  ['tibialis', 'shin']
];
const MUSCLE_QUERY_WORDS = new Set([...MUSCLE_WORDS.flat(), 'back', 'arm', 'leg', 'thigh']);

// Two-word regions, matched as one so "lower back" isn't satisfied by a row
// that trains the back and the lower trapezius.
const REGIONS = [
  [/\b(upper|mid|lower) (?:chest|pec|pectoral)\b/g, '$1chest'],
  [/\b(upper|mid|lower) back\b/g, '$1back'],
  [/\berector spinae\b/g, 'lowerback'],
  [/\b(upper|lower) (?:ab|abdominal)\b/g, '$1ab'],
  [/\b(?:front|anterior) (?:delt|deltoid|shoulder)\b/g, 'frontdelt'],
  [/\b(?:side|lateral) (?:delt|deltoid|shoulder)\b/g, 'sidedelt'],
  [/\b(?:rear|posterior) (?:delt|deltoid|shoulder)\b/g, 'reardelt'],
  [/\binner thigh\b/g, 'innerthigh'],
  [/\bbody weight\b/g, 'bodyweight']
];
const REGION_WORD = /^(upper|mid|lower)(chest|back|ab)$|^(front|side|rear)delt$|^innerthigh$/;
const joinRegions = (text) => REGIONS.reduce((t, [re, to]) => t.replace(re, to), text);

const EQUIPMENT_WORDS = {
  dumbbell: ['dumbbell', 'dumbell', 'dumble', 'db'],
  barbell: ['barbell', 'barbel', 'bb'],
  cable: ['cable', 'pulley'],
  machine: ['machine'],
  kettlebell: ['kettlebell', 'kettlebel', 'kb'],
  band: ['band', 'resistance'],
  bodyweight: ['bodyweight', 'home']
};
const EQUIPMENT_QUERY_WORDS = new Set(Object.values(EQUIPMENT_WORDS).flat());
// Equipment said by a word of the name; it beats the tag.
const NAME_EQUIPMENT = {
  dumbbell: 'dumbbell', barbell: 'barbell', ez: 'barbell', landmine: 'barbell',
  cable: 'cable', machine: 'machine', smith: 'machine', kettlebell: 'kettlebell', band: 'band'
};
// Exercises whose name doesn't say and that have no equipment tag (or are
// commonly done with a second kind).
const EXTRA_EQUIPMENT = new Map(Object.entries({
  dumbbell: ['Devil Press', 'Man Maker', 'Renegade Row', 'Zottman Curl', 'Tate Press', 'Kroc Row', 'Incline Hammer Curl',
    'Heels-Elevated Goblet Squat', 'Goblet Squat', 'Suitcase Carry', 'Suitcase Deadlift', 'Overhead Carry', 'Y-T-W Raise',
    'Cuban Press', 'Lean-Away Lateral Raise', 'Floor Press', 'Squat to Press', 'Walking Lunge', 'Lunge', 'Reverse Lunge',
    'Step-up', 'Split Squat', 'Farmer Walk', 'Rear Delt Fly', 'Preacher Curl', 'Single-Leg Romanian Deadlift'],
  barbell: ['Power Clean', 'Hang Clean', 'JM Press', 'Yates Row', 'Z Press', 'Trap Bar Deadlift', 'Trap Bar Shrug', 'Reverse Wrist Curl'],
  kettlebell: ['Goblet Squat', 'Turkish Get-up', 'Suitcase Carry', 'Farmer Walk'],
  cable: ['Rope Hammer Curl', 'Reverse-Grip Lat Pulldown', 'Triceps Pushdown', 'Lat Pull Down', 'Lat Pulldown (Close Grip)', 'Wide-Grip Lat Pulldown'],
  machine: ['Pendulum Squat', 'Belt Squat', 'Leg Press Calf Raise', 'Donkey Calf Raise', 'Stair Climber', 'Assault Bike', 'Rowing Machine'],
  bodyweight: ['Archer Push-up', 'Bear Crawl', 'Bench Dip', 'Box Pistol Squat', 'Broad Jump', 'Burpee Pull-up', 'Copenhagen Plank',
    'Dead Hang', 'Dragon Flag', 'Frog Pump', 'Glute Ham Raise', 'Handstand Push-up', 'Hanging Oblique Knee Raise', 'Jump Lunge',
    'L-Sit', 'Lateral Lunge', 'Negative Pull-up', 'Pike Push-up', 'Pistol Squat', 'Reverse Nordic', 'RKC Plank', 'Scapular Push-up',
    'Shadow Boxing', 'Single-Leg Calf Raise', 'Single-Leg Glute Bridge', 'Single-Leg Hip Thrust', 'Skater Jumps', 'Toes-to-Bar',
    'Glute Kickback', 'Squat', 'Walking Lunge', 'Bulgarian Split Squat', 'Plank twist']
}).map(([kind, names]) => [kind, new Set(names.map(exerciseNameKey))]));

function equipmentOf(name, nameWords) {
  const named = nameWords.map(w => NAME_EQUIPMENT[w]).filter(Boolean);
  const kinds = new Set(named);
  if (named.length === 0) {
    const tag = getExerciseTags(name)?.equipment;
    if (tag) kinds.add(tag);
    const key = exerciseNameKey(name);
    EXTRA_EQUIPMENT.forEach((keys, kind) => { if (keys.has(key)) kinds.add(kind); });
  }
  return [...kinds].flatMap(k => EQUIPMENT_WORDS[k] || []);
}

function muscleWords(text) {
  const joined = words(joinRegions(words(text).join(' ')));
  const out = new Set([...words(text), ...joined]);
  MUSCLE_WORDS.filter(group => group.some(w => out.has(w))).flat().forEach(w => out.add(w));
  if (out.has('lowerback')) out.add('back');
  if (out.has('quad') || out.has('hamstring')) out.add('thigh');
  return out;
}

// Where a sub-group hint says a muscle sits ("Back of the thigh"), as opposed
// to which muscle it is: those words would file hamstring work under "back".
const PLACES = /(front|back) of the |inner\/back |neck to shoulders|over the shoulder blade/g;

const cache = new WeakMap();
function describe(ex) {
  const hit = cache.get(ex);
  if (hit) return hit;
  const name = ex.name || '';
  const nameWords = words(name);
  const primary = ex.primary_muscle || ex.primary || ex.muscle || getMuscleGroupsForExercise(name)[0] || '';
  const out = {
    lower: foldExerciseDashes(name).toLowerCase(),
    key: exerciseNameKey(name),
    nameWords,
    muscles: muscleWords([ex.category, primary, subgroupSearchText(name).replace(PLACES, ' ')].filter(Boolean).join(' , ')),
    category: muscleWords(ex.category || ''),
    equipment: new Set(equipmentOf(name, nameWords)),
    // Nearly every lift lists the core as a stabiliser; that isn't core work.
    secondary: muscleWords((ex.secondary_muscle || '').replace(/\bcore( stabili[sz]ers)?\b/gi, ' '))
  };
  cache.set(ex, out);
  return out;
}

// A word still being typed matches from its start ("dumb"); a short plural
// has to be the whole word, so "lats" doesn't find "lateral".
const hits = (set, t) => {
  for (const w of set) if (w === t.one || w.startsWith(t.raw) || (t.one.length >= 5 && w.startsWith(t.one))) return true;
  return false;
};

function parse(query) {
  const phrase = foldExerciseDashes(query).trim().toLowerCase();
  const text = joinRegions(rawWords(phrase).map(singular).join(' '));
  const raws = rawWords(phrase);
  const joined = text.split(' ').filter(Boolean);
  // Without a region the words line up one to one; keep what was typed.
  const tokens = joined.map(one => ({ one, raw: joined.length === raws.length ? raws[joined.indexOf(one)] : one }));
  const muscles = tokens.filter(t => MUSCLE_QUERY_WORDS.has(t.one) || REGION_WORD.test(t.one));
  const equipment = tokens.filter(t => EQUIPMENT_QUERY_WORDS.has(t.one));
  return {
    phrase,
    key: exerciseNameKey(phrase),
    tokens,
    // Set only when nothing but muscles and equipment was typed.
    muscles: muscles.length + equipment.length === tokens.length ? muscles : []
  };
}

// 0 the exercise itself · 1 name starts with it · 2 it's in the name ·
// 3 category or equipment · 4 a main muscle, filed under another category
// (a row for "shoulders") · 5 only a helping muscle · -1 none.
function rank(ex, q) {
  const d = describe(ex);
  if (d.lower === q.phrase || (q.key && d.key === q.key)) return 0;
  let inName = -1;
  if (d.lower.startsWith(q.phrase)) inName = 1;
  else if ((q.phrase.length >= 3 && d.lower.includes(q.phrase)) || (q.key.length >= 4 && d.key.includes(q.key))
    || (q.tokens.length > 0 && q.tokens.every(t => hits(d.nameWords, t)))) inName = 2;
  // "chest" means the muscle: Chest-Supported Row still shows, but last.
  if (inName !== -1) return q.muscles.every(t => hits(d.muscles, t)) ? inName : 5;
  if (q.tokens.length === 0) return -1;
  let helping = false;
  for (const t of q.tokens) {
    if (hits(d.nameWords, t) || hits(d.muscles, t) || hits(d.equipment, t) || (t.one.length >= 4 && d.key.includes(t.one))) continue;
    if (!hits(d.secondary, t)) return -1;
    helping = true;
  }
  if (helping) return 5;
  return q.muscles.every(t => hits(d.category, t)) ? 3 : 4;
}

// Edits between two words (a swapped pair counts as one).
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function correct(q, list) {
  const known = new Set();
  list.forEach(ex => {
    const d = describe(ex);
    [d.nameWords, d.muscles, d.equipment].forEach(s => s.forEach(w => { if (w.length >= 4) known.add(w); }));
  });
  let changed = false;
  const fixed = q.tokens.map(t => {
    if (t.one.length < 4 || hits(known, t)) return t.one;
    let best = null;
    let bestDistance = t.one.length >= 7 ? 3 : 2;
    known.forEach(w => {
      if (Math.abs(w.length - t.one.length) >= bestDistance) return;
      const n = distance(t.one, w);
      if (n < bestDistance) { best = w; bestDistance = n; }
    });
    if (best) changed = true;
    return best || t.one;
  });
  return changed ? fixed.join(' ') : null;
}

// The exercises of `list` matching `query`, best first (then A–Z). An empty
// query returns the list as it is. Each needs a `name`; category, muscle and
// secondary_muscle are used when present.
export function searchExercises(query, list) {
  const q = parse(query || '');
  if (!q.phrase) return list;
  const run = (parsed) => list
    .map(ex => ({ ex, rank: ex.name ? rank(ex, parsed) : -1 }))
    .filter(r => r.rank !== -1)
    .sort((a, b) => a.rank - b.rank || a.ex.name.localeCompare(b.ex.name))
    .map(r => r.ex);
  const found = run(q);
  if (found.length > 0) return found;
  const fixed = correct(q, list);
  return fixed ? run(parse(fixed)) : found;
}
