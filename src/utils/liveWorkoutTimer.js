// Pure calculation helpers for the coach's Live Log session timer + calorie
// estimate. No backend, no polling — this is local React state (see
// TrainerDashboard.jsx's live-session-logger states), so every value here is
// always recomputed fresh from timestamps rather than incremented, the same
// non-drifting approach a server-side timer would use, just running on the
// coach's single device since there's no multi-viewer requirement here.

import { isWarmupExercise, isBodyweightExercise, isLoadedCarryExercise, isStretchExercise } from '../data/exerciseLibrary';

// Calories reflect ONLY logged work — there is no background/idle burn, so the
// number never moves on its own just because the session clock is running.
export const DEFAULT_BODY_WEIGHT_KG = 70;

// Every MET in this file is a GROSS figure — it includes the 1 MET the body
// burns at rest anyway. Showing gross kcal credited a client for the calories
// they'd have burned sitting on the sofa: a 45-minute incline walk at 80 kg
// read 379 kcal (2026-10-01, Lakku Chandra Sekhar), well above what a watch's
// "active calories" shows for the same walk. Every estimate now subtracts that
// resting 1 MET, on body weight only (a held dumbbell has no metabolism).
const RESTING_MET = 1.0;

// kcal = MET x 3.5 x kg / 200 x minutes, minus the resting burn over the same
// minutes. effectiveMassKg is bodyweight + any load being moved.
function activeKcal(met, effectiveMassKg, bodyWeightKg, minutes) {
  return Math.max(0, (met * effectiveMassKg - RESTING_MET * bodyWeightKg) * 3.5 / 200 * minutes);
}

// MET for a static core hold (plank, side plank, wall sit, hollow hold, dead
// hang) — Compendium of Physical Activities lists isometric abdominal/
// calisthenic holds around 3.5-4.0 MET; a single flat value here matches the
// app's existing approach of fixed MET brackets rather than per-exercise
// tuning (see cardioMET).
const TIMED_HOLD_MET = 3.8;

// MET for the isTimedExercise entries that are vigorous continuous effort,
// not a static hold — Air Rowing (rowing ergometer), Battle Rope, Side Hops
// (continuous lateral hopping) and Foot Fires (rapid alternating-leg fast
// feet drill). Compendium lists rowing ergometer at ~7.0 MET (moderate) to
// ~8.5 (vigorous), battle ropes/HIIT work in the same 8-10 MET band, and
// jumping/plyometric drills (jumping jacks, rope-adjacent hopping) around
// 8.0 MET — none of these are an isometric hold, so none belong at 3.8.
// Every timed exercise used the isometric-hold MET until 2026-08-25, which
// undercounted a real session on any of these four by over half. Reuses the
// same bracket as BODYWEIGHT_MET below rather than adding a third arbitrary
// constant. Side Hops and Foot Fires were checked and fixed together with
// Air Rowing/Battle Rope (same root cause: one flat MET for every timed
// exercise regardless of whether it's actually a hold).
const VIGOROUS_TIMED_MET = 8.0;

// Picks the right MET bracket for an isTimedExercise entry by name — see the
// two constants above. Plank/Side Plank/Wall Sit/Hollow Hold/Dead Hang fall
// through to the TIMED_HOLD_MET default, which is correct for them — they're
// the only true static holds among isTimedExercise's names.
function timedHoldMET(exerciseName) {
  const n = (exerciseName || '').toLowerCase();
  if (/air rowing|ski ?erg|battle rope|side hops?|foot fires?|stair ?climb|shadow ?box|heavy bag/.test(n)) return VIGOROUS_TIMED_MET;
  return TIMED_HOLD_MET;
}

// MET (Metabolic Equivalent of Task) by exercise + pace, from the Compendium
// of Physical Activities. A flat kcal/km rate was tried first and badly
// overestimated cycling in particular (10km in 20min ~ 600kcal vs a
// realistic ~250-300kcal for that pace) — km alone doesn't capture effort;
// the same 10km is an easy jog or a hard sprint depending on how long it
// took, and cycling covers far more ground per unit of effort than running.
// Speed (derived from distance/time) picks the intensity instead.
//
// Each activity is a curve through the Compendium's [km/h, MET] reference
// points, interpolated linearly between them and flat beyond the ends. These
// used to be step brackets, so a hair of speed could jump the price: 6.39
// km/h walking was 3.5 MET and 6.41 was 5.0 (+43%), and a 7.9 km/h jog got
// the 6.0 floor meant for 6.4. A brisk 6 km/h walk sat below every published
// "brisk walking" range (2026-10-07).
const INCLINE_WALK_ASSUMED_GRADE = 0.05;
const MAX_INCLINE_WALK_KMH = 8.0;

// Compendium walking, level firm surface: 2.0-5.0 mph.
const WALK_CURVE = [[3.2, 2.8], [4.0, 3.0], [4.8, 3.5], [5.6, 4.3], [6.4, 5.0], [7.2, 7.0], [8.0, 8.3]];
// Compendium running: 4-12 mph. At 8.0 km/h it meets the walking curve.
const RUN_CURVE = [[6.4, 6.0], [8.0, 8.3], [8.4, 9.0], [9.7, 9.8], [10.8, 10.5], [11.3, 11.0], [12.1, 11.5],
  [12.9, 11.8], [13.8, 12.3], [14.5, 12.8], [16.1, 14.5], [17.7, 16.0], [19.3, 19.0]];
// Compendium bicycling, each bracket's MET at its midpoint speed: leisure
// <16 km/h 4.0, 16-19 6.8, 19-22.5 8.0, 22.5-25.7 10.0, 25.7-30.6 12.0, >32 15.8.
const CYCLE_CURVE = [[14.5, 4.0], [17.5, 6.8], [20.9, 8.0], [24.1, 10.0], [28.2, 12.0], [33.0, 15.8]];
// Rowing Machine and swimming used to fall through to the running ladder —
// a normal 2:30/500m erg pace (12 km/h) priced as an 11.0 MET run, ~50%
// high, and every realistic swim (all < 8 km/h) got the running floor of
// 6.0 whatever the effort. Rowing by erg split (watts ~ 2.8 / pace^3):
// ~2:51/500m light (4.8), ~100 W moderate (7.0), ~150 W vigorous (8.5),
// ~200 W very vigorous (12.0). Swimming by lap pace: slow/moderate freestyle
// (5.8), ~50 yd/min (8.3), ~75 yd/min and faster (9.8).
const ROW_CURVE = [[9.5, 4.8], [11.5, 7.0], [13.5, 8.5], [15.5, 12.0]];
const SWIM_CURVE = [[2.0, 5.8], [3.4, 8.3], [4.5, 9.8]];
// Cross trainer / elliptical was a flat 5.0 MET (Compendium "elliptical
// trainer, moderate effort") at any pace, so a hard 30-minute session read
// the same 147 kcal as an easy one (2026-10-23). The curve keeps 5.0 at the
// assumed 6 km/h display speed and rises with pace, staying below the
// running curve at the same speed: the feet never leave the pedals, so
// there is no flight phase to pay for.
const CROSS_TRAINER_CURVE = [[4.0, 3.8], [6.0, 5.0], [8.0, 6.5], [10.0, 8.0], [12.0, 9.5]];

