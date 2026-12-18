import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, waitFor, cleanup } from '@testing-library/react';

const { getWorkoutHeart, resolveUserId } = vi.hoisted(() => ({ getWorkoutHeart: vi.fn(), resolveUserId: vi.fn(async () => 'me-1') }));
vi.mock('../services/databaseService', () => ({ default: { getWorkoutHeart, resolveUserId } }));
import { useWorkoutHeart } from './useWorkoutHeart';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const row = (over) => ({ log_date: '2026-12-18', started_at: '2026-12-18T10:00:00Z', hr: { avg: 120 }, ...over });

describe('useWorkoutHeart', () => {
  it('reads the signed-in person\'s own rows by default', async () => {
    getWorkoutHeart.mockResolvedValue([row()]);
    const { result } = renderHook(() => useWorkoutHeart('2026-12-18'));
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(getWorkoutHeart).toHaveBeenCalledWith('me-1', '2026-12-18');
  });

  it('a coach reads the open client\'s rows, keeping only that day with a summary', async () => {
    getWorkoutHeart.mockResolvedValue([row(), row({ hr: null }), row({ log_date: '2026-12-19' })]);
    const { result } = renderHook(() => useWorkoutHeart('2026-12-18', 'client-9'));
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(resolveUserId).not.toHaveBeenCalled();
    expect(getWorkoutHeart).toHaveBeenCalledWith('client-9', '2026-12-18');
  });

  it('shows nothing for another client while theirs load', async () => {
    getWorkoutHeart.mockResolvedValue([row()]);
    const { result, rerender } = renderHook(({ id }) => useWorkoutHeart('2026-12-18', id), { initialProps: { id: 'client-9' } });
    await waitFor(() => expect(result.current).toHaveLength(1));
    getWorkoutHeart.mockReturnValue(new Promise(() => {}));
    rerender({ id: 'client-10' });
    expect(result.current).toEqual([]);
  });

  it('does nothing without a date', () => {
    const { result } = renderHook(() => useWorkoutHeart(null, 'client-9'));
    expect(result.current).toEqual([]);
    expect(getWorkoutHeart).not.toHaveBeenCalled();
  });
});
