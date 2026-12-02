// ─── MUSCLE GROUP TAXONOMY ───
// Maps every exercise name to the muscle group(s) it trains, for the Weekly
// Muscle Analytics feature. Deliberately separate from exerciseLibrary.js's
// inferPrimary()/inferCategory() (used for the exercise picker's filter
// chips/subtitles) — that taxonomy is coarser (7 categories, 1 label per
// exercise) and not meant to double as a volume-tracking source of truth.
// This module targets the 11 canonical muscle groups the analytics screen
// tracks individually.
//
// Compound lifts credit BOTH a primary and secondary muscle (matching how
// real training-log apps like Hevy/Strong count sets — a Bench Press set
// counts as 1 working set for Chest AND 1 for Triceps, not a fractional
// split). Isolation lifts credit one muscle only.

import { isCardioExercise, isWarmupExercise, isStretchExercise, GLUTE_MED_RE } from '../data/exerciseLibrary.js';

export const MUSCLE_GROUPS = [
  'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms',
  'Core', 'Glutes', 'Quads', 'Hamstrings', 'Calves', 'Tibialis'
];

// Muscles most people never train directly. Tracked and drawn like any
// other, but left out of a week's stats when they got 0 sets there — so
// they never show as Neglected, never trigger a "zero sets" insight and
// never pull down the Balance score for someone who doesn't train them.
export const OPTIONAL_MUSCLES = new Set(['Tibialis']);

// Push / Pull / Legs / Core categorization (Section 3 — Training Distribution).
export const MUSCLE_TO_PPLC = {
  Chest: 'Push', Shoulders: 'Push', Triceps: 'Push',
  Back: 'Pull', Biceps: 'Pull', Forearms: 'Pull',
  Glutes: 'Legs', Quads: 'Legs', Hamstrings: 'Legs', Calves: 'Legs', Tibialis: 'Legs',
  Core: 'Core'
};

// Which body-diagram view (Section 2 heat map) each muscle is most
// recognizable/visible on. Drives the heat map's chip row and the per-muscle
// thumbnail (MuscleThumbnail), each of which shows a muscle on exactly one
// view. The diagram overlays themselves (muscleBodyShapes.js) are allowed to
// draw a muscle on both views — Shoulders renders the anterior delt on the
// front and the rear delt on the back.
export const MUSCLE_BODY_VIEW = {
  Chest: 'front', Shoulders: 'front', Biceps: 'front', Forearms: 'front', Core: 'front', Quads: 'front', Tibialis: 'front',
  Back: 'back', Triceps: 'back', Glutes: 'back', Hamstrings: 'back', Calves: 'back'
};

// "Large" muscles get the larger weekly target band, "small" muscles the
// smaller one; the bands themselves depend on the client's level (see
// TARGET_BANDS_BY_LEVEL in muscleAnalytics.js: intermediate 12–20 / 8–15).
export const LARGE_MUSCLES = new Set(['Chest', 'Back', 'Shoulders', 'Quads', 'Hamstrings', 'Glutes']);

