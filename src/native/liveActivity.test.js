import { describe, it, expect } from 'vitest';
import { buildRestDetail } from './liveActivity.js';

describe('buildRestDetail', () => {
  it('names the next unfinished set with its target', () => {
    const ex = { sets: [{ isCompleted: true, weight: '10', reps: '8' }, { isCompleted: false, weight: '10', targetReps: '5-10' }, { isCompleted: false }] };
    expect(buildRestDetail(ex)).toBe('Next: set 2 of 3 (10 kg x 5-10 reps)');
  });
  it('falls back to the previous session numbers', () => {
    expect(buildRestDetail({ sets: [{ isCompleted: false, weightFromPrev: '40', repsFromPrev: '12' }] })).toBe('Next: set 1 of 1 (40 kg x 12 reps)');
  });
  it('leaves the target out when there is none', () => {
    expect(buildRestDetail({ sets: [{ isCompleted: false }, { isCompleted: false }] })).toBe('Next: set 1 of 2');
  });
  it('says so when every set is done, ignoring warm-ups', () => {
    expect(buildRestDetail({ sets: [{ isWarmup: true, isCompleted: false }, { isCompleted: true }, { isCompleted: true }] })).toBe('All 2 sets done');
  });
  it('is empty without an exercise', () => {
    expect(buildRestDetail(undefined)).toBe('');
  });
});
