import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, cleanup } from '@testing-library/react';

const plugin = vi.hoisted(() => ({
  sync: vi.fn(() => Promise.resolve({ ok: true })),
  end: vi.fn(() => Promise.resolve({ ok: true })),
  getActions: vi.fn(() => Promise.resolve({ actions: [] })),
  ackActions: vi.fn(() => Promise.resolve({ ok: true })),
  addListener: vi.fn(() => Promise.resolve({ remove: vi.fn() })),
}));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => plugin }));
vi.mock('./platform.js', () => ({ isNativeApp: () => true, nativePlatform: () => 'ios' }));

import { lockScreenSlots, applyLockScreenAction, useRestLiveActivity } from './liveActivity.js';

const bench = {
  name: 'Bench Press',
  sets: [
    { isCompleted: true, weight: '40', reps: '10' },
    { isCompleted: false, weight: '40', reps: '10', weightFromPrev: true, repsFromPrev: true },
    { isCompleted: false, weight: '', targetReps: '8-12' },
  ],
};
const legRaise = { name: 'Alternate Leg Raise', bodyweightMode: true, sets: [{ isCompleted: false, reps: '20', weight: '0' }] };

describe('lockScreenSlots', () => {
  it('lists the sets still to do from the exercise just worked onward', () => {
    expect(lockScreenSlots([bench, legRaise], 'Bench Press')).toEqual([
      { exercise: 'Bench Press', setIndex: 1, number: 2, total: 3, reps: 10, kg: 40 },
      { exercise: 'Bench Press', setIndex: 2, number: 3, total: 3, reps: 8, kg: 0 },
      { exercise: 'Alternate Leg Raise', setIndex: 0, number: 1, total: 1, reps: 20, kg: null },
    ]);
  });
  it('stops at a timed or cardio exercise, and skips warm-ups', () => {
    const plank = { name: 'Plank', sets: [{ isCompleted: false }] };
    const warm = { name: 'Squat', sets: [{ isWarmup: true, isCompleted: false, reps: '5' }, { isCompleted: false, reps: '5', weight: '60' }] };
    expect(lockScreenSlots([warm, plank, bench], 'Squat')).toEqual([
      { exercise: 'Squat', setIndex: 1, number: 1, total: 1, reps: 5, kg: 60 },
    ]);
  });
  it('is empty with no exercise to start from', () => {
    expect(lockScreenSlots([bench], undefined)).toEqual([]);
    expect(lockScreenSlots(undefined, 'Bench Press')).toEqual([]);
  });
});

describe('applyLockScreenAction', () => {
  it('writes the numbers in like typing them and carries kg down', () => {
    const out = applyLockScreenAction([bench], { type: 'edit', exercise: 'Bench Press', setIndex: 1, reps: 12, kg: 42.5 });
    expect(out[0].sets[1]).toMatchObject({ reps: '12', weight: '42.5', isCompleted: false, weightFromPrev: false, repsFromPrev: false });
    expect(out[0].sets[2]).toMatchObject({ weight: '42.5', weightAutofilled: true });
  });
  it('ticks the set at the moment Done was pressed', () => {
    const out = applyLockScreenAction([legRaise], { type: 'done', exercise: 'Alternate Leg Raise', setIndex: 0, reps: 22, at: 1234 });
    expect(out[0].sets[0]).toMatchObject({ reps: '22', weight: '0', isCompleted: true, completedAt: 1234 });
  });
  it('leaves a set already ticked in the app, and unknown sets, alone', () => {
    const list = [bench];
    expect(applyLockScreenAction(list, { type: 'done', exercise: 'Bench Press', setIndex: 0, reps: 1 })).toBe(list);
    expect(applyLockScreenAction(list, { type: 'done', exercise: 'Squat', setIndex: 0, reps: 1 })).toBe(list);
  });
});

describe('useRestLiveActivity buttons', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(() => { cleanup(); });

  it('sends the slots to the card and names the next set', async () => {
    const done = { ...bench, sets: bench.sets.map((s) => ({ ...s, isCompleted: true })) };
    renderHook(() => useRestLiveActivity({
      active: true, restEndAt: null, exercise: done, exercises: [done, legRaise], title: 'Workout', clockStartedAt: 1,
    }));
    await waitFor(() => expect(plugin.sync).toHaveBeenCalled());
    const payload = plugin.sync.mock.calls.at(-1)[0];
    expect(payload.exercise).toBe('Alternate Leg Raise');
    expect(payload.slots).toEqual([{ exercise: 'Alternate Leg Raise', setIndex: 0, number: 1, total: 1, reps: 20, kg: null }]);
  });

  it('applies queued presses once each, in order, then acks them', async () => {
    const now = Date.now();
    plugin.getActions.mockResolvedValueOnce({ actions: [
      { id: 6, type: 'done', exercise: 'Bench Press', setIndex: 1, reps: 10, kg: 40, at: now },
      { id: 5, type: 'edit', exercise: 'Bench Press', setIndex: 1, reps: 10, kg: 40, at: now },
      { id: 4, type: 'edit', exercise: 'Bench Press', setIndex: 1, reps: 9, kg: 40, at: now - 9 * 3600 * 1000 },
    ] });
    const onAction = vi.fn();
    renderHook(() => useRestLiveActivity({
      active: true, restEndAt: null, exercise: bench, exercises: [bench], title: 'Workout', clockStartedAt: 1, onLockScreenAction: onAction,
    }));
    await waitFor(() => expect(plugin.ackActions).toHaveBeenCalledWith({ upTo: 6 }));
    expect(onAction.mock.calls.map((c) => c[0].id)).toEqual([5, 6]);

    // The listener firing again with the same queue applies nothing twice.
    plugin.getActions.mockResolvedValueOnce({ actions: [{ id: 6, type: 'done', exercise: 'Bench Press', setIndex: 1, reps: 10, at: now }] });
    plugin.addListener.mock.calls[0][1]();
    await new Promise((r) => setTimeout(r, 0));
    expect(onAction).toHaveBeenCalledTimes(2);
  });
});