function interpolate(curve, x) {
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [x1, y1] = curve[i];
    if (x <= x1) {
      const [x0, y0] = curve[i - 1];
      return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
  }
  return curve[curve.length - 1][1];
}

function cardioMET(exerciseName, speedKmh) {
  const n = (exerciseName || '').toLowerCase();

  if (/cycl|bik/.test(n)) return interpolate(CYCLE_CURVE, speedKmh);
  if (/rowing machine/.test(n)) return interpolate(ROW_CURVE, speedKmh);
  if (/\bswim/.test(n)) return interpolate(SWIM_CURVE, speedKmh);
  if (/cross trainer|elliptical/.test(n)) return interpolate(CROSS_TRAINER_CURVE, speedKmh);
  // Incline Walk was a flat 6.0 MET at any speed, so a slow 4.5 km/h walk
  // priced like a steep climb. The ACSM walking equation (VO2 = 3.5 + 0.1 x
  // m/min + 1.8 x m/min x grade) scales with speed instead. Incline isn't
  // logged, so it assumes a moderate 5% grade: 4.5 km/h -> ~5.1 MET.
  // The equation has no ceiling, so a mistyped time (5 km in "00:30") priced
  // 30 seconds at 500+ MET, ~380 kcal. Capped at 8 km/h, the fastest walk on
  // the walking curve; every other activity's curve is already flat past its
  // last point.
  if (/incline walk/.test(n)) {
    const metersPerMin = Math.min(speedKmh, MAX_INCLINE_WALK_KMH) * 1000 / 60;
    return (3.5 + 0.1 * metersPerMin + 1.8 * metersPerMin * INCLINE_WALK_ASSUMED_GRADE) / 3.5;
  }
  // Walking pace on anything but an explicit run/jog is a walk: a treadmill
  // "run" at walking speed used to price as running (2026-08-19: 3 km/30 min
  // read 220.5 kcal on "Treadmill" vs 128.6 as "Walking"; 2026-10-07:
  // "Treadmill Run" at 6.46 km/h). Below 8.0 km/h the walking curve applies;
  // it meets the running curve exactly there (8.3 MET), so the hand-off has
  // no step. A named walk stays a walk above that.
  const isRun = /\brun|jog/.test(n) && !/treadmill/.test(n);
  if (/\bwalk/.test(n) || (!isRun && speedKmh < 8.0)) return interpolate(WALK_CURVE, speedKmh);
  // Running / jogging (and any other custom cardio exercise).
  return interpolate(RUN_CURVE, speedKmh);
}

// Standard MET calorie formula: kcal = MET x 3.5 x weightKg / 200 x minutes.
// Needs actual elapsed time (not just distance) since the same distance at
// different paces burns very different amounts — see cardioMET above.
//
// Only one of distance/time logged: the other is filled in from the
// exercise's typical pace (averageCardioSpeedKmh below — the same assumed
// speed the stopwatch already uses to auto-fill KM). This used to return 0
// whenever either was missing, so a set logged as just "2.9 km" — the
// ordinary way to log a treadmill run from the machine's display — counted
// nothing. Confirmed 2026-09-23: a 52-minute "Steady-State & HIIT Cardio"
// session with Treadmill Run 2.9 km (no time) saved as 0 kcal. A set with
// neither still counts nothing: there's no effort to estimate from.
function cardioKcal(exerciseName, distanceKm, durationSeconds, bodyWeightKg) {
  let km = parseFloat(distanceKm) || 0;
  let minutes = (durationSeconds || 0) / 60;
  if (km > 0 && minutes <= 0) {
    minutes = (km / averageCardioSpeedKmh(exerciseName)) * 60;
  } else if (minutes > 0 && km <= 0) {
    km = averageCardioSpeedKmh(exerciseName) * (minutes / 60);
  }
  if (km <= 0 || minutes <= 0) return 0;
  const speedKmh = km / (minutes / 60);
  const met = cardioMET(exerciseName, speedKmh);
  return activeKcal(met, bodyWeightKg, bodyWeightKg, minutes);
}

// Public wrapper around cardioKcal — lets the logger show a live "burning
// now" estimate next to a cardio set's play/pause stopwatch (Running,
// Jogging, Cycling, Cross Trainer, Incline Walk) as the client types a
// distance and/or the timer ticks, using the same MET formula the final
// saved-session total is computed from — never a separate, disconnected
// number. Rounded to 1 decimal like every other calorie readout in the app.
export function estimateCardioKcal(exerciseName, distanceKm, durationSeconds, bodyWeightKg = DEFAULT_BODY_WEIGHT_KG) {
  return Math.round(cardioKcal(exerciseName, distanceKm, durationSeconds, bodyWeightKg) * 10) / 10;
}

// Flat "typical pace" per exercise — there's no GPS/sensor in this app that
// could measure a client's real distance as time passes, so while a cardio
// set's stopwatch is running, KM auto-fills from one of these assumed
// average speeds instead of sitting frozen at 0. It's explicitly an
// ESTIMATE, not measured data — the client can always type over it (that
// stops the auto-fill for that set — see cardio-time-field's onChange in
// WorkoutTracker.jsx/TrainerDashboard.jsx), and it's only ever a
// placeholder until they do, or until they pause and it's synced into the
// real field. Same category buckets as cardioMET above, for consistency.
const AVERAGE_CARDIO_SPEED_KMH = {
  cycling: 18,
  crossTrainer: 6,
  // 2:30/500m — a steady, moderate erg pace.
  rowingMachine: 12,
  // Recreational lap swimming including short wall rests.
  swimming: 2,
  inclineWalk: 4.5,
  walk: 5,
  runningDefault: 9,
};

function averageCardioSpeedKmh(exerciseName) {
  const n = (exerciseName || '').toLowerCase();
  if (/cycl|bik/.test(n)) return AVERAGE_CARDIO_SPEED_KMH.cycling;
  if (/rowing machine/.test(n)) return AVERAGE_CARDIO_SPEED_KMH.rowingMachine;
  if (/\bswim/.test(n)) return AVERAGE_CARDIO_SPEED_KMH.swimming;
  if (/cross trainer|elliptical/.test(n)) return AVERAGE_CARDIO_SPEED_KMH.crossTrainer;
  if (/incline walk/.test(n)) return AVERAGE_CARDIO_SPEED_KMH.inclineWalk;
  if (/\bwalk/.test(n)) return AVERAGE_CARDIO_SPEED_KMH.walk;
  return AVERAGE_CARDIO_SPEED_KMH.runningDefault; // running/jogging/custom
}

export function estimateCardioDistanceKm(exerciseName, durationSeconds) {
  const minutes = (durationSeconds || 0) / 60;
  if (minutes <= 0) return 0;
  const speedKmh = averageCardioSpeedKmh(exerciseName);
  return Math.round(speedKmh * (minutes / 60) * 100) / 100;
}

