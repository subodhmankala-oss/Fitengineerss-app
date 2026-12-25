import { describe, it, expect } from 'vitest';
import { createAngleSwitcher } from './exercise3dAngles';

const play = (s, frames, loops) => {
  const cuts = [];
  for (let l = 0; l < loops; l++) for (let f = 0; f < frames; f++) { const a = s.next(f); if (a) cuts.push([l, f, a]); }
  return cuts;
};

describe('3D demo camera angles', () => {
  it('alternates between the angles, only as a loop starts over', () => {
    expect(play(createAngleSwitcher(['A', 'B'], 100), 100, 5)).toEqual([[2, 0, 'B'], [4, 0, 'A']]);
  });
  it('stays on a single angle', () => {
    expect(play(createAngleSwitcher(['A'], 100), 100, 6)).toEqual([]);
  });
});