// Ordered, most-specific-first keyword rules. Each rule maps to either a
// single muscle string or a [primary, secondary] pair (secondary optional).
// `test` receives the lowercased exercise name.
const RULES = [
  // ── Library top-up (2026-12-02): names a later, broader rule gets wrong ──
  // Reverse Nordic is a quad move ("nordic" alone is the hamstring curl);
  // Glute Ham Raise is hamstring-led; pike / handstand push-ups are
  // overhead presses, not chest push-ups; Bench Dip is the triceps dip;
  // "throw" contains "row"; Copenhagen Plank loads the adductors (Glutes in
  // this taxonomy, as in MUSCLE_TEXT_RULES); a trap bar deadlift is
  // quad-heavier than a barbell one.
  { test: n => /reverse nordic/.test(n), muscles: ['Quads'] },
  { test: n => /glute.?ham raise/.test(n), muscles: ['Hamstrings', 'Glutes'] },
  { test: n => /(pike|handstand) push.?up/.test(n), muscles: ['Shoulders', 'Triceps'] },
  { test: n => /bench dip/.test(n), muscles: ['Triceps'] },
  { test: n => /rotational throw/.test(n), muscles: ['Core', 'Shoulders'] },
  { test: n => /copenhagen/.test(n), muscles: ['Glutes', 'Core'] },
  { test: n => /trap bar deadlift/.test(n), muscles: ['Glutes', 'Quads'] },
  { test: n => /burpee pull.?up/.test(n), muscles: ['Back', 'Core'] },
  // ── Isolation arms (checked before compound "press"/"row" rules) ──
  // "glute" excluded: Glute Kickback is a hip move, not a triceps kickback.
  // "pulldown"/"row" excluded: Lat Pulldown (Close Grip) is a back move.
  // Close grip bench: the narrow grip makes it triceps-led, chest assisting.
  { test: n => /close.?grip/.test(n) && /bench/.test(n), muscles: ['Triceps', 'Chest'] },
  // Diamond push-up: the narrow hand position makes it triceps-led.
  { test: n => /diamond/.test(n) && /push.?up/.test(n), muscles: ['Triceps', 'Chest'] },
  { test: n => /(triceps|tricep|skullcrusher|pushdown|kickback|close.?grip)/.test(n) && !/(chest dip|^dip$|bench|glute|pulldown|\brow)/.test(n), muscles: ['Triceps'] },
  // Checked before the generic "curl" rule below — "Wrist Curl" and
  // "Reverse Curl" both contain "curl" and would otherwise be misclassified
  // as Biceps. Reverse Curl (pronated/overhand grip) is brachioradialis/
  // forearm-dominant, not a biceps move — matches this module's own
  // RECOMMENDED_EXERCISES, which already lists Reverse Curl under Forearms.
  { test: n => /wrist|reverse curl/.test(n), muscles: ['Forearms'] },
  // Loaded carries (Farmer Walk, suitcase/sandbag carry, yoke walk). Grip is
  // the limiting factor (Forearms), with the traps/delts holding the load —
  // matching this module's own RECOMMENDED_EXERCISES, which already lists
  // Farmer Walk under Forearms. Without this rule these sets mapped to NO
  // muscle group and were silently dropped from every analytics number.
  { test: n => /farmer|suitcase carry|yoke walk|waiter.?s walk|sandbag carry|loaded carry/.test(n), muscles: ['Forearms', 'Shoulders'] },
  // Sled Push / Sled Pull (Hyrox): drive through the legs — quads and glutes
  // do the pushing or pulling. Wall Ball: a squat into an overhead throw, so
  // quads and shoulders. Same 2-muscle-credit reasoning as Burpee below.
  // Sled Pull is the rope hand-over-hand drag: lats and biceps do the pulling.
  { test: n => /sled pull/.test(n), muscles: ['Back', 'Biceps'] },
  { test: n => /sled push/.test(n), muscles: ['Quads', 'Glutes'] },
  // Rowing machine: a full-body pull (legs drive, back pulls). Same 2-muscle
  // credit as Burpee/Battle Rope rather than a "full body" bucket. Must precede
  // the generic "row" rule below, which would call it Back/Biceps.
  { test: n => /air rowing|rowing machine|\brower\b/.test(n), muscles: ['Back', 'Quads'] },
  { test: n => /wall ball/.test(n), muscles: ['Quads', 'Shoulders'] },
  // Hammer curls (neutral grip, incl. Cross Body): brachialis/biceps plus the
  // brachioradialis, so they credit Forearms too. Must precede the generic
  // curl rule below, which would otherwise claim them as Biceps only.
  { test: n => /hammer/.test(n) && /curl/.test(n), muscles: ['Biceps', 'Forearms'] },
  // Any other curl: the forearms only hold the grip, so they get a quarter
  // set rather than the usual secondary half (see SECONDARY_WEIGHT).
  { test: n => /(bicep|curl)/.test(n) && !/(leg curl|hip curl|wrist curl|hamstring|nordic)/.test(n), muscles: ['Biceps', 'Forearms'], secondaryWeight: 0.25 },

  // ── Shoulders (rotator cuff) ──
  // Checked BEFORE the calf rule below: coaches type this exercise freehand
  // and "Rotator calf" is a common misspelling of "Rotator cuff", which the
  // substring /calf/ rule then credited to Calves (a real bug — a 1 kg
  // shoulder-rehab movement showed up as calf training). Matching "rotator"
  // first claims both the correct spelling and that typo. The rotator cuff
  // (infraspinatus/teres, over the shoulder blade) is drawn and counted as
  // part of Back — previously Shoulders.
  { test: n => /rotator|external rotation|internal rotation|infraspinatus|\bteres\b/.test(n), muscles: ['Back'] },

  // ── Legs (isolation first, then compound) ──
  // Requires an actual calf MOVEMENT (raise/press/extension) or the plural
  // "calves", rather than the bare substring "calf" — the loose version
  // matched any custom name that merely contained those four letters.
  { test: n => /\bcalves\b/.test(n) || (/\bcalf\b/.test(n) && /(raise|press|extension|curl)/.test(n)), muscles: ['Calves'] },
  // Tibialis anterior: the FRONT of the shin, its own group (not Calves,
  // which sit on the back of the lower leg).
  { test: n => /tibialis|tib bar/.test(n), muscles: ['Tibialis'] },
  // Glute Med moves (clamshell, band walks, side-lying leg raise...): ahead of
  // the Core "leg raise" rule and the Cardio walk check.
  { test: n => GLUTE_MED_RE.test(n), muscles: ['Glutes'] },
  { test: n => /(glute|hip thrust|glute bridge|hip abduction|hip adduction)/.test(n), muscles: ['Glutes'] },
  // Cable Pull Through: a hip hinge, not a row (it used to hit the row rule).
  { test: n => /pull.?through/.test(n), muscles: ['Glutes', 'Hamstrings'] },
  // Leg curls bend the knee, which the calves (gastrocnemius) help with; the
  // glutes don't.
  { test: n => /leg curl/.test(n), muscles: ['Hamstrings', 'Calves'] },
  // "kettlebell swing" added: a hip-hinge posterior-chain move, classified
  // the same as Romanian Deadlift / Good Morning here.
  // Kettlebell swing is glute-led (hip snap), hamstrings assist.
  { test: n => /kettlebell swing/.test(n), muscles: ['Glutes', 'Hamstrings'] },
  { test: n => /(hamstring|nordic|romanian|stiff.?leg|good morning|single.?leg deadlift)/.test(n), muscles: ['Hamstrings', 'Glutes'] },
  { test: n => /(leg extension)/.test(n), muscles: ['Quads'] },
  // "box jump" added alongside "box squat" — both explosive quad/glute moves.
  // "Side Hops" and "Steppers" added (2026-08-25 coverage audit): both are
  // explosive/repetitive lower-body drills with the same Quads+Glutes
  // profile as the jump/step moves already in this rule — Side Hops is a
  // lateral hopping conditioning move (see exerciseLibrary.js's mm:ss-timed
  // set shape for it), Steppers a marching/stepping drill alongside Step-up
  // in the exercise picker's A-Z list.
  // Squat Press / thruster: a squat driven straight into an overhead press.
  { test: n => /squat press|thruster/.test(n), muscles: ['Quads', 'Shoulders'] },
  { test: n => /(squat|lunge|leg press|step.?up|wall sit|split squat|hack squat|box squat|box jump|side hops?|steppers?)/.test(n), muscles: ['Quads', 'Glutes'] },
  // Sumo: the wide stance shifts the load to the glutes and inner thighs.
  { test: n => /sumo/.test(n), muscles: ['Glutes', 'Hamstrings'] },
  { test: n => /(deadlift|rack pull)/.test(n), muscles: ['Hamstrings', 'Back'] },

  // ── Core ──
  // "ball slam" and "jumping jack" added — both full-body/conditioning moves
  // with no other clear muscle-group home in this taxonomy; classified as
  // Core, the most defensible single bucket for them.
  // "Bird Dog" and "Cat Camel" added (2026-08-25 coverage audit) — real
  // bodyweight core/mobility drills a client logs actual working sets of
  // (see exerciseLibrary.js's isBodyweightExercise comment: they used to be
  // stuck under isWarmupExercise instead, contributing zero to calories —
  // same principle applies here, they belong in Core, not unmapped).
  // Shoulder Taps: a plank that loads one arm at a time, so the shoulders
  // lead and the core holds the hips square.
  { test: n => /shoulder taps?/.test(n), muscles: ['Shoulders', 'Core'] },
  // Jumping Jack: a calf-driven hop with the arms swinging overhead.
  { test: n => /jumping jack/.test(n), muscles: ['Calves', 'Shoulders'] },
  { test: n => /(crunch|plank|sit.?up|russian twist|leg raise|knee raise|oblique|v.?up|ab wheel|hollow|dead bug|mountain climber|ball slam|bird dog|cat camel|flutter kick|heel taps?|woodchop|pallof|side bend|windshield wiper|\bhundred\b)/.test(n), muscles: ['Core'] },
  // Reverse hyper: hip extension with the torso fixed, so glutes lead and the
  // lower back assists. Checked before the hyperextension rule below.
  { test: n => /reverse hyper/.test(n), muscles: ['Glutes', 'Back'] },
  // Back extensions: the lower back (erector spinae) extends the spine, the
  // glutes extend the hip.
  { test: n => /(superman|hyperextension|back extension)/.test(n), muscles: ['Back', 'Glutes'] },
  // Burpee: full-body conditioning move: Core (plank/crunch phase) + Quads
  // (jump/squat phase) is the most representative 2-muscle credit available
  // in this taxonomy, rather than inventing a "full body" category.
  { test: n => /burpee/.test(n), muscles: ['Core', 'Quads'] },
  // High Knees (and High Knees Walk): rapid knee-drive cardio move — hip
  // flexors/Quads doing the actual driving, Core stabilizing the torso.
  // Same 2-muscle-credit reasoning as Burpee above.
  // "Foot Fires" added (2026-08-25 coverage audit) — same rapid-footwork
  // conditioning profile as High Knees (see exerciseLibrary.js: both are
  // bodyweight/reps drills tagged Cardio, added the same day), so it gets
  // the same Quads+Core credit here.
  { test: n => /(high knees|foot fires)/.test(n), muscles: ['Quads', 'Core'] },
  // Battle Rope and Beast Walk (2026-08-25 coverage audit): full-body
  // conditioning moves with no clean single-muscle home in this taxonomy —
  // Battle Rope is upper-body-dominant (arm slams) with heavy core bracing,
  // Beast Walk is a quadruped bear-crawl variant driven by the same
  // shoulders + core combination. Same reasoning as Burpee/High Knees above:
  // best 2-muscle credit available rather than inventing a "full body" bucket.
  { test: n => /(battle rope|beast walk)/.test(n), muscles: ['Shoulders', 'Core'] },

  // ── Shoulders ──
  // "pull apart" (Band Pull Apart) added — a rear-delt isolation move,
  // classified the same as Face Pull/Reverse Fly.
  { test: n => /(rear delt|reverse fly|face pull|pull apart)/.test(n), muscles: ['Shoulders', 'Back'] },
  // Shrugs are the traps, which this app counts under Back; the forearms only
  // hold the bar, so they get a quarter set.
  { test: n => /(shrug)/.test(n), muscles: ['Back', 'Forearms'], secondaryWeight: 0.25 },
  { test: n => /(lateral raise|side lateral|front raise|upright row|y raise)/.test(n), muscles: ['Shoulders'] },
  // Landmine press: an angled press, so the upper chest helps more than the
  // triceps do.
  { test: n => /landmine press/.test(n), muscles: ['Shoulders', 'Chest'] },
  // "shoulders?\s*press" (not just singular "shoulder press") — "Shoulders
  // Press" is this app's own default/most-used exercise name (see
  // WorkoutTracker.jsx) and was previously falling through unmapped because
  // the plural form didn't match the old singular-only regex.
  {
    test: n => /(shoulders?\s*press|overhead press|arnold|military press|behind neck|clean and press|push press|behind.?the.?neck)/.test(n)
      // "Dumbbell Press (Seated)" has "seated" AFTER "press" ("Press
      // (Seated)"), so a single sequential "seated.*press" pattern misses
      // it — check both words appear anywhere, order-independent, instead.
      // A seated press with no chest/bench qualifier defaults to shoulder
      // press in standard gym naming.
      || (/seated/.test(n) && /press/.test(n)),
    muscles: ['Shoulders', 'Triceps'],
  },

  // ── Back (pulling compounds) ──
  // "\blat " — a bare "lat " also matched the end of "flat", so Flat Bench
  // Press was credited to Back/Biceps instead of Chest/Triceps.
  // Pullovers: a straight-arm lat move with the chest assisting, no biceps.
  { test: n => /pullover/.test(n), muscles: ['Back', 'Chest'] },
  // Straight-arm moves keep the elbow locked, so the biceps do nothing; the
  // triceps long head helps pull the arm down.
  { test: n => /straight.?arm/.test(n), muscles: ['Back', 'Triceps'] },
  // Scapular pull-up: only the shoulder blades move, the elbows stay straight.
  { test: n => /scap/.test(n) && /pull.?up/.test(n), muscles: ['Back'] },
  // Chest-supported rows: "chest" here is the pad, not the muscle (the name
  // otherwise falls through to the chest-press rule).
  { test: n => /chest.?supported/.test(n), muscles: ['Back', 'Biceps'] },
  { test: n => /(row|pulldown|pull.?up|chin.?up|\blat |t.?bar|pendlay|v.?bar)/.test(n), muscles: ['Back', 'Biceps'] },

  // ── Chest ──
  // Flyes / crossovers / pec deck are isolation: the arms stay nearly straight,
  // so the triceps do no work (they used to inherit the press rule's Triceps).
  { test: n => /(fly|pec deck|crossover)/.test(n) && !/(push|dip|press)/.test(n), muscles: ['Chest'] },

  // ── Chest (pressing compounds) ──
  // "incline.*press"/"decline.*press" catches named variants that don't
  // literally contain "bench" or "chest" (e.g. "Incline Dumbbell Press",
  // "Incline Barbell Press" — both real, selectable exercises in this app's
  // library) — checked here only after the curl/row rules above already
  // claimed any incline curl/row variant, so this can't misfire on those.
  // "smith machine" (for the unqualified "Press (Smith Machine)" entry) is a
  // judgment call — the name alone doesn't specify chest vs. shoulder, and a
  // flat smith-machine bench press is the more common gym-vernacular default
  // for an unqualified "Press (Smith Machine)" than a shoulder press.
  { test: n => /(bench|chest|fly|pec deck|push.?up|crossover|dip|around the world|floor press|incline.*press|decline.*press|smith machine|svend)/.test(n), muscles: ['Chest', 'Triceps'] },
];