// Same MET formula as cardioKcal, but for a duration-driven set (no
// distance/pace to derive intensity from) — duration alone drives the
// estimate, with the MET bracket picked by exercise name (see timedHoldMET
// above: static holds vs. Air Rowing/Battle Rope). exerciseName is optional
// so existing callers that don't have it yet still get the old flat-hold
// behavior rather than a crash.
function timedHoldKcal(durationSeconds, bodyWeightKg, exerciseName) {
  const minutes = (durationSeconds || 0) / 60;
  if (minutes <= 0) return 0;
  return activeKcal(timedHoldMET(exerciseName), bodyWeightKg, bodyWeightKg, minutes);
}

// Public wrapper around timedHoldKcal — mirrors estimateCardioKcal above but
// for isTimedExercise sets (Plank, Side Hops, Wall Sit, Air Rowing, Battle
// Rope, ...), so the logger can show the same "burning now" live estimate
// while their stopwatch is running, before the set is ticked complete.
export function estimateTimedHoldKcal(durationSeconds, bodyWeightKg = DEFAULT_BODY_WEIGHT_KG, exerciseName) {
  return Math.round(timedHoldKcal(durationSeconds, bodyWeightKg, exerciseName) * 10) / 10;
}

// MET for vigorous bodyweight calisthenics (push-ups, mountain climbers,
// jumping jacks) — Compendium of Physical Activities lists these around
// 7.8-8.0 MET; one flat value matches this app's existing fixed-MET-bracket
// approach (see cardioMET/TIMED_HOLD_MET) rather than per-exercise tuning.
const BODYWEIGHT_MET = 8.0;
// Every other bodyweight move — leg raises, crunches, Russian twists,
// shoulder taps, glute bridges, bird dog, calf raises, planks-as-reps ... —
// is light-to-moderate calisthenics, which the Compendium puts at 3.8 MET
// ("calisthenics, moderate effort"). Until 2026-09-24 every bodyweight move
// got BODYWEIGHT_MET, so a 32-minute core circuit read 342 kcal — more than
// double a 76-minute weights session (125 kcal) that same day.
const LIGHT_BODYWEIGHT_MET = 3.8;
const VIGOROUS_BODYWEIGHT_RE = /push[- ]?up|burpee|mountain climber|jumping jack|high knees|jump squat|chin-?up|pull-?up|\bdip\b|beast walk|steppers?\b|foot fires?|step-?ups?\b|jump lunge|broad jump|skater jumps?|bear crawl|pistol squat|toes.to.bar/i;

function bodyweightMET(exerciseName) {
  return VIGOROUS_BODYWEIGHT_RE.test(exerciseName || '') ? BODYWEIGHT_MET : LIGHT_BODYWEIGHT_MET;
}
// No duration is logged for a bodyweight set (reps only, no stopwatch) — this
// estimates one at a typical brisk calisthenics pace so the MET formula (which
// needs minutes, not reps) has something to work with.
const BODYWEIGHT_SECONDS_PER_REP = 2.5;

// MET for the working part of a weighted set. Every lift used to get one flat
// 6.0 MET (mislabelled as Compendium 02054, which is 3.5; 6.0 is 02050,
// "power lifting or body building, vigorous effort"), so a 20-rep wrist curl
// with 2.5 kg was priced as a minute of vigorous lifting. A 46-minute session
// of 2.5 kg raises, wrist curls and cable rotations saved 328.5 kcal for a
// 92 kg client (2026-11-11), a 5.4 MET session average, where the Compendium
// gives light lifting 3.0-3.5. The MET now climbs with the load:
// - from 3.0 (02130, "weight lifting, light or moderate effort") with almost
//   nothing on the bar,
// - to 6.0 (02050) at a full working load: half of bodyweight for a
//   multi-joint lift (squat, press, row, pulldown, leg press, deadlift), a
//   fifth of bodyweight for a single-joint / small-muscle lift (curls,
//   raises, flyes, extensions, pushdowns, shrugs, rotations), where that is
//   already heavy.
// Sets at a full working load are priced exactly as before.
// - and on past it (2026-11-18): it used to stop at 6.0, so a 140 kg squat for
//   an 80 kg client read barely more than 40 kg (+1 kcal per extra 20 kg). A
//   heavier set takes more energy per rep and leaves a bigger oxygen debt, so
//   the MET keeps climbing to 8.0 (Compendium's vigorous circuit / heavy
//   lifting band) at twice a full working load: bodyweight on the bar for a
//   multi-joint lift, two-fifths of it for a single-joint one.
const LIGHT_STRENGTH_MET = 3.0;
const FULL_STRENGTH_MET = 6.0;
const HEAVY_STRENGTH_MET = 8.0;
const MAX_STRENGTH_EFFORT = 2;
const COMPOUND_FULL_LOAD_RATIO = 0.5;
const ISOLATION_FULL_LOAD_RATIO = 0.2;
const ISOLATION_LIFT_RE = /curl|raise|\bfl(?:y|ies|ye|yes)\b|pec deck|peck|crossover|around the world|svend|extension|push ?down|kick ?backs?|shrug|face pull|pull apart|rear delt|abduct|adduct|pull ?over|straight[\s\-‑]?arm|tricep|skullcrusher|wrist|rotator|rotation/i;

export function isIsolationLift(exerciseName) {
  return ISOLATION_LIFT_RE.test(exerciseName || '');
}

// 0 (nothing on the bar) to 1 (a full working load for that kind of lift) to
// 2 (twice that: heavy).
function strengthEffort(exerciseName, weightKg, bodyWeightKg) {
  const fullRatio = isIsolationLift(exerciseName) ? ISOLATION_FULL_LOAD_RATIO : COMPOUND_FULL_LOAD_RATIO;
  return bodyWeightKg > 0 ? Math.min(MAX_STRENGTH_EFFORT, Math.max(0, weightKg) / (bodyWeightKg * fullRatio)) : 1;
}

function strengthMET(exerciseName, weightKg, bodyWeightKg) {
  const effort = strengthEffort(exerciseName, weightKg, bodyWeightKg);
  if (effort <= 1) return LIGHT_STRENGTH_MET + (FULL_STRENGTH_MET - LIGHT_STRENGTH_MET) * effort;
  return FULL_STRENGTH_MET + (HEAVY_STRENGTH_MET - FULL_STRENGTH_MET) * (effort - 1);
}
// Loaded carries are whole-body work under load at any weight.
const CARRY_MET = 6.0;
// Loaded compound/isolation reps run slower than a brisk bodyweight
// calisthenics rep (BODYWEIGHT_SECONDS_PER_REP above) — a controlled
// eccentric under external load typically runs ~3s/rep tempo.
const STRENGTH_SECONDS_PER_REP = 3.0;
// No flat rest credit: a 60 s credit per set (added 2026-09-24) was removed on
// 2026-10-01, because it credited time that may never have happened. Recovery
// between sets is counted instead from the real gap between ticks; see
// RECOVERY_MET below.

