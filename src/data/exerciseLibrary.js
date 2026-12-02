// ─── SHARED EXERCISE LIBRARY ───
// One source of truth for the exercise picker used on BOTH the client
// (WorkoutTracker) and the coach (TrainerDashboard) sides, so they always
// offer the same set of exercises. It's the union of the coach's long A-Z
// list and the client's curated library, de-duped and sorted A-Z, with a
// category + primary-muscle inferred for the modal's filter chips and
// muscle subtitle.

import { memoByName } from '../utils/memoByName.js';

export const EXERCISE_CATEGORIES = ['All', 'Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Cardio', 'Warm Up', 'Stretch', 'Whole Body'];

// Mobility warm-up drills (added 2026-12-02 with the library top-up, see
// sql/supabase_exercise_library_additions.sql). They behave exactly like Arm
// Circle / Leg Swing: reps only, no weight, no calories, no muscle sets, and
// they join the Warm-up card at the top of the logger. Several contain words
// other rules key on ("Walking Knee Hug" would be KM+TIME cardio, "Spiderman
// Lunge" a quads set, "Scapular Push-up" a chest set), so every classifier
// checks this list first.
const MOBILITY_WARMUP_NAMES = [
  "World's Greatest Stretch", '90/90 Hip Switch', 'Thoracic Open Book', 'Spiderman Lunge',
  'Walking Knee Hug', 'Walking Quad Pull', 'Hip Circles', 'Ankle Mobility (Knee to Wall)',
  'Scapular Push-up', 'Wall Slides', 'Band Pass-Through', 'Squat to Stand',
];
const MOBILITY_WARMUP_SET = new Set(MOBILITY_WARMUP_NAMES.map(n => n.toLowerCase()));

// Cool-down stretches (the "Stretch" chip): logged as a timed hold, but they
// burn nothing above rest and train no muscle (see isStretchExercise). A
// pattern rather than a list so a coach's own "Quad Stretch" is caught too.
const STRETCH_RE = /\bstretch(es)?\b|child'?s pose|\bcobra\b|downward dog/;

// Cardio exercises are logged as distance + time instead of weight + reps
// (see isCardioExercise below) — the set shape and the picker/table UI both
// branch on this list.
//
// 'High Knees', 'High Knees Walk' and 'Foot Fires' are all tagged Cardio
// here (the picker's filter category), but none of them actually use the
// KM+TIME set shape below — 'High Knees' and 'Foot Fires' are bodyweight/
// reps (isBodyweightExercise) and 'High Knees Walk' is weight+meters
// (isLoadedCarryExercise), each excluded from isCardioExercise explicitly
// so their own classifiers win instead.
const CARDIO_NAMES = ['Running', 'Jogging', 'Cycling', 'Cross Trainer', 'Incline Walk', 'Walking', 'High Knees', 'High Knees Walk', 'Foot Fires'];

// Names that show under the picker's "Warm Up" filter chip (inferCategory
// below). Arm Circle + Leg Swing are auto-added to a fresh client workout
// log so a warm-up block is there by default, and contribute no weight/
// calories at all (see isWarmupExercise's own, narrower name list further
// down — NOT the same list as this one). Bird Dog and Cat Camel are real
// bodyweight core/mobility drills a client can log actual working sets of
// — findable under this same filter, but classified as Bodyweight (see
// isBodyweightExercise) rather than zero-contribution warm-up filler.
const WARMUP_NAMES = ['Arm Circle', 'Leg Swing', 'Bird Dog', 'Cat Camel', ...MOBILITY_WARMUP_NAMES];

// Glute Med (side-of-hip) moves: abductions, clamshells, band walks, hip
// hikes. Shared with the muscle map's Glute Med region (muscleRegions.js) and
// the muscle-credit rules (muscleGroups.js). Checked first in inferCategory/
// inferPrimary so "Lateral Band Walk" isn't Cardio and "Side-Lying Leg
// Raise" isn't Core.
export const GLUTE_MED_RE = /abduct|clam ?shell|fire hydrant|lateral (band )?walk|monster walk|side.?lying (leg|hip)|crab walk|hip hike|side.?step/;

