// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ made: 0 }));
vi.mock('../vendor/exercise-player', () => ({
  ExercisePlayer: class {
    constructor() {
      h.made += 1;
      Object.assign(this, { skins: new Map(), clear: vi.fn(), dispose: vi.fn(), controls: { addEventListener() {} }, renderer: { setPixelRatio() {}, setSize: vi.fn() } });
    }
    async load() { return false; }
  }
}));

describe('the shared 3D player', () => {
  let openPlayer;
  const div = () => document.createElement('div');
  beforeEach(async () => { vi.resetModules(); h.made = 0; ({ openPlayer } = await import('./exercise3dPlayer')); });

  it('is reused from guide to guide', () => {
    const [a, b] = [div(), div()];
    openPlayer(a, {}).close();
    expect(a.querySelector('canvas')).toBeNull();
    openPlayer(b, {});
    expect(b.querySelector('canvas')).not.toBeNull();
    expect(h.made).toBe(1);
  });

  it('is not taken from a newer guide when an older one closes', () => {
    const [a, b] = [div(), div()];
    const old = openPlayer(a, {});
    openPlayer(b, {});
    old.close();
    expect(b.querySelector('canvas')).not.toBeNull();
  });

  it('is replaced after the phone takes its graphics away', () => {
    const lost = vi.fn();
    const a = div();
    openPlayer(a, {}, lost);
    a.querySelector('canvas').dispatchEvent(new Event('webglcontextlost'));
    expect(lost).toHaveBeenCalledTimes(1);
    openPlayer(div(), {});
    expect(h.made).toBe(2);
  });
});
