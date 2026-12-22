import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../services/databaseService', () => ({ resolveRealAccessToken: vi.fn(async () => 'tok') }));

import { notifyEvent } from './pushNotify';
import { resolveRealAccessToken } from '../services/databaseService';

const flush = async (ms = 0) => { await vi.advanceTimersByTimeAsync(ms); };

describe('notifyEvent retries', () => {
  beforeEach(() => { vi.useFakeTimers(); resolveRealAccessToken.mockResolvedValue('tok'); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('tries again after a failed connection, then stops once it gets through', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ status: 200 });
    vi.stubGlobal('fetch', fetchMock);
    notifyEvent('workout_started', { clientUserId: 'u1', workoutName: 'Push Day' }, { retryDelays: [100, 100, 100] });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await flush(100);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await flush(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ event: 'workout_started', clientUserId: 'u1', workoutName: 'Push Day' });
  });

  it('retries a server error but not a refusal', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ status: 502 }).mockResolvedValueOnce({ status: 403 });
    vi.stubGlobal('fetch', fetchMock);
    notifyEvent('workout_started', { clientUserId: 'u1' }, { retryDelays: [100, 100, 100] });
    await flush(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries a 401 sent without a token (token refresh had no network)', async () => {
    resolveRealAccessToken.mockResolvedValueOnce(null).mockResolvedValue('tok');
    const fetchMock = vi.fn().mockResolvedValueOnce({ status: 401 }).mockResolvedValueOnce({ status: 200 });
    vi.stubGlobal('fetch', fetchMock);
    notifyEvent('workout_started', { clientUserId: 'u1' }, { retryDelays: [100] });
    await flush(500);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer tok');
  });

  it('gives up after the last delay', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);
    notifyEvent('workout_started', { clientUserId: 'u1' }, { retryDelays: [100, 100] });
    await flush(5000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
