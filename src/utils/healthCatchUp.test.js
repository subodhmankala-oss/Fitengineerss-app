import { describe, it, expect } from 'vitest';
import { sessionsNeedingWatch } from './healthCatchUp.js';

const now = Date.parse('2026-12-18T12:00:00Z');
const row = (over) => ({ log_date: '2026-12-18', session_id: 's1', created_at: '2026-12-18T10:55:00Z', started_at: '2026-12-18T10:00:00Z', ended_at: '2026-12-18T10:52:00Z', calories_burned: 300, avg_heart_rate_bpm: null, ...over });

describe('sessionsNeedingWatch', () => {
  it('picks a finished workout with a window and no heart rate, once for all its set rows', () => {
    const out = sessionsNeedingWatch([row(), row(), row()], now);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ sessionId: 's1', kcal: 300, startedAt: '2026-12-18T10:00:00Z' });
  });
  it('skips workouts the watch already measured', () => {
    expect(sessionsNeedingWatch([row({ avg_heart_rate_bpm: 128 })], now)).toEqual([]);
  });
  it('skips workouts saved before windows were recorded', () => {
    expect(sessionsNeedingWatch([row({ started_at: null, ended_at: null })], now)).toEqual([]);
  });
  it('waits 5 minutes after the workout ended', () => {
    expect(sessionsNeedingWatch([row({ ended_at: '2026-12-18T11:57:00Z', started_at: '2026-12-18T11:00:00Z' })], now)).toEqual([]);
  });
  it('stops after 3 days', () => {
    expect(sessionsNeedingWatch([row({ started_at: '2026-12-14T10:00:00Z', ended_at: '2026-12-14T10:52:00Z' })], now)).toEqual([]);
  });
  it('treats a measured set row as measuring the whole session', () => {
    expect(sessionsNeedingWatch([row(), row({ avg_heart_rate_bpm: 120 })], now)).toEqual([]);
  });
  it('groups rows without a session id by save time', () => {
    const out = sessionsNeedingWatch([row({ session_id: null }), row({ session_id: null })], now);
    expect(out).toHaveLength(1);
  });
});

import { heartRowsNeedingHr } from './healthCatchUp.js';

describe('heartRowsNeedingHr', () => {
  const h = (over) => ({ started_at: '2026-12-18T10:00:00Z', ended_at: '2026-12-18T10:52:00Z', set_times: [{ name: 'Bench', times: [1] }], hr: null, ...over });
  it('picks a finished workout with set times and no heart summary', () => {
    expect(heartRowsNeedingHr([h()], now)).toHaveLength(1);
  });
  it('skips ones with a summary, without set times, too recent or too old', () => {
    expect(heartRowsNeedingHr([h({ hr: { avg: 120 } })], now)).toEqual([]);
    expect(heartRowsNeedingHr([h({ set_times: [] })], now)).toEqual([]);
    expect(heartRowsNeedingHr([h({ ended_at: '2026-12-18T11:58:00Z' })], now)).toEqual([]);
    expect(heartRowsNeedingHr([h({ started_at: '2026-12-14T10:00:00Z', ended_at: '2026-12-14T10:52:00Z' })], now)).toEqual([]);
  });
});
