// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ native: false, inApps: false, data: null, slow: false, load: null, close: null }));
vi.mock('../native/platform', () => ({ isNativeApp: () => h.native, publicOrigin: () => (h.native ? 'https://site.example' : 'http://localhost') }));
vi.mock('../data/exercise3d', async (original) => ({ ...(await original()), get EXERCISE_3D_IN_APPS() { return h.inApps; } }));
vi.mock('../utils/networkQuality', () => ({ isSlowConnection: () => h.slow }));
vi.mock('../utils/exercise3dPlayer', () => ({
  openPlayer: (holder, options) => {
    h.data = options.data;
    const el = holder.appendChild(document.createElement('canvas'));
    return { load: (...a) => h.load(...a), close: () => { el.remove(); h.close(); } };
  }
}));

import ExerciseGuideModal from './ExerciseGuideModal';
import { BodySexContext } from './MuscleAnalytics/bodySex';
import { normalizeExerciseForGuide } from '../utils/videoUtils';

const PLANK = '3ccd5a11-c7b0-47e6-9ab1-a07cf14c7cfe';
const open = (record, sex = null) => render(
  <BodySexContext.Provider value={sex}>
    <ExerciseGuideModal exercise={normalizeExerciseForGuide({ video_url: 'https://x.co/a.mp4', ...record })} onClose={() => {}} />
  </BodySexContext.Provider>
);
const video = () => document.querySelector('video');
const canvas = () => document.querySelector('canvas');

describe('Form Guide 3D demo', () => {
  beforeEach(() => {
    Object.assign(h, { native: false, inApps: false, slow: false, load: vi.fn().mockResolvedValue(true), close: vi.fn() });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('opens a listed exercise in 3D, found by id even when renamed', async () => {
    open({ id: PLANK, name: 'Renamed' }, 'female');
    await waitFor(() => expect(h.load).toHaveBeenCalledWith('front-plank-on-elbows', 'female', expect.any(Array)));
    expect(canvas()).not.toBeNull();
    expect(video()).toBeNull();
  });

  it('uses the male body when the sex is not known', async () => {
    open({ id: PLANK, name: 'Plank' });
    await waitFor(() => expect(h.load.mock.calls[0]?.[1]).toBe('male'));
  });

  it('offers no video next to the 3D, and closes the player with the sheet', async () => {
    const { unmount } = open({ id: PLANK, name: 'Plank' });
    await waitFor(() => expect(h.load).toHaveBeenCalled());
    expect(screen.queryByText('Video')).toBeNull();
    unmount();
    expect(h.close).toHaveBeenCalledTimes(1);
  });

  it('falls back to the video when the 3D fails', async () => {
    h.load.mockRejectedValue(new Error('404'));
    open({ id: PLANK, name: 'Plank' });
    await waitFor(() => expect(video()).not.toBeNull());
    expect(canvas()).toBeNull();
  });

  it('shows the 3D on a slow connection too', async () => {
    h.slow = true;
    open({ id: PLANK, name: 'Plank' });
    await waitFor(() => expect(canvas()).not.toBeNull());
  });

  it('loads the 3D from the website in the apps once it is switched on there', async () => {
    Object.assign(h, { native: true, inApps: true });
    open({ id: PLANK, name: 'Plank' });
    await waitFor(() => expect(h.data).toBe('https://site.example/exercise-3d/v1'));
  });

  it('keeps the video on phones with very little memory', () => {
    Object.defineProperty(navigator, 'deviceMemory', { value: 2, configurable: true });
    try {
      open({ id: PLANK, name: 'Plank' });
      expect(canvas()).toBeNull();
    } finally { delete navigator.deviceMemory; }
  });

  it('shows only the video in the native apps and for other exercises', () => {
    h.native = true;
    open({ id: PLANK, name: 'Plank' });
    expect(video()).not.toBeNull();
    expect(canvas()).toBeNull();
    cleanup();
    h.native = false;
    open({ id: 'other', name: 'Plank' });
    expect(video()).not.toBeNull();
    expect(canvas()).toBeNull();
  });
});