// Coach-side A-Z list (formerly LIVE_EXERCISE_LIST in TrainerDashboard).
const COACH_NAMES = [
  'Ab Wheel Rollout', 'Arnold Press', 'Around the World (Chest)', 'Assisted Pull-up', 'Assisted Dip',
  'Back Extension', 'Ball Slam', 'Band Pull Apart', 'Barbell Curl', 'Barbell Hip Thrust', 'Barbell Row',
  'Barbell Squat', 'Battle Rope', 'Beast Walk', 'Behind Neck Press', 'Bench Press', 'Bent Over Dumbbell Row',
  'Bent Over Row (Barbell)', 'Bicep Curl (Cable)', 'Bicep Curl (Dumbbell)', 'Box Jump', 'Box Squat',
  'Bulgarian Split Squat', 'Burpee', 'Cable Crossover', 'Cable Crunch', 'Cable Curl', 'Cable Fly', 'Chair Squat',
  'Cable Kickback', 'Cable Pull Through',
  'Calf Raise (Machine)', 'Chest Dip', 'Chest Fly (Dumbbell)',
  'Chest Press (Machine)', 'Chin-up', 'Clean and Press', 'Close Grip Bench Press', 'Concentration Curl',
  'Crunch', 'Curtsy Lunge', 'Dead Bug', 'Deadlift', 'Decline Bench Press', 'Decline Crunch',
  'Deficit Push-up', 'Diamond Push-up', 'Dip', 'Dumbbell Curl', 'Dumbbell Fly',
  'Dumbbell Press (Seated)', 'Dumbbell Row', 'Dumbbell Squat',
  'EZ Bar Curl', 'EZ Bar Skullcrusher', 'Face Pull', 'Face Pull (Cable)', 'Farmer Walk', 'Floor Press',
  'Front Raise', 'Front Raise (Barbell)', 'Front Squat', 'Glute Bridge', 'Glute Kickback', 'Goblet Squat',
  'Good Morning', 'Hack Squat', 'Hanging Knee Raise', 'High Cable Curl',
  'High Row (Machine)', 'Hip Abduction (Machine)', 'Hip Adduction (Machine)', 'Hip Thrust', 'Hyperextension',
  'Incline Barbell Press', 'Incline Dumbbell Curl', 'Incline Dumbbell Press', 'Incline Dumbbell Row',
  'Incline Push-up', 'Jump Squat', 'Jumping Jack', 'Kettlebell Swing', 'Kettlebell Goblet Squat',
  'Kneeling Cable Crunch', 'Lat Pulldown', 'Lat Pulldown (Close Grip)',
  'Lateral Raise', 'Lateral Raise (Cable)', 'Lateral Raise (Machine)', 'Leg Curl (Lying)',
  'Leg Press', 'Leg Press (Narrow Stance)', 'Leg Raise', 'Low Cable Row', 'Lunge', 'Lying Triceps Extension',
  'Military Press', 'Mountain Climber', 'Neutral Grip Pull-up', 'Oblique Crunch', 'One Arm Cable Row',
  'One Arm Dumbbell Row', 'Overhead Press (Barbell)', 'Overhead Press (Dumbbell)', 'Overhead Triceps Extension',
  'Pec Deck Fly', 'Pendlay Row', 'Plank', 'Preacher Curl', 'Press (Smith Machine)',
  'Push-up (Wide Grip)', 'Rack Pull', 'Rear Delt Fly', 'Rear Delt Fly (Cable)', 'Rear Delt Fly (Machine)',
  'Reverse Curl', 'Reverse Fly', 'Reverse Lunge', 'Romanian Deadlift', 'Romanian Deadlift (Dumbbell)', 'Russian Twist',
  'Seated Cable Row', 'Seated Calf Raise', 'Seated Dumbbell Curl', 'Seated Leg Curl', 'Seated Row (Machine)',
  'Shoulder Press (Barbell)', 'Shoulder Press (Dumbbell)', 'Shoulder Press (Machine)', 'Shrug',
  'Side Lateral Raise', 'Single Leg Deadlift', 'Single Leg Press', 'Skullcrusher',
  'Smith Machine Squat', 'Split Squat', 'Squat', 'Standing Calf Raise', 'Step-up', 'Steppers', 'Stiff Leg Deadlift', 'Straight Bar Curl',
  'Sumo Deadlift', 'Superman', 'T-Bar Row', 'Triceps Dip', 'Triceps Extension (Cable)', 'Triceps Extension (Dumbbell)',
  'Triceps Kickback', 'Triceps Pushdown', 'Triceps Rope Pushdown', 'Upright Row (Barbell)', 'Upright Row (Cable)',
  'Upright Row (Dumbbell)', 'V Up', 'V-Bar Pulldown', 'Wide Grip Pull-up', 'Wrist Curl', 'Zercher Squat',
];

