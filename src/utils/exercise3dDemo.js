import { EXERCISE_3D_DATA, EXERCISE_3D_IN_APPS, getExercise3d } from '../data/exercise3d';
import { isNativeApp, publicOrigin } from '../native/platform';

// A playing demo takes 60-100 MB of memory, so phones that report 2 GB or
// less keep the video. Only Chrome-based browsers report it; iPhones don't.
const hasMemoryFor3d = () => !(navigator.deviceMemory <= 2);

// The 3D demo to show here for a library exercise, or null for the video.
export function getDemo3d(exerciseId) {
  if (isNativeApp() && !EXERCISE_3D_IN_APPS) return null;
  return hasMemoryFor3d() ? getExercise3d(exerciseId) : null;
}

// The iOS/Android apps don't carry the demo files; they load them from the
// website (vercel.json allows it).
export const demo3dFolder = () => publicOrigin() + EXERCISE_3D_DATA;

// A still picture of the demo, see-through around the body.
export const demo3dStill = (clip, sex) => `${demo3dFolder()}/stills/${clip}-${sex === 'female' ? 'female' : 'male'}.webp`;