// Breathing and heart rate stay up for a minute or two after a hard set (the
// body is repaying the set's oxygen debt), so the gap before the next set is
// not idle time. The Compendium's 3.5-6.0 MET figures for weight training are
// whole-session averages that include this recovery. Applying 6.0 MET only to
// ~3 s per rep left a weights day at a third of its real burn: a 95-minute,
// 28-set chest day saved as 129.5 kcal, next to 372 for a 59-minute cardio
// day (2026-10-07). Recovery is credited only from the real time between one
// set's tick and the next (pauses excluded), at 3.5 MET (Compendium 02054,
// "resistance training, multiple exercises, 8-15 reps", a whole-session
// average), capped at 180 s per set (the upper end of standard 2-3 min rest
// for heavy compound sets; anything longer is idle). No credit before the
// first set or after the last. A first cut at 90 s / 3.0 MET still left that
// 95-minute day at 261 kcal, well under the ~370 the Compendium gives it.
//
// That 3.5 is what follows a hard set. It used to follow every set, so three
// minutes after a wrist curl or a bird dog earned the same as three minutes
// after a heavy squat, and in a light session the rest out-earned the work
// (about 240 of a 489 kcal mobility-and-dumbbell session, 2026-11-13).
// Recovery now follows the effort of the set it comes after (0 to 1): 3.5 MET
// after a full working load of any lift, a carry, or a vigorous bodyweight or
// timed move; down to 2.0 (standing and moving about between sets) after a
// lift with almost nothing on the bar. Light bodyweight moves and static
// holds sit halfway.
// Past a full working load (2026-11-18) the oxygen debt grows with the load,
// so recovery keeps climbing to 4.5 MET after a set at twice a full load.
const RECOVERY_MET = 3.5;
const LIGHT_RECOVERY_MET = 2.0;
const HEAVY_RECOVERY_MET = 4.5;
const MAX_RECOVERY_SECONDS_PER_SET = 180;
const LIGHT_MOVE_EFFORT = 0.5;

function recoveryMET(effort) {
  const e = Math.min(MAX_STRENGTH_EFFORT, Math.max(0, effort));
  if (e <= 1) return LIGHT_RECOVERY_MET + (RECOVERY_MET - LIGHT_RECOVERY_MET) * e;
  return RECOVERY_MET + (HEAVY_RECOVERY_MET - RECOVERY_MET) * (e - 1);
}

// Shared MET-based estimator for any reps-driven set that has no logged
// duration of its own (bodyweight calisthenics AND regular weighted
// strength sets) — reps are converted to an estimated duration, and the
// "effective mass" being moved (bodyweight + whatever's loaded onto the
// exercise) drives the same standard MET formula every other category in
// this file already uses (cardioKcal/timedHoldKcal). This replaces an
// earlier flat `reps x weight x rate` formula for weighted sets that had no
// time basis at all — a heavy set with real inflated weight (e.g. a 150kg
// leg press) scaled linearly with zero cap, producing 100-200+ kcal for a
// single ~20-second set (600+ kcal/min, well past human physiological
// limits) and made overall session totals read far higher than reality.
// Sanity ceilings for a SINGLE set's inputs — not real-world limits (someone
// could genuinely load more than 300kg), just a backstop against garbage
// reaching this formula (a stray extra digit, a concatenated-instead-of-
// replaced input value, a stale field from a different exercise type) and
// scaling linearly with zero cap the exact way the old flat formula did (see
// this function's comment above). One bad set should never be able to blow
// up a whole session's calorie total.
const MAX_PLAUSIBLE_REPS_PER_SET = 100;
const MAX_PLAUSIBLE_ADDED_WEIGHT_KG = 400;
// Absolute per-set output ceiling as a second, independent backstop — even
// with both inputs clamped above, this catches any input combination or
// future MET/tuning change that could still slip past a physiologically
// implausible single-set kcal value (confirmed real-world case: a plain
// bodyweight set read back as 265kcal instead of ~6kcal, 2026-08-10 — the
// exact bad input was never pinned down, so this guards the *output* too,
// not just the inputs).
const MAX_PLAUSIBLE_KCAL_PER_SET = 60;

function loadedRepsKcal(reps, bodyWeightKg, addedWeightKg, met, secondsPerRep, maxReps = MAX_PLAUSIBLE_REPS_PER_SET, maxKcal = MAX_PLAUSIBLE_KCAL_PER_SET) {
  if (reps <= 0) return 0;
  const clampedReps = Math.min(reps, maxReps);
  const clampedAddedWeight = Math.min(Math.max(0, addedWeightKg), MAX_PLAUSIBLE_ADDED_WEIGHT_KG);
  if (clampedReps !== reps || clampedAddedWeight !== Math.max(0, addedWeightKg)) {
    console.warn('[liveWorkoutTimer] Clamped implausible set input before calorie calc:', { reps, addedWeightKg });
  }
  const minutes = (clampedReps * secondsPerRep) / 60;
  const effectiveMassKg = bodyWeightKg + clampedAddedWeight;
  const kcal = activeKcal(met, effectiveMassKg, bodyWeightKg, minutes);
  if (kcal > maxKcal) {
    console.warn('[liveWorkoutTimer] Clamped implausible single-set kcal result:', { reps, bodyWeightKg, addedWeightKg, met, secondsPerRep, kcal });
    return maxKcal;
  }
  return kcal;
}

function bodyweightKcal(exerciseName, reps, bodyWeightKg, addedWeightKg = 0) {
  return loadedRepsKcal(reps, bodyWeightKg, addedWeightKg, bodyweightMET(exerciseName), BODYWEIGHT_SECONDS_PER_REP);
}

// Regular weighted strength set (bench press, squat, curls, ...) — same
// effective-mass MET model as bodyweightKcal above, just at the resistance-
// training MET bracket instead of the calisthenics one.
function strengthKcal(exerciseName, reps, weightKg, bodyWeightKg) {
  if (reps <= 0) return 0;
  return loadedRepsKcal(reps, bodyWeightKg, weightKg, strengthMET(exerciseName, weightKg, bodyWeightKg), STRENGTH_SECONDS_PER_REP);
}

// Loaded carries (Farmer Walk, suitcase carry, ...) and High Knees Walk log
// METERS in the reps field (see isLoadedCarryExercise). They used to fall
// through to the strength/bodyweight branches, which priced every meter as a
// 3s (or 2.5s) rep — a 40 m Farmer Walk was costed as 2 minutes of lifting,
// ~3x too high, on every carry set logged. The distance is converted to time
// at a typical walking pace instead: a brisk loaded carry ~1.0 m/s, and the
// slow, exaggerated-knee High Knees Walk drill ~0.7 m/s. Same effective-mass
// MET model as the rest of this file — the resistance-training bracket for a
// carry, the calisthenics bracket for the bodyweight drill.
const CARRY_METERS_PER_SECOND = 1.0;
const HIGH_KNEES_WALK_METERS_PER_SECOND = 0.7;
// Meters, not reps: a 100-rep ceiling would cut off an ordinary 150 m carry.
const MAX_PLAUSIBLE_CARRY_METERS = 400;

