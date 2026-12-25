// The 3D player and three.js. Only ever loaded with import() from
// Exercise3DViewer, so they form a chunk of their own that is downloaded when
// a 3D demo is opened. vite.config.js keeps that chunk out of the service
// worker's precache by this file's name.
import { ExercisePlayer } from '../vendor/exercise-player';
import VIEWS from '../data/exercise3dViews.json';
import { createAngleSwitcher } from './exercise3dAngles';

// Plays a demo from our own hand-picked camera angles (exercise3dViews.json)
// in place of the library's slowly turning view: the main angle for a few
// reps, then the second, and back — until someone turns the body themselves.
export class DemoPlayer extends ExercisePlayer {
  constructor(canvas, options) {
    let onFrame = null;
    super(canvas, { ...options, onFrame: (frame) => onFrame?.(frame) });
    this.angles = null;
    onFrame = (frame) => {
      const angle = this.angles?.next(frame);
      if (angle) this.look(this.view(angle));
    };
    this.controls.addEventListener('start', () => { this.angles = null; });
  }

  async load(id, sex, opacity) {
    this.angles = null;
    const shown = await super.load(id, sex, opacity);
    const views = VIEWS[id]?.[sex];
    if (!shown || !views) return shown;
    const angles = views.map(({ center, from, size }) => ({ center, from, height: size, width: size }));
    // The player goes back to the clip's own camera when it is resized.
    this.loaded.skin.clip.header.camera = angles[0];
    this.home = this.view(angles[0]);
    this.look(this.home);
    this.controls.autoRotate = false;
    this.angles = createAngleSwitcher(angles, this.frames);
    return shown;
  }
}