// Client-side curated names (from WorkoutTracker's presetExercises + library) that
// use a slightly different naming — kept so existing client selections still resolve.
const CLIENT_NAMES = [
  'Shoulders Press', 'Biceps Curls', 'One Arm Row', 'Lat Pull Down', 'Flat Bench Press', 'Incline Dumbbell Press',
  'Barbell Squat', 'Romanian Deadlift', 'Overhead Triceps Extension', 'Plank',
  'Assisted Dip', 'Assisted Pull-up', 'Back Extension',
  'Barbell Curl', 'Barbell Row', 'Bench Press (Barbell)', 'Bench Press (Dumbbell)',
  'Bent Over Row (Barbell)', 'Bicep Curl (Dumbbell)', 'Bulgarian Split Squat', 'Cable Fly Crossovers',
  'Cable Kickback', 'Calf Raise', 'Chest Dip', 'Chest Fly (Dumbbell)',
  'Concentration Curl', 'Crunch', 'Deadlift (Barbell)', 'Decline Bench Press', 'Dumbbell Fly', 'Dumbbell Row',
  'Face Pull', 'Front Raise', 'Front Squat', 'Glute Bridge', 'Goblet Squat', 'Good Morning', 'Hack Squat',
  'Hip Thrust', 'Incline Bench Press (Barbell)', 'Incline Dumbbell Curl',
  'Jump Squat', 'Kettlebell Swing', 'Leg Curl (Machine)', 'Leg Press',
  'Mountain Climber', 'Overhead Press (Barbell)', 'Pec Deck Fly', 'Pendlay Row', 'Preacher Curl', 'Push Press',
  'Rear Delt Fly', 'Reverse Curl', 'Russian Twist', 'Seated Cable Row', 'Seated Leg Curl',
  'Shoulder Press (Machine)', 'Shoulder Taps', 'Side Hops', 'Side Plank', 'Single-Leg Romanian Deadlift', 'Sit Up', 'Skullcrusher',
  'Smith Machine Squat', 'Sumo Deadlift', 'T-Bar Row', 'Triceps Dip',
  'Triceps Pushdown', 'Upright Row', 'Wall Sit', 'Wrist Curl', 'Zercher Squat', 'One Leg Step-Ups',
];

// Added for the picker's sub-group chips (Upper/Mid/Lower Chest, Mid Back,
// Lower Abs, Obliques, biceps/triceps heads, Tibialis…) so every region has
// real options. Names the shared DB catalog already has (Low to high cable
// fly, Meadows Row, Seal Row, Hammer Curls, Hanging Leg Raises…) are
// deliberately not repeated here — a near-identical static name would show
// as a second row.
const REGION_NAMES = [
  // Chest
  'Incline Cable Fly', 'High to Low Cable Fly', 'Decline Push-up', 'Reverse Grip Bench Press',
  'Landmine Press', 'Incline Chest Press (Machine)',
  // Back
  'Inverted Row', 'Scapular Pull-up', 'Kelso Shrug', 'Cable Y Raise', 'Reverse Hyperextension',
  // Rotator cuff (infraspinatus / teres)
  'External Rotation (Cable)', 'External Rotation (Band)', 'Side-Lying External Rotation',
  // Arms
  'Bayesian Cable Curl', 'Drag Curl', 'Spider Curl', 'Cross Body Hammer Curl', 'Reverse Grip Pushdown',
  // Core
  'Reverse Crunch', 'Bicycle Crunch', 'Flutter Kicks', 'Heel Taps', 'Cable Woodchopper', 'Pallof Press',
  'Dumbbell Side Bend', 'Windshield Wipers', 'Hollow Hold',
  // Legs
  'Tibialis Raise', 'Tib Bar Raise', 'Seated Tibialis Raise', 'Nordic Hamstring Curl', 'Sissy Squat', 'Cossack Squat',
  // Glute Med (Fire Hydrant is in the DB catalog as "Fire Hydrant Bodyweight")
  'Cable Hip Abduction', 'Seated Band Abduction', 'Clamshell', 'Lateral Band Walk', 'Monster Walk',
  'Side-Lying Leg Raise', 'Hip Hike',
];

// Distance/duration cardio names. 'walking lunge' is excluded from the bare
// walk match (it's a leg exercise, not KM+TIME). Stair Climber, Shadow
// Boxing and Heavy Bag are Cardio for the chip but log as mm:ss rounds (see
// isCardioExercise / isTimedExercise); Sprint Intervals and Hill Sprints log
// distance + time like Running.
const CARDIO_NAME_RE = /(running|jogging|\brun\b|\bjog\b|cycling|\bcycle\b|\bbike\b|treadmill|cross trainer|elliptical|incline walk|rowing machine|air rowing|ski ?erg|\bswim|high knees|foot fires?|stair ?climb|sprints?\b|shadow ?box|heavy bag)/;