// Jump rope logs the number of SKIPS in the reps field. It used to fall
// through to the weighted-strength branch, which priced each skip as a 3 s
// lifting rep plus a 60 s rest credit — 106 skips (about a minute of
// skipping) read ~54 kcal instead of ~18. Skips are converted to time at a
// moderate ~110 skips/min, at the Compendium's "rope jumping, moderate"
// 11.8 MET. Higher ceilings than a rep set: a few hundred skips is an
// ordinary set, and that much skipping can genuinely pass 60 kcal.
const JUMP_ROPE_RE = /jump ?rope|skipping|skip(ping)? rope|double unders?/i;
const JUMP_ROPE_MET = 11.8;
const JUMP_ROPE_SECONDS_PER_SKIP = 60 / 110;
const MAX_PLAUSIBLE_SKIPS_PER_SET = 2000;
const MAX_PLAUSIBLE_JUMP_ROPE_KCAL_PER_SET = 200;

export function isJumpRopeExercise(name) {
  return JUMP_ROPE_RE.test(name || '');
}

function jumpRopeKcal(skips, addedWeightKg, bodyWeightKg) {
  return loadedRepsKcal(skips, bodyWeightKg, addedWeightKg, JUMP_ROPE_MET, JUMP_ROPE_SECONDS_PER_SKIP,
    MAX_PLAUSIBLE_SKIPS_PER_SET, MAX_PLAUSIBLE_JUMP_ROPE_KCAL_PER_SET);
}

function loadedCarryKcal(exerciseName, meters, loadKg, bodyWeightKg) {
  const isBodyweightDrill = isBodyweightExercise(exerciseName);
  const metersPerSecond = isBodyweightDrill ? HIGH_KNEES_WALK_METERS_PER_SECOND : CARRY_METERS_PER_SECOND;
  const met = isBodyweightDrill ? BODYWEIGHT_MET : CARRY_MET;
  return loadedRepsKcal(meters, bodyWeightKg, loadKg, met, 1 / metersPerSecond, MAX_PLAUSIBLE_CARRY_METERS);
}

export function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':');
}

// Session stats as a person would say them, for coach-note text: "45 min and
// 320 kcal", "1 h 5 min", "40 sec and 1.5 kcal". formatDuration's "00:45:00"
// is a stopwatch readout and reads like a robot inside a sentence.
export function formatNoteDuration(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds || 0));
  if (s < 60) return `${s} sec`;
  const mins = Math.round(s / 60);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function buildSessionStatPhrase(durationSeconds, kcal) {
  const bits = [];
  if (durationSeconds != null) bits.push(formatNoteDuration(durationSeconds));
  if (kcal != null && Number.isFinite(Number(kcal))) {
    const k = Number(kcal);
    bits.push(`${k < 10 ? Math.round(k * 10) / 10 : Math.round(k)} kcal`);
  }
  return bits.join(' and ');
}

// Cardio sets store their duration as a free-typed "mm:ss" string (matches
// what's shown as the field's placeholder). Accepts "mm:ss" or a bare number
// of seconds; returns null (not 0) for empty/unparseable input so it's never
// mistaken for an actually-logged zero-second set.
export function parseTimeStringToSeconds(str) {
  const trimmed = String(str ?? '').trim();
  if (!trimmed) return null;
  if (trimmed.includes(':')) {
    const [m, s] = trimmed.split(':').map((v) => parseInt(v, 10) || 0);
    return m * 60 + s;
  }
  const n = parseInt(trimmed, 10);
  return Number.isFinite(n) ? n : null;
}