// How much of a set the second-listed (secondary) muscle gets: a bench press
// set is 1 Chest set + 0.5 Triceps set. A rule's `secondaryWeight` overrides it.
export const SECONDARY_WEIGHT = 0.5;

const memo = new Map();
const weightMemo = new Map();

// ── Catalog fallback ──
// The admin Exercise Library lets the admin type free-text Primary/Secondary
// muscles (e.g. "Lower Trapezius, Latissimus Dorsi"). Those never fed the
// analytics, so an exercise whose NAME matches none of the RULES above was
// credited to no muscle. This maps that text onto the same 12 groups (no new
// groups) and is consulted ONLY when no name rule matched — so every exercise
// the rules already classify keeps exactly the same numbers.
const MUSCLE_TEXT_RULES = [
  [/tibialis/, 'Tibialis'],
  [/teres|infraspinatus|supraspinatus|subscapularis|rotator/, 'Back'],
  [/trapez|\btraps?\b|rhomboid|latissimus|\blats?\b|erector|lower back|\bback\b|spinal/, 'Back'],
  [/delt|shoulder|rotator/, 'Shoulders'],
  [/pec|chest/, 'Chest'],
  [/bicep|brachialis/, 'Biceps'],
  [/tricep/, 'Triceps'],
  [/forearm|brachioradialis|grip|wrist/, 'Forearms'],
  [/\babs?\b|abdomin|core|oblique|transverse/, 'Core'],
  [/glute|abductor|adductor|hip/, 'Glutes'],
  [/quad|thigh/, 'Quads'],
  [/hamstring/, 'Hamstrings'],
  [/calf|calves|soleus|gastroc/, 'Calves']
];