// Keyword classifier → one filter category. Order matters (specific first).
export function inferCategory(name) {
  const n = name.toLowerCase();
  if (MOBILITY_WARMUP_SET.has(n) || /(arm circle|leg swing|bird dog|cat camel)/.test(n)) return 'Warm Up';
  if (STRETCH_RE.test(n)) return 'Stretch';
  if (GLUTE_MED_RE.test(n)) return 'Legs';
  // 'air rowing' must be checked here, before the Back regex below — 'row'
  // is a bare substring there and 'rowing' contains it, so without this
  // Air Rowing silently fell through to Back (and showed "Back / Lats" as
  // its primary muscle via the identical bug in inferPrimary). Confirmed
  // 2026-08-25.
  if (CARDIO_NAME_RE.test(n) || (/\bwalk(ing)?\b/.test(n) && !/farmer|beast|lunge/.test(n))) return 'Cardio';
  if (/(crunch|plank|sit-?up|sit up|russian twist|leg raise|knee raise|mountain climber|dead bug|superman|oblique|v-?up|v up|ab wheel|hollow|hyperextension|back extension|dead ?bug|beast walk|battle rope|shoulder taps?|flutter kick|heel taps?|woodchop|pallof|side bend|windshield wiper|\bhundred\b)/.test(n)) return 'Core';
  // Leg/Nordic curls are hamstring moves and Glute Kickback a hip move —
  // excluded so they land in Legs instead of Arms.
  if (/(curl|triceps|tricep|skullcrusher|pushdown|kickback|wrist|preacher|concentration|lying triceps)/.test(n) && !/leg curl|nordic|hamstring|glute/.test(n)) return 'Arms';
  if (/(squat|lunge|deadlift|leg press|leg curl|leg extension|calf|glute|hip thrust|hip abduction|hip adduction|step-?up|steppers?\b|good morning|bulgarian|box jump|split squat|hack|wall sit|kettlebell|curtsy|rack pull|single leg deadlift|stiff leg|farmer|sled (push|pull)|side hops?|nordic|tibialis|tib bar)/.test(n)) return 'Legs';
  if (/(shoulder|lateral raise|front raise|rear delt|reverse fly|upright row|arnold|military|overhead press|behind neck|face pull|shrug|clean and press|push press|band pull apart|y raise|landmine press)/.test(n)) return 'Shoulders';
  if (/(row|pulldown|pull-?up|pull up|chin-?up|chin up|lat |t-bar|pendlay|pull through|v-bar|pullover|rotator|external rotation|internal rotation)/.test(n)) return 'Back';
  if (/(bench|chest|fly|pec deck|push-?up|push up|dip|crossover|around the world|floor press|press)/.test(n)) return 'Chest';
  // Compound/full-body moves that don't isolate one region (Ball Slam,
  // Burpee, Jumping Jack) fall through every regex above to here — this
  // used to be an unlabeled 'Other' bucket with no filter chip in
  // EXERCISE_CATEGORIES, so these were only reachable under "All". Now a
  // real "Whole Body" chip.
  return 'Whole Body';
}

// Short primary-muscle label for the row subtitle.
export function inferPrimary(name) {
  const n = name.toLowerCase();
  if (MOBILITY_WARMUP_SET.has(n)) return 'Mobility';
  if (STRETCH_RE.test(n)) return 'Stretch';
  if (GLUTE_MED_RE.test(n)) return 'Glutes';
  // See the matching comment in inferCategory above — same 'air rowing'
  // must-check-before-Back reasoning applies here.
  if (CARDIO_NAME_RE.test(n) || (/\bwalk(ing)?\b/.test(n) && !/farmer|beast|lunge/.test(n))) return 'Cardio';
  if (/(skullcrusher|pushdown|triceps|tricep|kickback|close grip|dip)/.test(n) && !/chest dip|^dip$|glute|pulldown|\brow/.test(n)) return 'Triceps';
  // Checked before the generic "curl" rule below — "Wrist Curl" and
  // "Reverse Curl" both contain "curl" and would otherwise be mislabeled
  // Biceps. Matches the Forearms classification in muscleGroups.js.
  if (/wrist|reverse curl/.test(n)) return 'Forearms';
  if (/(curl|preacher|concentration)/.test(n) && !/leg curl|nordic|hamstring/.test(n)) return 'Biceps';
  if (/calf/.test(n)) return 'Calves';
  if (/tibialis|tib bar/.test(n)) return 'Tibialis';
  if (/(glute|hip thrust|glute bridge|kickback)/.test(n)) return 'Glutes';
  if (/(hamstring|nordic|romanian|stiff leg|leg curl|good morning|single leg deadlift)/.test(n)) return 'Hamstrings';
  if (/(squat|lunge|leg press|leg extension|step-?up|steppers?\b|wall sit|split squat|hack|sled (push|pull))/.test(n)) return 'Quadriceps';
  if (/side hops?/.test(n)) return 'Calves';
  if (/deadlift/.test(n)) return 'Posterior Chain';
  if (/(crunch|plank|sit-?up|russian twist|leg raise|knee raise|oblique|v-?up|ab wheel|superman|hyperextension|back extension|mountain climber|dead bug|beast walk|battle rope|shoulder taps?|flutter kick|heel taps?|hollow|woodchop|pallof|side bend|windshield wiper|\bhundred\b)/.test(n)) return 'Core / Abs';
  if (/rotator|external rotation|internal rotation/.test(n)) return 'Rotator Cuff';
  if (/(rear delt|reverse fly|face pull)/.test(n)) return 'Rear Delts';
  if (/shrug/.test(n)) return 'Trapezius';
  if (/(lateral raise|side lateral|y raise)/.test(n)) return 'Side Delts';
  if (/(shoulder|overhead press|arnold|military|front raise|upright row|behind neck|clean and press|push press|landmine press)/.test(n)) return 'Shoulders';
  if (/(row|pulldown|pull-?up|chin-?up|lat |pullover)/.test(n)) return 'Back / Lats';
  if (/(bench|chest|fly|pec deck|push-?up|crossover|dip|around the world|floor press|svend|incline.*press|decline.*press)/.test(n)) return 'Chest';
  return 'Full Body';
}

