import { describe, it, expect } from 'vitest';
import { LIVE_PERIODS, inLivePeriod, lastWeekRange, liveBoard } from './gymView';

// Monday 14 Dec 2026 week; last week = Mon 7 – Sun 13 Dec.
const live = {
  today: '2026-12-15', weekStart: '2026-12-14', lastWeekStart: '2026-12-07',
  members: [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Bala' }, { id: 'c', name: 'Chitra' }],
  sessions: [
    { memberId: 'a', date: '2026-12-15', kcal: 300, at: '2026-12-15T05:00:00Z' },
    { memberId: 'a', date: '2026-12-08', kcal: 200, at: '2026-12-08T05:00:00Z' },
    { memberId: 'b', date: '2026-12-13', kcal: 250, at: '2026-12-13T05:00:00Z' },
    { memberId: 'b', date: '2026-12-07', kcal: 150, at: '2026-12-07T05:00:00Z' },
    { memberId: 'c', date: '2026-12-14', kcal: 100, at: '2026-12-14T05:00:00Z' }
  ],
  inProgress: [{ memberId: 'c', kcal: 80, sets: 3, lastTickAt: '2026-12-15T06:00:00Z' }]
};

describe('Live board last week', () => {
  it('offers Today, This week and Last week', () => {
    expect(LIVE_PERIODS.map((p) => p.label)).toEqual(['Today', 'This week', 'Last week']);
  });

  it('splits days into today, this week (Monday on) and last week (Mon–Sun before)', () => {
    expect(inLivePeriod(live, '2026-12-13', 'week')).toBe(false);
    expect(inLivePeriod(live, '2026-12-14', 'week')).toBe(true);
    expect(inLivePeriod(live, '2026-12-13', 'lastweek')).toBe(true);
    expect(inLivePeriod(live, '2026-12-07', 'lastweek')).toBe(true);
    expect(inLivePeriod(live, '2026-12-14', 'lastweek')).toBe(false);
  });

  it('ranks last week from saved workouts only, without anyone mid-workout now', () => {
    expect(liveBoard(live, 'lastweek').map((r) => [r.id, r.kcal, r.sessions, r.working])).toEqual([
      ['b', 400, 2, false], ['a', 200, 1, false], ['c', 0, 0, false]
    ]);
  });

  it('keeps this week to this week, now that the server also sends last week', () => {
    expect(liveBoard(live, 'week').map((r) => [r.id, r.kcal])).toEqual([['a', 300], ['c', 180], ['b', 0]]);
    expect(liveBoard(live, 'today').map((r) => [r.id, r.kcal])).toEqual([['a', 300], ['c', 80], ['b', 0]]);
  });

  it('shows nothing for last week from an older server that did not send it', () => {
    const old = { ...live, lastWeekStart: undefined, sessions: live.sessions.filter((s) => s.date >= '2026-12-14') };
    expect(liveBoard(old, 'lastweek').every((r) => r.kcal === 0)).toBe(true);
    expect(lastWeekRange(old)).toBe('');
  });

  it('writes the date range', () => {
    expect(lastWeekRange(live)).toBe('7–13 Dec');
    expect(lastWeekRange({ lastWeekStart: '2026-11-30' })).toBe('30 Nov – 6 Dec');
  });
});
