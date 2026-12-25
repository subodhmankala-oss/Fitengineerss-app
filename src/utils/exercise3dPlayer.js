// The 3D player and three.js. Only ever loaded with import() from
// Exercise3DViewer, so they form a chunk of their own that is downloaded when
// a 3D demo is opened. vite.config.js keeps that chunk out of the service
// worker's precache by this file's name.
export { ExercisePlayer } from '../vendor/exercise-player';