// Merge, de-dupe (case-insensitive), classify, sort A-Z.
export const EXERCISE_LIBRARY = (() => {
  const seen = new Set();
  const out = [];
  [...COACH_NAMES, ...CLIENT_NAMES, ...REGION_NAMES, ...CARDIO_NAMES, ...WARMUP_NAMES].forEach(name => {
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ name, category: inferCategory(name), primary: inferPrimary(name) });
  });
  return out.sort((a, b) => a.name.localeCompare(b.name));
})();

// Names that stay in EXERCISE_LIBRARY (and so still resolve correctly for
// any client/coach with real logged history under them — see the
// CLIENT_NAMES comment above) but shouldn't be offered as their own row in
// the Add Exercise picker going forward, because a specific-equipment
// sibling already covers the same movement and having both is just
// confusing duplication:
//   - 'Bench Press' — 'Bench Press (Barbell)' and 'Bench Press (Dumbbell)'
//     already exist as the two real distinct options.
//   - 'Shoulders Press' — a plural/no-equipment near-duplicate of the
//     Shoulder Press (Barbell)/(Dumbbell)/(Machine) family.
// Deliberately NOT touching the other near-duplicates found in the same
// audit (Lat Pull Down/Lat Pulldown, Deadlift, Face Pull, Front Raise,
// Biceps Curls) — those only have a single named variant, not a full
// Barbell+Dumbbell split, so hiding the bare name isn't as clear-cut.
export const PICKER_HIDDEN_NAMES = ['Bench Press', 'Shoulders Press'];

// A cardio exercise is logged as distance (km) + time instead of weight +
// reps. Checked by category rather than a fixed name list so a custom
// exercise the client types in (e.g. "Swimming") is also recognized.
//
// 'High Knees' / 'High Knees Walk' / 'Foot Fires' are excluded here even
// though they're tagged Cardio category (see CARDIO_NAMES) — they use the
// bodyweight/reps and loaded-carry/meters set shapes respectively, not
// KM+TIME. 'Air Rowing' is excluded the same way (added 2026-08-25, fixing
// the category-only bug above) — it's now correctly tagged Cardio for the
// picker's filter chip, but it stays on the mm:ss-only isTimedExercise
// shape below, not KM+TIME, since there's no real distance being tracked.
export const isCardioExercise = memoByName((name) => {
  if (!name) return false;
  if (/high knees|foot fires?|air rowing|ski ?erg|stair ?climb|shadow ?box|heavy bag/.test(name.toLowerCase())) return false;
  return inferCategory(name) === 'Cardio';
});

