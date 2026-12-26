// Library exercises that have a 3D demo in the Form Guide, by exercises.id —
// never by name, so renaming a library exercise keeps its demo and a
// similar name can't pick up the wrong movement. An exercise not listed here
// just shows its video.
//
// `clip` is the id in the 3D library's catalog (src/vendor/exercise-player).
// After changing this list run tools/copy-exercise-3d.mjs, which copies the
// files each clip needs and refreshes exercise3dMuscles.json.
// A new clip also needs its two camera angles in exercise3dViews.json: where
// the camera looks (center), from which side (from; z is the body's front, x
// its left) and how many metres fit in the picture (size). Without them it
// plays with the library's own turning view.
import MUSCLES from './exercise3dMuscles.json' with { type: 'json' };

// The folder is served with a one-year cache (vercel.json): when the files
// themselves change, use a new version folder.
export const EXERCISE_3D_DATA = '/exercise-3d/v1';

// Off until Apple has approved version 1.0 of the iPhone app; set to true for
// the next app update. The website always shows the demos.
export const EXERCISE_3D_IN_APPS = false;

export const EXERCISE_3D_CLIPS = {
  'db2f054e-2ffd-44af-b2bb-c52a3e61e362': 'lat-pulldown', // Lat Pull Down
  '3ccd5a11-c7b0-47e6-9ab1-a07cf14c7cfe': 'front-plank-on-elbows', // Plank
  'a72a3119-a7a5-4d6b-8a22-cf21d6e2ed9d': 'leg-swings-front-to-back', // Leg Swing
  'd53d8200-2315-4306-8afc-098dc2bf3cb2': 'arm-circles-front-back', // Arm Circle
  '863fcd92-c1e9-4af1-80ce-ec09ff757b52': 'dumbbell-curl', // Bicep Curl (Dumbbell)
  '7c03dc28-deea-4565-8d76-d824000b558b': 'dumbbell-incline-bench-press', // Incline Dumbbell Press
  'ef9b4dde-fcaa-4b47-bc06-e6f70d38cd40': 'cable-bar-pushdown', // Triceps Pushdown
  '8248a422-73b0-4c8a-a2a0-ac1c4fd8acae': 'cable-rope-face-pulls', // Face Pull
  '41c9fca0-a9eb-4a79-9f83-6981f7751ed8': 'machine-leg-extension', // Leg Extension
  'eef80c06-f57e-4504-a7fe-809e24bc019b': 'glute-bridge', // Glute Bridge
  '3e0c3b8a-8d18-4b2a-b0bc-6c952a397bb8': 'mountain-climber', // Mountain Climber
  'c421174e-4b3d-4c59-99fe-21ac97b700f8': 'dumbbell-lateral-raise', // Lateral Raise
  '23cce71a-a630-43c9-a1c0-c546de26f24a': 'cat-camel', // Cat Camel
  '20a7b0de-ea02-49a2-95d7-7ab596f3f25e': 'incline-treadmill-walk', // Incline Walk
  '4832f046-222e-47b6-8afd-93d6eca79b2f': 'dumbbell-shrug', // Shrug (Dumbbell)
  'e8dd08d7-a14d-4c0b-ba70-245a8c0557de': 'barbell-bench-press', // Bench Press (Barbell)
  'fb3cb018-78cd-4a24-b6fd-8ad37f208464': 'machine-seated-cable-row', // Seated Cable Row
  'a3e11b02-aed9-4008-9d13-d2e0559a1484': 'dumbbell-farmer-carry', // Farmer Walk
  '14259b0f-98e6-4c73-96ac-98df71484e52': 'machine-pec-fly', // Pec Deck Fly
  'f5b88ca6-7c33-4c6d-adc4-54a78fdc0e06': 'seated-leg-curl', // Seated Leg Curl (Machine)
  '5cc9457e-8df8-49b4-ac39-fea7f4d90126': 'bird-dog', // Bird Dog
  '45ae51d3-0bd3-4f9e-9b32-b3c37091e8ac': 'dumbbell-single-arm-row', // One Arm Dumbbell Row
  '6c8b1e13-1a4e-4626-adbf-b45c5efe5103': 'dumbbell-bench-press', // Bench Press (Dumbbell)
  '87491c1e-272e-4aab-94f3-4befecf77f97': 'cable-crossover-rear-delt-fly', // Rear Delt Fly (Cable)
  '21ce143e-db4a-44ce-9f3e-24af6aab5d50': 'machine-chest-press', // Chest Press (Machine)
  'bbd3b99f-1862-49d7-92d8-02e0bf2ff8a9': 'machine-leg-press', // Leg Press
  '364cbcd9-3c43-4199-98de-5982a849a0c7': 'push-up', // Push Up
  'e58908aa-a6a6-460b-8804-b585ebb027cf': 'dumbbell-hammer-curl', // Hammer Curl (Dumbbell)
  '5e6a44e7-2f50-4a11-952c-6529dc1e3d05': 'sit-up', // Sit Up
  '69b77acd-4527-4cbc-93c1-bf93f6fed3e8': 'barbell-romanian-deadlift' // Romanian Deadlift
};

// { clip, muscles } for a library exercise id, or null. `muscles` is how hard
// each muscle works (0-1), in the clip's own order, for the player's colours.
export function getExercise3d(exerciseId) {
  const clip = Object.hasOwn(EXERCISE_3D_CLIPS, exerciseId || '') ? EXERCISE_3D_CLIPS[exerciseId] : null;
  return clip ? { clip, muscles: MUSCLES[clip] || [] } : null;
}