// Inverse of parseTimeStringToSeconds — used to redisplay a saved cardio
// duration back into the "mm:ss" field.
export function formatSecondsToTimeString(totalSeconds) {
  if (totalSeconds == null || !Number.isFinite(totalSeconds)) return '';
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

// Live "mm:ss" mask for the TIME field's onChange — every keystroke shifts
// digits in from the right, like a stopwatch entry, so typing "3" then "3"
// reads "00:03" then "00:33" instead of the raw digits the field would
// otherwise show. Backspacing down to zero digits clears back to the
// placeholder instead of getting stuck at "00:00".
export function maskDigitsToTimeString(rawValue) {
  const digits = String(rawValue ?? '').replace(/\D/g, '').slice(-4);
  if (!digits) return '';
  const padded = digits.padStart(4, '0');
  return `${padded.slice(0, 2)}:${padded.slice(2, 4)}`;
}

// Rest-between-sets countdown, recomputed from a fixed end timestamp rather
// than decremented once per setInterval tick. A locked/backgrounded screen
// throttles or fully suspends setInterval (mobile Safari/Chrome both do
// this), so a tick-decremented counter silently stops counting down while
// the screen is off and then "lags" — it reads several seconds/minutes high
// the moment the screen comes back on, because it only counted the ticks
// that actually got to run, not the real time that passed. Deriving the
// remaining time from `restEndAt` (a wall-clock timestamp set once, when the
// rest starts) instead means every read — including the very next tick after
// the screen turns back on — reflects real elapsed time, exactly like
// computeElapsedSeconds above already does for the session/set clocks.
export function computeRestSecondsRemaining(restEndAt, now = Date.now()) {
  if (!restEndAt) return 0;
  return Math.max(0, Math.ceil((restEndAt - now) / 1000));
}

// elapsed = (now - startedAt) - sum(pause durations)
export function computeElapsedSeconds(startedAt, pauseIntervals = [], now = Date.now()) {
  if (!startedAt) return 0;
  const total = Math.floor((now - startedAt) / 1000);
  const paused = pauseIntervals.reduce((sum, p) => {
    const end = p.resumedAt || now;
    return sum + Math.floor((end - p.pausedAt) / 1000);
  }, 0);
  return Math.max(0, total - paused);
}

// ─── SET-TIMER KEY REMAPPING (index-drift fix) ───
// WorkoutTracker.jsx/TrainerDashboard.jsx key their per-set live-stopwatch
// state (setTimers/liveSetTimers) purely by array position — "${exIdx},
// ${sIdx}" — built by getSetTimerKey in each file. That's fine as long as
// exercises/sets never change position, but reordering (drag or the Alt+
// Arrow keyboard fallback), removing an exercise, or removing a set all
// DO change every subsequent item's index — and until this fix, nothing
// ever touched the timer dict when that happened. A running cardio/timed
// stopwatch attached to exercise 3 silently reattached itself to whatever
// exercise ended up at index 3 after a reorder/removal — a set the client
// never pressed Play on could suddenly show a live-ticking stopwatch (and
// contribute live kcal) with no way to explain why. Confirmed 2026-08-25.
// These three pure helpers compute the remapped timers dict; callers pass
// it straight to their setSetTimers/setLiveSetTimers.

// Reorder: `oldExercises`/`newExercises` are the exact same object
// references in a different order (useReorderableList never clones), so
// each timer's exercise index is looked up by identity, not by value.
export function remapSetTimersForReorder(oldExercises, newExercises, timers) {
  if (!timers || Object.keys(timers).length === 0) return timers;
  const oldIndexOf = new Map(oldExercises.map((ex, i) => [ex, i]));
  const remapped = {};
  newExercises.forEach((ex, newIdx) => {
    const oldIdx = oldIndexOf.get(ex);
    if (oldIdx == null) return;
    Object.keys(timers).forEach((key) => {
      const [exPart, setPart] = key.split(',');
      if (Number(exPart) === oldIdx) remapped[`${newIdx},${setPart}`] = timers[key];
    });
  });
  return remapped;
}

// Exercise removal: drop that exercise's own timers, shift every
// subsequent exercise's timers down by one index to match the array's own
// reindexing after the splice.
export function remapSetTimersForExerciseRemoval(removedExIdx, timers) {
  if (!timers || Object.keys(timers).length === 0) return timers;
  const remapped = {};
  Object.keys(timers).forEach((key) => {
    const [exPart, setPart] = key.split(',');
    const ex = Number(exPart);
    if (ex === removedExIdx) return;
    remapped[`${ex > removedExIdx ? ex - 1 : ex},${setPart}`] = timers[key];
  });
  return remapped;
}

// Set removal: same idea, scoped to one exercise's own sets.
export function remapSetTimersForSetRemoval(exIdx, removedSetIdx, timers) {
  if (!timers || Object.keys(timers).length === 0) return timers;
  const remapped = {};
  Object.keys(timers).forEach((key) => {
    const [exPart, setPart] = key.split(',');
    const ex = Number(exPart);
    const set = Number(setPart);
    if (ex !== exIdx) { remapped[key] = timers[key]; return; }
    if (set === removedSetIdx) return;
    remapped[`${ex},${set > removedSetIdx ? set - 1 : set}`] = timers[key];
  });
  return remapped;
}

// Undo of a set removal puts the set back at insertedSetIdx: every timer at
// or after it in that exercise moves one index down, the reverse of
// remapSetTimersForSetRemoval.
export function remapSetTimersForSetInsert(exIdx, insertedSetIdx, timers) {
  if (!timers || Object.keys(timers).length === 0) return timers;
  const remapped = {};
  Object.keys(timers).forEach((key) => {
    const [exPart, setPart] = key.split(',');
    const ex = Number(exPart);
    const set = Number(setPart);
    if (ex !== exIdx || set < insertedSetIdx) { remapped[key] = timers[key]; return; }
    remapped[`${ex},${set + 1}`] = timers[key];
  });
  return remapped;
}

// A set dragged from fromIdx to toIdx within one exercise (lift and drop):
// its own timer follows it and the sets in between shift by one.
export function remapSetTimersForSetMove(exIdx, fromIdx, toIdx, timers) {
  if (!timers || Object.keys(timers).length === 0 || fromIdx === toIdx) return timers;
  const remapped = {};
  Object.keys(timers).forEach((key) => {
    const [exPart, setPart] = key.split(',');
    const ex = Number(exPart);
    const set = Number(setPart);
    if (ex !== exIdx) { remapped[key] = timers[key]; return; }
    let next = set;
    if (set === fromIdx) next = toIdx;
    else if (fromIdx < toIdx && set > fromIdx && set <= toIdx) next = set - 1;
    else if (fromIdx > toIdx && set >= toIdx && set < fromIdx) next = set + 1;
    remapped[`${ex},${next}`] = timers[key];
  });
  return remapped;
}

// Moves one item in an array (used for a set dragged to a new position).
export function moveItem(list, fromIdx, toIdx) {
  const next = list.slice();
  const [item] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, item);
  return next;
}

// Sums calories for every completed set only — MET-based (on bodyWeightKg +
// logged weight + reps) for regular strength sets, MET-based (on bodyWeightKg
// + reps) for bodyweight moves like push-ups, MET-based for cardio, MET-based
// on hold duration for timed sets like plank. All four categories share the
// same underlying MET formula (see cardioKcal/timedHoldKcal/loadedRepsKcal)
// so a client comparing a strength day to a cardio day is comparing apples
// to apples, not two unrelated estimation methods.
// Sets not yet marked done, and empty timed sets, contribute nothing, and
// there is NO background/idle burn: the total stays put while the session
// clock runs and only moves when a real set is logged. bodyWeightKg drives
// cardio/timed/bodyweight sets (the plain strength formula doesn't use it,
// since it already has a real logged weight to work with) — defaults to an
// average adult when the caller doesn't have the client's actual weight.
// Weighted, bodyweight and timed sets also earn recovery (see RECOVERY_MET),
// from the workout clock: the active time from the session start to the last
// tick, minus the time spent doing the sets, capped at 180 s per recovering
// set that has another set after it. It used to be the gap between one tick
// and the next, so the same workout read 239 kcal ticked all at once at the
// end and 423 ticked set by set (a 57-minute leg day, 2026-10-27).
// The clock makes every way of ticking come out the same. It ends at the last
// tick, never "now", so the total still stays put while the clock runs.
export function computeLiveCalories(exercises, sessionStartedAt, pauseIntervals = [], bodyWeightKg = DEFAULT_BODY_WEIGHT_KG) {
  let workKcal = 0;
  // Every completed set, warm-ups included: the last tick ends the clock.
  const ticks = [];

  exercises.forEach((ex) => {
    const isWarmup = isWarmupExercise(ex.name);
    ex.sets.forEach((set) => {
      if (!set.isCompleted || !set.completedAt) return;
      // Warm-up moves (Arm Circle, Leg Swing) count nothing themselves.
      const { kcal, workSeconds, recovers, effort } = isWarmup
        ? { kcal: 0, workSeconds: 0, recovers: false }
        : setWork(ex.name, set, bodyWeightKg);
      workKcal += kcal;
      ticks.push({ at: set.completedAt, workSeconds, recovers, effort });
    });
  });

  let recoverySeconds = 0;
  let restMet = RECOVERY_MET;
  if (ticks.length > 1) {
    // Stable sort: sets ticked together keep their order on the page.
    ticks.sort((a, b) => a.at - b.at);
    const first = ticks[0];
    const last = ticks[ticks.length - 1];
    // Without a session start (or one after the first tick), the clock starts
    // when the first set's work began.
    const firstWorkStart = first.at - first.workSeconds * 1000;
    const start = sessionStartedAt ? Math.min(sessionStartedAt, firstWorkStart) : firstWorkStart;
    const workSeconds = ticks.reduce((sum, t) => sum + t.workSeconds, 0);
    const clockSeconds = activeSecondsBetween(start, last.at, pauseIntervals);
    // No credit after the last set, after cardio, or after a 0 kg set.
    const recoveringSets = ticks.slice(0, -1).filter((t) => t.recovers);
    recoverySeconds = Math.min(recoveringSets.length * MAX_RECOVERY_SECONDS_PER_SET, Math.max(0, clockSeconds - workSeconds));
    // The pooled recovery time is shared evenly between those sets, each at
    // the rate its own effort earns (see recoveryMET).
    if (recoveringSets.length > 0) {
      restMet = recoveringSets.reduce((sum, t) => sum + recoveryMET(t.effort), 0) / recoveringSets.length;
    }
  }
  const restKcal = activeKcal(restMet, bodyWeightKg, bodyWeightKg, recoverySeconds / 60);

  return {
    totalKcal: Math.round((workKcal + restKcal) * 10) / 10,
    workKcal: Math.round(workKcal * 10) / 10,
    restKcal: Math.round(restKcal * 10) / 10,
  };
}

