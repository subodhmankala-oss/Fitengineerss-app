import { idleDecayPoints } from './trainingLevelDecay';

// The Training Level bar and Best Lift, shown on the Progress tab. Both moved
// out of Workout → Progress (WorkoutTracker.jsx) on 2026-12-17 with the same
// maths; they read sessions shaped { date, exercises: [{ name, sets: [{ weight }] }] }.

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// workout_logs rows → one session per date, oldest first (the same grouping
// the logger uses for its history).
export function sessionsFromWorkoutLogs(logs) {
  const byDate = new Map();
  (logs || []).forEach(l => {
    if (!l?.log_date || !l.exercise_name) return;
    if (!byDate.has(l.log_date)) byDate.set(l.log_date, new Map());
    const exMap = byDate.get(l.log_date);
    if (!exMap.has(l.exercise_name)) exMap.set(l.exercise_name, []);
    exMap.get(l.exercise_name).push({ reps: l.reps, weight: l.weight_kg });
  });
  return [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, exMap]) => ({ date, exercises: [...exMap.entries()].map(([name, sets]) => ({ name, sets })) }));
}

// ─── Skill level: Beginner / Intermediate / Advanced / Elite ───
// A LIFETIME journey, not a recent-activity snapshot. Two parts:
//   1. A tenure gate — weeks since the FIRST logged session — caps which tier
//      is reachable: Beginner (0-12wk) → Intermediate (12-24wk) → Advanced
//      (24-36wk) → Elite (36wk+), the same 12 weeks per level as the Workout
//      Library level (utils/beginnerGuidance WEEKS_PER_LEVEL).
//   2. A 0-100 score from the WHOLE history: consistency (50%, distinct days
//      against ~3 a week) and progressive overload (50%, how often each
//      exercise held or beat its own previous top weight).
// Final tier = min(tenure tier, score tier). 1 point comes off per full idle
// week (utils/trainingLevelDecay); the bar shades the points lost.
export function computeSkillLevel(sessions, breaks = [], now = Date.now()) {
  const tiers = ['Beginner', 'Intermediate', 'Advanced', 'Elite'];
  const list = sessions || [];
  if (list.length === 0) {
    return { score: 0, tier: tiers[0], tierIndex: 0, withinTierPct: 0, decay: 0, lostFrom: 0, lostTo: 0 };
  }

  const firstDate = new Date(`${list[0].date}T00:00:00`);
  // Floored to 1 so it's never a divide-by-zero; the marker's own tenure
  // progress uses the unfloored value so a day-one client starts at 0.
  const weeksActive = Math.max(1, (now - firstDate.getTime()) / WEEK_MS);
  const realWeeksActive = Math.max(0, (now - firstDate.getTime()) / WEEK_MS);

  const distinctDays = new Set(list.map(s => s.date)).size;
  const consistencyPct = Math.min(1, distinctDays / (weeksActive * 3));

  let comparisons = 0;
  let maintainedOrUp = 0;
  list.forEach((session, idx) => {
    if (idx === 0) return;
    (session.exercises || []).forEach(ex => {
      const maxWeight = Math.max(0, ...(ex.sets || []).map(s => parseFloat(s.weight) || 0));
      if (maxWeight <= 0) return; // bodyweight/cardio — no weight to compare
      for (let back = idx - 1; back >= 0; back--) {
        const prevEx = (list[back].exercises || []).find(e => e.name.toLowerCase() === ex.name.toLowerCase());
        if (!prevEx) continue;
        const prevMax = Math.max(0, ...(prevEx.sets || []).map(s => parseFloat(s.weight) || 0));
        if (prevMax <= 0) break;
        comparisons += 1;
        if (maxWeight >= prevMax) maintainedOrUp += 1;
        break;
      }
    });
  });
  const overloadPct = comparisons > 0 ? maintainedOrUp / comparisons : 0;

  const decay = idleDecayPoints(list[list.length - 1].date, now, breaks || []);
  const earnedScore = Math.max(0, consistencyPct * 50 + overloadPct * 50);
  const score = Math.max(0, earnedScore - decay);
  const tenureTierIndex = weeksActive >= 36 ? 3 : weeksActive >= 24 ? 2 : weeksActive >= 12 ? 1 : 0;
  // Within its tier the marker follows whichever axis (score or tenure) is
  // holding the client there, so it still creeps forward week by week.
  const TIER_WEEK_BOUNDS = [[0, 12], [12, 24], [24, 36], [36, Infinity]];
  const placeFor = (s) => {
    const tierIndex = Math.min(Math.min(3, Math.floor(s / 25)), tenureTierIndex);
    const [bandStart, bandEnd] = TIER_WEEK_BOUNDS[tierIndex];
    const tenureWithinPct = bandEnd === Infinity ? 1 : Math.min(1, Math.max(0, (realWeeksActive - bandStart) / (bandEnd - bandStart)));
    const scoreWithinPct = Math.min(1, Math.max(0, (s - tierIndex * 25) / 25));
    return { tierIndex, withinTierPct: Math.min(scoreWithinPct, tenureWithinPct) };
  };
  // Positions in whole-bar segment units (2.4 = 40% into the 3rd segment).
  // Every idle point pulls the marker back 1/25 of a segment, even while
  // tenure is what holds it.
  const before = placeFor(earnedScore);
  const lostTo = before.tierIndex + before.withinTierPct;
  const scorePlace = placeFor(score);
  const lostFrom = Math.max(0, Math.min(scorePlace.tierIndex + scorePlace.withinTierPct, lostTo - decay / 25));
  const tierIndex = Math.min(3, Math.floor(lostFrom));
  const withinTierPct = lostFrom - tierIndex;
  return { score, tier: tiers[tierIndex], tierIndex, withinTierPct, decay, lostFrom, lostTo: decay > 0 ? lostTo : lostFrom };
}

// "Best Lift": every exercise's heaviest set ever, heaviest first. The top
// record (ties included) is highlighted; the date only shows when exactly
// one exercise holds it.
export function computeBestLifts(sessions) {
  const prsByExercise = {};
  (sessions || []).forEach(s => {
    (s.exercises || []).forEach(ex => {
      (ex.sets || []).forEach(set => {
        const w = parseFloat(set.weight) || 0;
        if (w <= 0) return;
        if (!prsByExercise[ex.name] || w > prsByExercise[ex.name].weight) {
          prsByExercise[ex.name] = { weight: w, date: s.date };
        }
      });
    });
  });
  const prList = Object.entries(prsByExercise)
    .map(([name, v]) => ({ name, weight: v.weight, date: v.date }))
    .sort((a, b) => b.weight - a.weight);
  const bestWeight = prList[0]?.weight || 0;
  const topPRs = prList.filter(p => p.weight === bestWeight);
  const otherPRs = prList.filter(p => p.weight !== bestWeight);
  return {
    bestWeight,
    topPRs,
    otherPRs,
    label: topPRs.length > 0 ? `${topPRs.map(p => p.name).join(', ')} ${bestWeight}kg` : 'No sessions yet',
    dateLabel: topPRs.length === 1
      ? new Date(`${topPRs[0].date}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : null,
  };
}
