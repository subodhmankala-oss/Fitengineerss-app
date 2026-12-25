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
    // The library draws at up to 2x. 1.5x looks the same at this size and needs
    // little more than half the graphics memory.
    this.renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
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

  // Closed: gives back the memory of the exercise, keeps the (small) renderer.
  rest() {
    this.angles = null;
    this.request?.abort();
    this.clear();
    for (const skin of this.skins.values()) skin.then((texture) => texture.dispose(), () => {});
    this.skins.clear();
    this.renderer.setSize(1, 1, false);
  }
}

// One player for the whole visit, moved into whichever Form Guide is open.
// Browsers never give back all the memory of a WebGL canvas, so a new one per
// guide would add up over a workout.
let shared = null;

export function openPlayer(holder, options, onLost) {
  if (!shared) {
    const canvas = document.createElement('canvas');
    canvas.className = 'guide-3d-canvas';
    shared = { canvas, player: new DemoPlayer(canvas, options), onLost: null };
    const mine = shared;
    canvas.addEventListener('webglcontextlost', () => {
      // This canvas is finished: the next guide starts a new one.
      if (shared === mine) shared = null;
      mine.player.dispose();
      mine.onLost?.();
    });
  }
  const { canvas, player } = shared;
  const use = shared;
  use.onLost = onLost;
  holder.appendChild(canvas);
  return {
    load: (...args) => player.load(...args),
    close() {
      if (canvas.parentNode !== holder) return; // another guide has it now
      use.onLost = null;
      canvas.remove();
      player.rest();
    }
  };
}