// Missed exercises added to an already-saved workout have no completion
// timestamps, so each set is given its own work time plus a typical
// ASSUMED_REST_SECONDS of recovery, then priced by computeLiveCalories like
// any live set. Every set is counted (the form only sends sets with values).
const ASSUMED_REST_SECONDS = 90;
export function estimateMissedSetsKcal(exercises, bodyWeightKg = DEFAULT_BODY_WEIGHT_KG) {
  let at = 0;
  const timed = exercises.map(ex => ({
    ...ex,
    sets: ex.sets.map(set => {
      const work = isWarmupExercise(ex.name) ? 0 : setWork(ex.name, set, bodyWeightKg).workSeconds;
      at += (work + ASSUMED_REST_SECONDS) * 1000;
      return { ...set, isCompleted: true, completedAt: at };
    })
  }));
  return computeLiveCalories(timed, 0, [], bodyWeightKg).totalKcal;
}

// One saved set's share of its workout's calories: its work plus the same
// ASSUMED_REST_SECONDS of recovery estimateMissedSetsKcal gives it. Editing a
// saved workout moves the total by new − old of this, deleting by −old.
export function estimateSetKcal(exerciseName, set, bodyWeightKg = DEFAULT_BODY_WEIGHT_KG) {
  if (isWarmupExercise(exerciseName)) return 0;
  const { kcal, recovers, effort } = setWork(exerciseName, set, bodyWeightKg);
  const rest = recovers ? activeKcal(recoveryMET(effort), bodyWeightKg, bodyWeightKg, ASSUMED_REST_SECONDS / 60) : 0;
  return Math.round((kcal + rest) * 10) / 10;
}

// One completed set's work: kcal, how many seconds of the clock the work
// itself took, whether a recovery gap follows it (cardio is continuous
// effort already priced by its own pace, so it doesn't), and its effort from
// 0 to 1, which sets the recovery rate (see recoveryMET).
function setWork(exerciseName, set, bodyWeightKg) {
  // A held stretch takes clock time but burns nothing above rest and earns
  // no recovery after it (see isStretchExercise).
  if (isStretchExercise(exerciseName)) {
    return { kcal: 0, workSeconds: parseTimeStringToSeconds(set.time) || 0, recovers: false };
  }
  if (set.distanceKm !== undefined) {
    const seconds = parseTimeStringToSeconds(set.time);
    const kcal = cardioKcal(exerciseName, set.distanceKm, seconds, bodyWeightKg);
    const km = parseFloat(set.distanceKm) || 0;
    const workSeconds = seconds > 0 ? seconds : km > 0 ? km / averageCardioSpeedKmh(exerciseName) * 3600 : 0;
    return { kcal, workSeconds, recovers: false };
  }
  if (set.time !== undefined) {
    // Timed hold (plank etc.) — no reps/weight, duration-driven instead.
    const seconds = parseTimeStringToSeconds(set.time) || 0;
    return { kcal: timedHoldKcal(seconds, bodyWeightKg, exerciseName), workSeconds: seconds, recovers: seconds > 0, effort: timedHoldMET(exerciseName) === VIGOROUS_TIMED_MET ? 1 : LIGHT_MOVE_EFFORT };
  }
  const reps = parseFloat(set.reps) || 0;
  const weight = parseFloat(set.weight) || 0;
  if (isJumpRopeExercise(exerciseName)) {
    // reps holds skips for jump rope — see jumpRopeKcal.
    return {
      kcal: jumpRopeKcal(reps, weight, bodyWeightKg),
      workSeconds: Math.min(reps, MAX_PLAUSIBLE_SKIPS_PER_SET) * JUMP_ROPE_SECONDS_PER_SKIP,
      recovers: reps > 0,
      effort: 1,
    };
  }
  if (isLoadedCarryExercise(exerciseName)) {
    // reps holds meters for these — see loadedCarryKcal.
    const metersPerSecond = isBodyweightExercise(exerciseName) ? HIGH_KNEES_WALK_METERS_PER_SECOND : CARRY_METERS_PER_SECOND;
    return {
      kcal: loadedCarryKcal(exerciseName, reps, weight, bodyWeightKg),
      workSeconds: Math.min(reps, MAX_PLAUSIBLE_CARRY_METERS) / metersPerSecond,
      recovers: reps > 0,
      effort: 1,
    };
  }
  if (isBodyweightExercise(exerciseName)) {
    return {
      kcal: bodyweightKcal(exerciseName, reps, bodyWeightKg, weight),
      workSeconds: Math.min(reps, MAX_PLAUSIBLE_REPS_PER_SET) * BODYWEIGHT_SECONDS_PER_REP,
      recovers: reps > 0,
      effort: bodyweightMET(exerciseName) === BODYWEIGHT_MET ? 1 : LIGHT_MOVE_EFFORT,
    };
  }
  // A weighted move with no kg typed (curls, extensions, pulldowns left at 0)
  // has no load to price — without this the reps were costed as moving the
  // client's own bodyweight and every such set earned work + recovery kcal,
  // so a session of untouched 0 kg boxes still showed a real-looking burn.
  if (weight <= 0) return { kcal: 0, workSeconds: 0, recovers: false };
  return {
    kcal: strengthKcal(exerciseName, reps, weight, bodyWeightKg),
    workSeconds: Math.min(reps, MAX_PLAUSIBLE_REPS_PER_SET) * STRENGTH_SECONDS_PER_REP,
    recovers: reps > 0,
    effort: strengthEffort(exerciseName, weight, bodyWeightKg),
  };
}

// Active (unpaused) seconds between two timestamps — pauses are clipped to
// the window, so one still open or overlapping the edges can't over-subtract.
function activeSecondsBetween(start, end, pauseIntervals = []) {
  if (!start || !end || end <= start) return 0;
  const paused = (pauseIntervals || []).reduce((sum, p) => {
    const from = Math.max(p.pausedAt || 0, start);
    const to = Math.min(p.resumedAt || end, end);
    return sum + Math.max(0, to - from);
  }, 0);
  return Math.max(0, (end - start - paused) / 1000);
}

// Sums (reps × weight) across every set in a finished session's exercises —
// the same "volume" metric already used for the client's progress chart
// (WorkoutTracker's graphData). Cardio/timed sets have no reps/weight and
// simply contribute 0 here, which is fine: their effort already shows up in
// calories/duration instead.
export function computeSessionVolume(session) {
  if (!session || !Array.isArray(session.exercises)) return 0;
  return session.exercises.reduce((total, ex) => {
    if (!Array.isArray(ex.sets)) return total;
    return total + ex.sets.reduce((sum, s) => sum + (parseFloat(s.reps) || 0) * (parseFloat(s.weight) || 0), 0);
  }, 0);
}

