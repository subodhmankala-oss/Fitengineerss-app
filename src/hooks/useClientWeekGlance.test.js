import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor, cleanup } from '@testing-library/react';
import { getLocalDateString } from '../utils/dateUtils';

const fetchRows = vi.fn();
vi.mock('../services/databaseService', () => ({
  default: { getRecentWorkoutRowsForClients: (...args) => fetchRows(...args) },
}));

const { useClientWeekGlance } = await import('./useClientWeekGlance');

const old = '2026-01-01T00:00:00Z'; // not a new signup
const clients = [
  { id: 'a', joined_at: old },
  { id: 'b', joined_at: old },
];

beforeEach(() => { fetchRows.mockReset(); localStorage.clear(); });
afterEach(cleanup);

describe('useClientWeekGlance', () => {
  it('does not reuse the empty first result for the real client list', async () => {
    let resolve;
    fetchRows.mockReturnValue(new Promise(r => { resolve = r; }));
    const { result, rerender } = renderHook(({ list }) => useClientWeekGlance(list), { initialProps: { list: [] } });
    await waitFor(() => expect(result.current.glances).toEqual({}));

    // Clients arrive; their fetch is still running → loading, not "30+ days".
    rerender({ list: clients });
    expect(result.current.glances).toBeNull();

    resolve([{ user_id: 'a', log_date: getLocalDateString(), plan_name: 'Push' }]);
    await waitFor(() => expect(result.current.glances).not.toBeNull());
    expect(result.current.glances.a.needsYou).toBe(false);
    expect(result.current.glances.a.label).toBe('Trained today');
    expect(result.current.glances.b.needsYou).toBe(true);
  });

  it('a failed fetch marks nobody as "needs you"', async () => {
    fetchRows.mockResolvedValue(null);
    const { result } = renderHook(() => useClientWeekGlance(clients));
    await waitFor(() => expect(result.current.glances).toEqual({}));
  });

  const todayRow = () => [{ user_id: 'a', log_date: getLocalDateString(), plan_name: 'Push' }];
  const pending = () => new Promise(() => {});

  it('leaving the list and coming back shows the days at once', async () => {
    fetchRows.mockResolvedValueOnce(todayRow()).mockReturnValue(pending());
    const { result, rerender } = renderHook(({ list }) => useClientWeekGlance(list), { initialProps: { list: clients } });
    await waitFor(() => expect(result.current.glances?.a.label).toBe('Trained today'));
    rerender({ list: [] });
    rerender({ list: clients });
    expect(result.current.glances.a.label).toBe('Trained today');
    expect(fetchRows).toHaveBeenCalledTimes(2); // still refreshes quietly
  });

  it('a reload shows the saved days, even if the refresh fails', async () => {
    fetchRows.mockResolvedValueOnce(todayRow());
    const first = renderHook(() => useClientWeekGlance(clients));
    await waitFor(() => expect(first.result.current.glances?.a.label).toBe('Trained today'));
    first.unmount();

    fetchRows.mockResolvedValue(null);
    const { result } = renderHook(() => useClientWeekGlance(clients));
    expect(result.current.glances.a.label).toBe('Trained today');
    expect(result.current.recaps.a.sessions).toBe(1);
    await new Promise(r => setTimeout(r, 0));
    expect(result.current.glances.a.label).toBe('Trained today');
  });

  it('tries again by itself after a failed load', async () => {
    vi.useFakeTimers();
    try {
      fetchRows.mockResolvedValueOnce(null).mockResolvedValueOnce(todayRow());
      const { result } = renderHook(() => useClientWeekGlance(clients));
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(result.current.glances).toEqual({});
      await act(() => vi.advanceTimersByTimeAsync(2000));
      expect(result.current.glances.a.label).toBe('Trained today');
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores a save from another day or another client list", () => {
    fetchRows.mockReturnValue(pending());
    const save = { key: 'a,b', today: '2026-01-01', now: 0, dates: {}, recaps: {} };
    localStorage.setItem('coachWeekGlance', JSON.stringify(save));
    expect(renderHook(() => useClientWeekGlance(clients)).result.current.glances).toBeNull();
    localStorage.setItem('coachWeekGlance', JSON.stringify({ ...save, key: 'a', today: getLocalDateString() }));
    expect(renderHook(() => useClientWeekGlance(clients)).result.current.glances).toBeNull();
  });
});
