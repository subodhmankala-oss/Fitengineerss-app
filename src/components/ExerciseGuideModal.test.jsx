// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ native: false, slow: false, load: null, dispose: null }));
vi.mock('../native/platform', () => ({ isNativeApp: () => h.native }));
vi.mock('../utils/networkQuality', () => ({ isSlowConnection: () => h.slow }));
vi.mock('../utils/exercise3dPlayer', () => ({
  ExercisePlayer: class { load(...a) { return h.load(...a); } dispose() { h.dispose(); } }
}));

import ExerciseGuideModal from './ExerciseGuideModal';
import { BodySexContext } from './MuscleAnalytics/bodySex';
import { normalizeExerciseForGuide } from '../utils/videoUtils';

HTMLCanvasElement.prototype.getContext = () => null;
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
    Object.assign(h, { native: false, slow: false, load: vi.fn().mockResolvedValue(true), dispose: vi.fn() });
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

  it('switches to the video and closes the player', async () => {
    open({ id: PLANK, name: 'Plank' });
    await waitFor(() => expect(h.load).toHaveBeenCalled());
    fireEvent.click(screen.getByText('Video'));
    expect(video()).not.toBeNull();
    expect(canvas()).toBeNull();
    expect(h.dispose).toHaveBeenCalledTimes(1);
  });

  it('falls back to the video when the 3D fails', async () => {
    h.load.mockRejectedValue(new Error('404'));
    open({ id: PLANK, name: 'Plank' });
    await waitFor(() => expect(video()).not.toBeNull());
    expect(screen.queryByText('3D demo')).toBeNull();
  });

  it('starts on the video on a slow connection, with 3D offered', () => {
    h.slow = true;
    open({ id: PLANK, name: 'Plank' });
    expect(canvas()).toBeNull();
    expect(screen.getByText('3D demo')).toBeTruthy();
  });

  it('shows only the video in the native apps and for other exercises', () => {
    h.native = true;
    open({ id: PLANK, name: 'Plank' });
    expect(video()).not.toBeNull();
    expect(screen.queryByText('3D demo')).toBeNull();
    cleanup();
    h.native = false;
    open({ id: 'other', name: 'Plank' });
    expect(video()).not.toBeNull();
    expect(screen.queryByText('3D demo')).toBeNull();
  });
});
