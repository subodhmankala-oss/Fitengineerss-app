import { EXERCISE_SUBGROUPS } from '../data/exerciseSubgroups';

// The exercise-picker parts of one body-map muscle: Triceps → its long and
// lateral heads (picker tag "Arms"), Chest → upper / mid / lower, Quads →
// just Quads (tag "Legs"). `tag` is the picker category the parts live under.
// Null when the picker has no parts for that muscle.
export function partsForMuscle(muscle) {
  if (!muscle) return null;
  if (EXERCISE_SUBGROUPS[muscle]) return { tag: muscle, regions: EXERCISE_SUBGROUPS[muscle] };
  for (const [tag, list] of Object.entries(EXERCISE_SUBGROUPS)) {
    const regions = list.filter(sg => sg.id === muscle || sg.id.startsWith(`${muscle} `));
    if (regions.length > 0) return { tag, regions };
  }
  return null;
}

// "Triceps Long Head" → "Long Head" when shown under a Triceps heading.
export function partShortName(region, muscle) {
  return region.startsWith(`${muscle} `) ? region.slice(muscle.length + 1) : region;
}