// Timed exercises (isometric holds like plank, wall sit) are logged with duration only,
// shown with a stopwatch UI instead of weight + reps fields.
//
// Air Rowing (a rowing-machine erg session with no resistance/distance
// tracked, unlike Rowing Machine's distance+time cardio shape above) is
// logged the same way — minutes:seconds only, no weight/reps.
//
// Battle Rope is logged here too — it's a bodyweight, mm:ss-timed move
// (no weight field, matching how it's actually trained: rounds of work by
// duration, not by rep count), so it reuses this same duration-only shape
// rather than the weight+reps Bodyweight/+Add Weight toggle below.
//
// Side Hops is logged the same duration-only way (mm:ss, no weight/reps) —
// it's trained as rounds of continuous hopping, not a rep count.
//
// Foot Fires (rapid alternating-leg "fast feet" drill, added 2026-08-25) is
// the one exercise that matches BOTH this and isBodyweightExercise below —
// unlike Battle Rope/Side Hops it DOES keep the Bodyweight/+Add Weight
// toggle, with the reps field replaced by this duration field instead of
// being dropped entirely (see the render logic in WorkoutTracker.jsx, which
// checks isBodyweightExercise(name) && isTimedExercise(name) as its own
// combined case ahead of the plain timed-only branch).
export const isTimedExercise = memoByName((name) => {
  if (!name) return false;
  const n = name.toLowerCase();
  // Plank push-ups, up-downs, toe taps and twists are rep-based moves, not holds.
  if (/plank\s*(to\s*)?(push|up[\s-]?down|toe\s*tap|twist)|push[\s-]?up.*plank|toe\s*taps?.*plank|twist.*plank/.test(n)) return false;
  if (MOBILITY_WARMUP_SET.has(n)) return false;
  if (STRETCH_RE.test(n)) return true;
  return /\bplank\b|side plank|wall sit|hollow hold|dead hang|air rowing|ski ?erg|battle rope|side hops?|foot fires?|\bhundred\b|stair ?climb|shadow ?box|heavy bag|\bl-?sit\b|plate pinch/.test(n);
});

// Loaded carries (Farmer Walk/Carry, suitcase carry, yoke walk, etc.) are
// logged as weight (kg) + distance (meters) instead of weight + reps — reps
// don't mean anything for a walk. Reuses the same {weight, reps} set shape
// as a normal strength exercise (reps holds the meters number); only the
// column labels differ, so no schema/data changes are needed.
export const isLoadedCarryExercise = memoByName((name) => {
  if (!name) return false;
  const n = name.toLowerCase();
  return /farmer|suitcase carry|overhead carry|yoke walk|waiter.?s walk|sandbag carry|loaded carry|high knees walk|sled (push|pull)|sandbag lunge/.test(n);
});

