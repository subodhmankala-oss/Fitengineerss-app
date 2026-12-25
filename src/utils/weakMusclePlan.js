// Coach → client → Plan tab: turn the week's undertrained / untrained muscles
// into a ready-to-edit plan. Pure logic; the card is PlanMuscleMap.jsx.
import { getHeatMapTier, RECOMMENDED_EXERCISES } from './muscleAnalytics';
import { OPTIONAL_MUSCLES, getMuscleWeight } from './muscleGroups';
import { SESSION_MUSCLE_SET_CAP, getRegionBreakdownForMuscle, quickExercisesFor } from './muscleRegions';
import { isCardioExercise, isWarmupExercise } from '../data/exerciseLibrary';

const WEAK_TIERS = new Set(['not_trained', 'low']);
const isWeakTier = (tier) => WEAK_TIERS.has(tier?.key);

// About one session's worth of sets, shared by the picked muscles.
const PLAN_SET_BUDGET = 20;
const MAX_SETS_PER_EXERCISE = 4;
// They credit a muscle on the map but don't build it (Jumping Jack → Calves).
const NOT_STRENGTH = /jumping jack|skipping|jump rope|high knees|burpee|mountain climber|butt kick/i;

const staple = (muscle, part) => {
  const i = (RECOMMENDED_EXERCISES[muscle] || []).findIndex(n => part.suggestions.includes(n));
  return i === -1 ? 99 : i;
};

/** Muscles that are grey or blue this week, untrained first, then furthest behind. */
export function getWeakMuscles(statsAll) {
  return (statsAll || [])
    // Accessory muscles nobody trains (Tibialis) aren't "missing" at 0 sets.
    .filter(s => isWeakTier(getHeatMapTier(s)) && !(s.sets === 0 && OPTIONAL_MUSCLES.has(s.muscle)))
    .sort((a, b) => (a.sets > 0) - (b.sets > 0) || a.sets / a.min - b.sets / b.min);
}

/** Can this tap start a plan? A weak muscle, or a weak part of an on-target one. */
export function isPickable(view, muscle, region = null) {
  const stat = view?.byAll?.[muscle];
  if (!stat) return false;
  return isWeakTier(getHeatMapTier(stat)) || isWeakTier(region ? view.regionSplit?.[muscle]?.[region] : null);
}

/** "Hamstrings, Calves & Back"; past three names, "Hamstrings, Calves & 3 more". */
export function weakPlanName(muscles) {
  if (muscles.length <= 1) return muscles[0] || '';
  if (muscles.length === 2) return muscles.join(' & ');
  if (muscles.length === 3) return `${muscles[0]}, ${muscles[1]} & ${muscles[2]}`;
  return `${muscles[0]}, ${muscles[1]} & ${muscles.length - 2} more`;
}

/**
 * Exercises for the picked muscles. Each muscle gets the sets it is short of
 * its weekly target, held to its share of one session; its weakest parts come first,
 * using exercises the client already did where one fits.
 * @param view        getWeekMuscleView result
 * @param muscles     picked muscles, in pick order
 * @param recentNames the client's exercises, newest first
 * @returns {Array<{muscle, exercises: Array<{name, sets: number}>}>}
 */
export function buildWeakMusclePlan(view, muscles, { recentNames = [], level = null } = {}) {
  const share = Math.floor(PLAN_SET_BUDGET / Math.max(1, muscles.length));
  const cap = Math.min(SESSION_MUSCLE_SET_CAP, Math.max(2, share));
  const recent = recentNames.filter(n => !isCardioExercise(n) && !isWarmupExercise(n));
  const strength = pool => pool.filter(n => !NOT_STRENGTH.test(n));
  const used = new Set();

  return muscles.map(muscle => {
    const stat = view.byAll[muscle];
    const parts = getRegionBreakdownForMuscle(view.all, muscle, view.start, view.end, { level })
      .filter(r => r.band && r.sets < r.band.min)
      .map(r => ({ ...r, pool: strength(quickExercisesFor(muscle, r.id, recent)) }))
      // Equally behind: the part whose own staple lift ranks higher for the
      // muscle leads (Back: rows and pulldowns before face pulls).
      .sort((a, b) => a.sets / a.band.min - b.sets / b.band.min || staple(muscle, a) - staple(muscle, b));
    // On target overall but a part is behind: only that part's gap counts.
    const partGap = parts.reduce((sum, r) => sum + r.band.target - r.sets, 0);
    const gap = stat.sets < stat.min ? stat.target - stat.sets : partGap;
    const total = Math.min(cap, Math.max(2, Math.ceil(gap)));

    // One exercise per weak part in turn, then a second each if needed.
    const pools = parts.length ? parts.map(r => r.pool) : [strength(quickExercisesFor(muscle, null, recent))];
    const wanted = Math.ceil(total / MAX_SETS_PER_EXERCISE);
    const names = [];
    const take = (pool) => {
      const name = pool.find(n => !used.has(n.toLowerCase()));
      if (!name) return false;
      used.add(name.toLowerCase());
      names.push(name);
      return true;
    };
    let found = true;
    while (names.length < wanted && found) {
      found = false;
      for (const pool of pools) {
        if (names.length >= wanted) break;
        if (take(pool)) found = true;
      }
    }
    // Spread evenly: 10 sets over 3 exercises → 4, 3, 3.
    const base = Math.floor(total / Math.max(1, names.length));
    const extra = total - base * names.length;
    return { muscle, exercises: names.map((name, i) => ({ name, sets: Math.min(MAX_SETS_PER_EXERCISE, base + (i < extra ? 1 : 0)) })) };
  }).filter(m => m.exercises.length > 0);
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