// Free text ("Lower Trapezius, Latissimus Dorsi") → canonical groups, in
// order of appearance, de-duped.
export function parseMuscleText(text) {
  const out = [];
  String(text || '').toLowerCase().split(/[,/;&+]|\band\b/).forEach(part => {
    const hit = MUSCLE_TEXT_RULES.find(([re]) => re.test(part));
    if (hit && !out.includes(hit[1])) out.push(hit[1]);
  });
  return out;
}

// The primary muscle gets the full set; every other DIFFERENT group named in
// the rest of the primary field or the secondary field gets a secondary share
// (SECONDARY_WEIGHT each). "Lower Trapezius, Latissimus Dorsi" + "Rhomboids,
// Forearms, Rear Delts" is [Back, Forearms, Shoulders] (Rhomboids is Back
// again, so it adds nothing). Falls back to Category only if both fields
// resolve to nothing.
function groupsFromCatalogRow(row) {
  const primary = parseMuscleText(row.primary_muscle);
  const secondary = parseMuscleText(row.secondary_muscle);
  const out = [...new Set([...primary, ...secondary])];
  if (!out.length) return parseMuscleText(row.category).slice(0, 1);
  return out;
}

let catalogMuscles = new Map();
const catalogListeners = new Set();

// Called with the DB exercise rows each time the library loads.
export function setCatalogMuscles(rows) {
  const next = new Map();
  (rows || []).forEach(row => {
    const name = (row?.name || '').trim().toLowerCase();
    if (!name) return;
    const groups = groupsFromCatalogRow(row);
    if (groups.length) next.set(name, groups);
  });
  const changed = next.size !== catalogMuscles.size
    || [...next].some(([k, v]) => (catalogMuscles.get(k) || []).join() !== v.join());
  if (!changed) return;
  catalogMuscles = next;
  memo.clear();
  weightMemo.clear();
  catalogListeners.forEach(fn => fn());
}

