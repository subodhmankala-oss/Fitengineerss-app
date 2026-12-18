import { describe, it, expect } from 'vitest';
import { toDailyRows, syncDue, isHealthConnected, setHealthConnected } from './health.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

describe('toDailyRows', () => {
  it('makes one row per valid day', () => {
    const rows = toDailyRows('u1', [{ day: '2026-12-17', steps: 8123.4 }, { day: '2026-12-18', steps: 0 }], true);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ user_id: 'u1', day: '2026-12-17', steps: 8123, source: 'apple_health', watch: true });
  });
  it('drops bad days and negative or missing counts', () => {
    const rows = toDailyRows('u1', [{ day: 'x', steps: 5 }, { day: '2026-12-18', steps: -1 }, { day: '2026-12-19' }, null], null);
    expect(rows).toEqual([]);
  });
  it('is empty without a user or a list', () => {
    expect(toDailyRows('', [{ day: '2026-12-18', steps: 1 }])).toEqual([]);
    expect(toDailyRows('u1', null)).toEqual([]);
  });
  it('leaves watch unknown when the watch check did not answer', () => {
    expect(toDailyRows('u1', [{ day: '2026-12-18', steps: 5 }], null)[0].watch).toBeNull();
  });
});

describe('syncDue', () => {
  it('is due when never synced, after 10 minutes, or if the clock went back', () => {
    expect(syncDue(0, 1000)).toBe(true);
    expect(syncDue(1000, 1000 + 10 * 60 * 1000)).toBe(true);
    expect(syncDue(5000, 1000)).toBe(true);
  });
  it('waits inside the 10 minutes', () => {
    expect(syncDue(1000, 1000 + 9 * 60 * 1000)).toBe(false);
  });
});

describe('connected flag', () => {
  it('is kept per account, case-insensitive', () => {
    const s = memory();
    setHealthConnected('A@x.com', true, s);
    expect(isHealthConnected('a@x.com', s)).toBe(true);
    expect(isHealthConnected('b@x.com', s)).toBe(false);
    setHealthConnected('a@x.com', false, s);
    expect(isHealthConnected('A@x.com', s)).toBe(false);
  });
});