// Bodyweight exercises (push-ups, mountain climbers, jumping jacks, burpees,
// high knees, foot fires, beast walk/bear crawl, leg raises, sit-ups,
// bodyweight squats) are usually logged with no added weight, but a client
// can wear a weighted vest or hold a plate, so the logger offers a
// Bodyweight/+Add Weight toggle instead of always requiring a KG number.
// Foot Fires (added 2026-08-25) is classified Cardio (see CARDIO_NAMES/
// inferCategory) and keeps this Bodyweight/+Add Weight toggle, but ALSO
// matches isTimedExercise above — it's logged by duration (mm:ss), not rep
// count, so the toggle's second field is a time field instead of the usual
// reps field. See the combined isBodyweightExercise+isTimedExercise render
// branch in WorkoutTracker.jsx. 'high knees' also matches inside 'High Knees
// Walk', but that name
// is caught by isLoadedCarryExercise first in the render priority order, so
// this overlap never actually shows the wrong UI for it. 'beast walk'
// contains 'walk' too, but
// inferCategory/inferPrimary explicitly exclude it from the Cardio walk
// match (see the 'beast' exclusion there), so it never competes with the
// KM+TIME cardio shape.
//
// 'squat' is matched as an exact full-name check (^squat$), not a substring
// like the others — a bare substring would also catch every loaded variant
// (Barbell Squat, Goblet Squat, Front Squat, Smith Machine Squat, Box
// Squat, Split Squat, Bulgarian Split Squat, Hack Squat, Dumbbell Squat,
// Kettlebell Goblet Squat, Zercher Squat...), all of which are
// genuinely loaded exercises that should keep the normal weight+reps
// fields. Only the plain "Squat" preset (bodyweight air squat) and "Chair
// Squat" (a bodyweight sit-to-stand off a chair, occasionally loaded with a
// held plate/dumbbell) get the toggle.
//
// Bird Dog, Cat Camel and Shoulder Taps (added 2026-08-19) round out the
// bodyweight core/mobility set: they were previously either stuck under
// isWarmupExercise (Bird Dog/Cat Camel — zero weight field, zero calorie
// contribution, no matter how many real working reps were logged) or not
// recognized by any classifier at all (Shoulder Taps — fell through to a
// plain loaded exercise asking for a barbell-style KG number, which makes
// no sense for a plank-position bodyweight move). All three now default to
// Bodyweight like push-ups/mountain climbers, with the same +Add Weight
// escape hatch for a held plate/weighted vest.
//
// Glute Bridge (added 2026-08-19) is matched by its full two-word name only
// — not a bare 'glute' substring, which would also catch Glute Kickback —
// so its loaded cousins (Barbell Hip Thrust, Hip Thrust) are unaffected and
// stay always-loaded. A plain glute bridge is usually bodyweight but often
// loaded with a barbell across the hips, exactly the push-up/mountain-
// climber pattern this toggle exists for.
//
// Step-Up/One Leg Step-Ups (added 2026-09-07) are usually done bodyweight
// (stepping onto a box/bench) but often loaded with a pair of dumbbells, so
// they get the same Bodyweight/+Add Weight toggle. Matched as 'step-?ups?'
// (with the hyphen optional) rather than a bare 'step' substring, so this
// doesn't also catch unrelated future exercise names; 'steppers?\b' is kept
// as its own separate alternative since 'Steppers' (a stepper-machine
// cardio exercise) is a different name than 'Step-up'/'Step-Ups'.
//
// Crunch/Oblique Crunch/Decline Crunch (added 2026-09-13) are bodyweight-
// first ab moves, same family as sit-up/leg raise above — reported as
// missing the toggle entirely, always forcing a plain loaded KG field.
// '(?<!cable )crunch' excludes Cable Crunch and Kneeling Cable Crunch,
// which are genuinely always-loaded cable-machine exercises (the word
// immediately before "crunch" is "cable" in both), so they correctly keep
// the plain weight+reps fields instead of gaining a nonsensical toggle.
//
// Pull-up/Dip variants + a handful of core moves (added 2026-09-13) — found
// via a full sweep of every exercise name against this classifier after the
// Crunch fix, looking for names that read as bodyweight-first but weren't
// matching anything above:
//   - chin-?up / (?<!assisted )pull-?up — Chin-up, Neutral Grip Pull-up,
//     Wide Grip Pull-up are as fundamentally bodyweight as Push-up (already
//     matched above), just the opposite direction; often done with an added
//     weighted vest/belt, exactly the push-up/mountain-climber pattern this
//     toggle exists for.
//   - (?<!assisted )\bdip\b — Dip, Chest Dip, Triceps Dip, same reasoning.
//   - Both pull-up and dip patterns exclude "Assisted " (Assisted Pull-up,
//     Assisted Dip) on purpose — those use a counterweight machine, so the
//     number a coach/client enters is how much assistance was subtracted,
//     not weight added. "Bodyweight / + Add Weight" doesn't map onto that;
//     they correctly keep the plain weight+reps field.
//   - hanging knee raise — same movement family as Leg Raise above.
//   - v[ -]up — same family as Sit-up above.
//   - superman, dead ?bug — bodyweight core-stability moves, same tier as
//     Bird Dog/Cat Camel above.
//   - ab wheel — Ab Wheel Rollout is always bodyweight, no external load.
//
// Back Extension/Hyperextension/Russian Twist (added 2026-09-13) are the
// same "usually bodyweight, sometimes loaded with a plate" pattern as Glute
// Bridge above — a hyperextension-bench move or a seated twist done with no
// equipment most of the time, but often held-plate-loaded for more
// resistance, so they get the same toggle rather than forcing a KG field
// that reads wrong on every unloaded rep.
//
// Plank/Side Plank/Wall Sit (added 2026-09-13) match BOTH this and
// isTimedExercise below — same combined case as Foot Fires (see the long
// comment on isTimedExercise), which already drives a generic, working
// "duration instead of reps, plus the Bodyweight/+Add Weight toggle" render
// path with no other code changes needed. A weighted plank (plate on the
// back) or weighted wall sit (holding dumbbells) is mainstream enough that
// forcing these to stay pure-bodyweight-only (no way to log the added
// load) was a real gap, not a deliberate exclusion — unlike Battle
// Rope/Side Hops just above in isTimedExercise, which genuinely don't have
// a sensible "add weight" case and stay excluded on purpose.
//
// Lunge/Calf Raise (added 2026-09-13) join the Squat exact-name exception
// above for the same reason Squat needed one: both are commonly done pure
// bodyweight OR loaded (dumbbells in hand, or a machine), same ambiguity as
// squat. Exact-name match only, not a substring — 'Reverse Lunge'/'Curtsy
// Lunge' and 'Calf Raise (Machine)'/'Seated Calf Raise' are specific,
// genuinely always-loaded variants (the same distinction that keeps
// 'Barbell Squat'/'Goblet Squat'/etc. excluded from the bare 'squat' match).
//
// Standing Calf Raise (added 2026-09-29) is the bodyweight-or-loaded version
// of Calf Raise, so it joins the same exact-name exception ('Seated Calf Raise'
// and 'Calf Raise (Machine)' stay always-loaded).
//
// Bulgarian Split Squat (added 2026-10-27) joins the same exact-name
// exception: it is often done bodyweight and then loaded with dumbbells, so
// it gets the Bodyweight/+Add Weight toggle instead of a bare KG box that
// reads "0" on unloaded sets. Plain 'Split Squat' is unchanged.
//
// Jump Squat (added 2026-09-25) is a plyometric bodyweight move, not a loaded
// squat variant — it used to be listed with those above, so it asked for a
// KG number and was priced as weight training (with a per-set rest credit)
// instead of vigorous calisthenics. It now gets the Bodyweight/+Add Weight
// toggle like Burpee, and the 8.0 MET vigorous bracket in liveWorkoutTimer.
//
// Jump Rope / Skipping (added 2026-09-26) is only ever a custom exercise —
// it isn't in the library — so it landed on the plain weight+reps shape and
// asked for a KG number. It now gets the Bodyweight toggle too; its reps are
// skips, priced by liveWorkoutTimer's own jump-rope branch.
export const isBodyweightExercise = memoByName((name) => {
  if (!name) return false;
  const n = name.toLowerCase();
  // Warm-up drills are zero-contribution (isWarmupExercise), not bodyweight
  // work, and a machine is never bodyweight ("Ab Crunch Machine").
  // Library top-up names (2026-12-02) at the end of the pattern below: jumps,
  // pistols, hanging/ball core moves, L-Sit and Copenhagen holds, and the
  // home band moves (Band Row, Band Curl …), where a KG box means nothing.
  if (MOBILITY_WARMUP_SET.has(n) || /machine/.test(n)) return false;
  if (['squat', 'squats', 'chair squat', 'chair squats', 'lunge', 'lunges', 'calf raise', 'calf raises', 'standing calf raise', 'calf raise (standing)', 'single-leg calf raise', 'tibialis raise', 'sissy squat', 'cossack squat', 'bulgarian split squat', 'walking lunge', 'lateral lunge'].includes(n)) return true;
  return /push[- ]?up|mountain climber|jumping jack|jump squat|jump ?rope|skipping|double unders?|burpee|high knees|foot fires?|steppers?\b|step-?ups?\b|beast walk|leg raise|sit-?up|sit up|bird dog|cat camel|shoulder taps?|glute bridge|(?<!cable )crunch|chin-?up|(?<!assisted )pull-?up|(?<!assisted )\bdip\b|hanging knee raise|\bv[ -]up\b|superman|dead ?bug|ab wheel|back extension|hyperextension|russian twist|\bplank\b|wall sit|inverted row|nordic|clam ?shell|fire hydrant|band walk|monster walk|hip hike|band abduction|flutter kicks?|heel taps?|windshield wipers?|\bhundred\b|jump lunge|broad jump|skater jumps?|pistol squat|frog pump|reverse nordic|toes.to.bar|dragon flag|stir the pot|body saw|jackknife|hanging oblique knee raise|bear crawl|\bl-?sit\b|copenhagen|^band (row|lat pulldown|curl|pushdown|face pull|lateral raise)/.test(n);
});