// Ranks saved templates/plans by how well they've actually performed
// historically — average calories burned, average session duration, and
// average weight volume across every past session logged under that
// template's name — rather than just how recently they were created.
//
// `sessions` is any array of {planName, caloriesBurned, durationSeconds,
// exercises} records; WorkoutTracker's `sessions` state and
// TrainerDashboard's `workoutLogs` are both shaped this way. Matching is by
// planName (case-insensitive, trimmed) since neither session records store
// a plan id.
//
// Each dimension is min-max normalized across only the templates that have
// matching session history, so one dimension (e.g. calories in the hundreds
// vs. duration in seconds) can't dominate the score purely from its raw
// scale. A template with zero matching sessions scores lowest and sorts to
// the back — it's never excluded outright, just deprioritized behind
// anything with real performance data, so a brand-new template still shows
// up if there's room left in `limit`.
//
// "If there's room" was the catch: with 10+ performed plans, a plan the
// coach assigned yesterday (an AI draft's days, say) never made the list
// and couldn't be loaded into the logger at all. splitNewTemplates below
// pulls those never-logged plans out into their own "Coach assigned" group.
export function rankTemplatesByPerformance(templates, sessions, limit = 10) {
  const stats = templates.map(plan => {
    const name = (plan.planName || '').trim().toLowerCase();
    const matches = name
      ? sessions.filter(s => (s.planName || '').trim().toLowerCase() === name)
      : [];
    if (matches.length === 0) {
      return { plan, avgCalories: 0, avgDuration: 0, avgVolume: 0, performed: false };
    }
    const avg = (fn) => matches.reduce((sum, s) => sum + fn(s), 0) / matches.length;
    return {
      plan,
      avgCalories: avg(s => s.caloriesBurned || 0),
      avgDuration: avg(s => s.durationSeconds || 0),
      avgVolume: avg(computeSessionVolume),
      performed: true
    };
  });

  const performedStats = stats.filter(s => s.performed);
  const maxOf = (key) => Math.max(...performedStats.map(s => s[key]), 0) || 1;
  const maxCalories = maxOf('avgCalories');
  const maxDuration = maxOf('avgDuration');
  const maxVolume = maxOf('avgVolume');

  return stats
    .map(s => ({
      ...s,
      score: s.performed
        ? (s.avgCalories / maxCalories) + (s.avgDuration / maxDuration) + (s.avgVolume / maxVolume)
        : -1
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(s => s.plan);
}

// Splits a logger's saved plans into { newPlans, savedPlans } for the
// Existing Plan dropdown: newPlans are the ones never logged under their name
// (newest first, up to `newLimit`), always listed in their own group.
//
// savedPlans is only the LATEST WEEK's plans: those saved in the 7 days up
// to the client's newest saved plan, newest first, one per name. Coaches
// write a fresh set each week ("UB Oct(week3)", "WB Nov(w1)"…), and ranking
// every plan ever saved by performance kept old weeks at the top. Anchored on
// the newest plan, not today, so a client whose coach hasn't saved anything
// this week still sees last batch. A plan with no createdAt (saved on this
// device, not synced yet) is always kept.
export function splitNewTemplates(templates, sessions, { limit = 10, newLimit = 10 } = {}) {
  const loggedNames = new Set((sessions || []).map(s => (s.planName || '').trim().toLowerCase()).filter(Boolean));
  const isNew = (p) => !loggedNames.has((p.planName || '').trim().toLowerCase());
  const time = (p) => Date.parse(p.createdAt || '') || 0;
  const newPlans = (templates || []).filter(isNew).sort((a, b) => time(b) - time(a)).slice(0, newLimit);
  const newIds = new Set(newPlans.map(p => p.id));
  const latest = Math.max(0, ...(templates || []).map(time));
  const weekStart = latest - 7 * 24 * 60 * 60 * 1000;
  const seen = new Set();
  const savedPlans = (templates || [])
    .filter(p => !newIds.has(p.id) && (time(p) === 0 || time(p) >= weekStart))
    .sort((a, b) => (time(a) === 0 ? Infinity : time(a)) < (time(b) === 0 ? Infinity : time(b)) ? 1 : -1)
    .filter(p => {
      const key = (p.planName || '').trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
  return { newPlans, savedPlans };
}

// The "Recent workouts" group in the logger's Existing Plan dropdown. Saved
// templates only exist when the client ticked "Save this session as a repeat
// template" on the summary screen, so most past workouts never show up there
// — this rebuilds plan-shaped entries straight from history instead, so
// anything logged recently is one tap away without having been saved.
//
// One entry per workout name (case-insensitive, trimmed), taken from the
// most recent session with that name; names that already exist as a saved
// plan (`excludeNames`) are skipped so the dropdown doesn't list them twice.
// `sessions` is the same {date, planName, exercises} shape that
// rankTemplatesByPerformance takes. Sets keep only their reusable fields
// (reps/weight/distanceKm/time) — the loaders blank `time` and pre-fill
// weights from PREV the same as for a saved plan.
export function buildRecentWorkoutPlans(sessions, excludeNames = [], limit = 5) {
  const excluded = new Set(excludeNames.map(n => (n || '').trim().toLowerCase()));
  const seen = new Set();
  const recent = [];
  const ordered = (sessions || [])
    .map((s, idx) => ({ s, idx }))
    // Latest date first; within one date, the later-logged session first.
    .sort((a, b) => (String(b.s.date || '').localeCompare(String(a.s.date || ''))) || (b.idx - a.idx))
    .map(({ s }) => s);
  for (const s of ordered) {
    if (recent.length >= limit) break;
    const name = (s.planName || '').trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key) || excluded.has(key)) continue;
    const exercises = (s.exercises || [])
      .filter(ex => ex && ex.name && Array.isArray(ex.sets) && ex.sets.length > 0)
      .map(ex => ({
        name: ex.name,
        sets: ex.sets.map(set => {
          const out = {};
          ['reps', 'weight', 'distanceKm', 'time'].forEach(k => {
            if (set[k] !== undefined && set[k] !== null) out[k] = set[k];
          });
          return out;
        })
      }));
    if (exercises.length === 0) continue;
    seen.add(key);
    const entry = { id: `recent:${s.date}:${key}`, planName: name, date: s.date, exercises, createdBy: 'recent' };
    // For the start screen's overview sheet ("1 h 55 m · 540 kcal").
    if (s.durationSeconds > 0) entry.durationSeconds = s.durationSeconds;
    if (s.caloriesBurned > 0) entry.caloriesBurned = s.caloriesBurned;
    recent.push(entry);
  }
  return recent;
}

// Short "8 Oct" label for a YYYY-MM-DD date, shown next to each recent
// workout in the dropdown.
export function formatShortLogDate(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