// Lets a mounted screen re-render once the catalog lands (the library loads
// async, usually after the first analytics render). Returns an unsubscribe.
export function subscribeCatalogMuscles(fn) {
  catalogListeners.add(fn);
  return () => catalogListeners.delete(fn);
}

// Returns an array of 1–2 canonical muscle group names for a given exercise
// name. Name rules win; otherwise the catalog's Primary/Secondary muscle text
// is used. Unrecognized/custom exercise names return [] (no muscle credited)
// — callers should treat that as "excluded from analytics", not an error.
export function getMuscleGroupsForExercise(exerciseName) {
  if (!exerciseName) return [];
  const key = exerciseName.trim().toLowerCase();
  if (memo.has(key)) return memo.get(key);

  // Mobility warm-up drills and cool-down stretches train no muscle, even
  // when their name says one ("Spiderman Lunge", "Hamstring Stretch").
  if (isWarmupExercise(exerciseName) || isStretchExercise(exerciseName)) {
    memo.set(key, []);
    return [];
  }
  const rule = RULES.find(r => r.test(key));
  // Distance/duration cardio (Running, Cycling, Walking...) isn't a strength
  // set. Its catalog text ("Cardio" / "Legs, Core") used to leak through as a
  // full Core or Glutes set per session, so the fallback skips it.
  const result = rule ? rule.muscles
    : isCardioExercise(exerciseName) ? []
    : (catalogMuscles.get(key) || []);
  memo.set(key, result);
  return result;
}

// Fraction of a set one working set of this exercise counts toward `muscle`:
// 1 for the primary muscle, SECONDARY_WEIGHT (or the rule's override) for the
// secondary, 0 if the exercise doesn't train it.
export function getMuscleWeight(exerciseName, muscle) {
  const groups = getMuscleGroupsForExercise(exerciseName);
  const i = groups.indexOf(muscle);
  if (i < 0) return 0;
  if (i === 0) return 1;
  const key = exerciseName.trim().toLowerCase();
  if (!weightMemo.has(key)) {
    const rule = RULES.find(r => r.test(key));
    weightMemo.set(key, rule?.secondaryWeight ?? SECONDARY_WEIGHT);
  }
  return weightMemo.get(key);
}

// Add Exercise body picker: does this exercise mainly train `muscle`?
// Primary mover only (a bench press is Chest, not Triceps). Falls back to the
// catalog's own primary_muscle for names the rules above don't recognise.
export function exerciseTargetsMuscle(exercise, muscle) {
  if (!muscle) return true;
  const groups = getMuscleGroupsForExercise(exercise?.name);
  if (groups.length) return groups[0] === muscle;
  return String(exercise?.primary_muscle || exercise?.primary || '').trim().toLowerCase() === muscle.toLowerCase();
}
