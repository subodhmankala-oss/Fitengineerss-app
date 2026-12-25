// Coach → client → Plan tab: which muscles are behind this week, and the
// exercises ticked for them as a ready-to-edit plan. Pure logic; the card is PlanMuscleMap.jsx.
import { getHeatMapTier } from './muscleAnalytics';
import { OPTIONAL_MUSCLES, getMuscleWeight } from './muscleGroups';
import { isCardioExercise, isWarmupExercise } from '../data/exerciseLibrary';

const WEAK_TIERS = new Set(['not_trained', 'low']);
const isWeakTier = (tier) => WEAK_TIERS.has(tier?.key);

/** Muscles that are grey or blue this week, untrained first, then furthest behind. */
export function getWeakMuscles(statsAll) {
  return (statsAll || [])
    // Accessory muscles nobody trains (Tibialis) aren't "missing" at 0 sets.
    .filter(s => isWeakTier(getHeatMapTier(s)) && !(s.sets === 0 && OPTIONAL_MUSCLES.has(s.muscle)))
    .sort((a, b) => (a.sets > 0) - (b.sets > 0) || a.sets / a.min - b.sets / b.min);
}

/** "Hamstrings, Calves & Back"; past three names, "Hamstrings, Calves & 3 more". */
export function weakPlanName(muscles) {
  if (muscles.length <= 1) return muscles[0] || '';
  if (muscles.length === 2) return muscles.join(' & ');
  if (muscles.length === 3) return `${muscles[0]}, ${muscles[1]} & ${muscles[2]}`;
  return `${muscles[0]}, ${muscles[1]} & ${muscles.length - 2} more`;
}

/**
 * The exercises ticked on the muscle sheets, as a plan. Each muscle's gap to
 * its weekly target is spread over its picks, 2 to 4 sets each; a muscle
 * already on target gets the usual 3.
 * @param view     getWeekMuscleView result
 * @param names    ticked exercises, in pick order
 * @param muscleOf lower-cased exercise name -> the muscle it was ticked under
 */
export function planFromPicks(view, names, muscleOf) {
  const of = name => muscleOf[name.toLowerCase()];
  const muscles = [...new Set(names.map(of).filter(Boolean))];
  const setsFor = Object.fromEntries(muscles.map(muscle => {
    const { sets, target } = view.byAll[muscle];
    const count = names.filter(n => of(n) === muscle).length;
    return [muscle, sets >= target ? 3 : Math.min(4, Math.max(2, Math.ceil((target - sets) / count)))];
  }));
  return {
    planName: weakPlanName(muscles),
    exercises: names.map(name => ({ name, sets: setsFor[of(name)] ?? 3 })),
    muscles: muscles.map(muscle => ({ muscle, sets: view.byAll[muscle].sets, target: view.byAll[muscle].target })),
  };
}

/** Working sets the plan being edited gives `muscle` (secondary work counts half). */
export function plannedSetsFor(exercises, muscle) {
  const total = (exercises || []).reduce((sum, ex) => {
    if (isCardioExercise(ex.name) || isWarmupExercise(ex.name)) return sum;
    const working = (ex.sets || []).filter(s => !s.isWarmup && s.setType !== 'warmup').length;
    return sum + working * getMuscleWeight(ex.name, muscle);
  }, 0);
  return Math.round(total * 100) / 100;
}