// True zero-contribution warm-up reps (Arm Circle, Leg Swing) — no weight/KG
// field at all (not even the Bodyweight/+Add Weight toggle other bodyweight
// moves get), and no calorie contribution (see computeLiveCalories). These
// are the exercises auto-added to a fresh client workout log by default.
//
// Deliberately an explicit name list, NOT inferCategory(name) === 'Warm Up'
// as this used to read — Bird Dog and Cat Camel share that same picker
// filter category (real mobility drills worth finding under "Warm Up") but
// are actual bodyweight core work a client logs real sets of, not filler
// that's always worth exactly 0 calories. Deriving this from the category
// meant every rep of Bird Dog/Cat Camel was silently discarded from every
// calorie total no matter how it was logged. See isBodyweightExercise above
// for where they're classified now.
const ZERO_CONTRIBUTION_WARMUP_NAMES = ['Arm Circle', 'Leg Swing'];

export const isWarmupExercise = memoByName((name) => {
  if (!name) return false;
  const n = name.toLowerCase();
  return MOBILITY_WARMUP_SET.has(n) || ZERO_CONTRIBUTION_WARMUP_NAMES.some((w) => w.toLowerCase() === n);
});

// Cool-down stretches (Hamstring Stretch, Child's Pose, Pigeon Stretch …):
// logged as a timed hold (isTimedExercise), but priced at 0 kcal and given
// no muscle sets, since holding a stretch isn't training. Unlike the warm-up
// drills they are NOT isWarmupExercise, so they stay where they're added
// (the end of the session) instead of jumping into the top Warm-up card.
export const isStretchExercise = memoByName((name) => {
  if (!name) return false;
  const n = name.toLowerCase();
  return !MOBILITY_WARMUP_SET.has(n) && STRETCH_RE.test(n);
});
