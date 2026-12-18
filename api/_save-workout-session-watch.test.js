// The client's phone puts the watch's calories + heart rate on a saved workout.
import { describe, it, expect, beforeEach } from 'vitest';
import { editSavedSession } from './save-workout-session.js';

let writes;
let reply;
const json = (data, status = 200) => ({ ok: status < 300, status, json: async () => data });
const fakeFetch = async (url, opts = {}) => {
  writes.push({ method: opts.method || 'GET', url: decodeURIComponent(url), body: opts.body ? JSON.parse(opts.body) : null });
  return reply;
};
const run = (watchStats) => editSavedSession({ svcHeaders: {}, userId: 'u1', edit: { logDate: '2026-12-18', watchStats }, fetchImpl: fakeFetch });
const good = { sessionId: 's1', kcal: 348.4, avgHr: 126, maxHr: 158 };

describe('editSavedSession watchStats', () => {
  beforeEach(() => { writes = []; reply = json([{ id: 1 }, { id: 2 }]); });

  it('writes calories and heart rate on that session only, and never over a measured one', async () => {
    const r = await run(good);
    expect(r.status).toBe(200);
    expect(r.body.updated).toBe(2);
    expect(writes).toHaveLength(1);
    expect(writes[0].method).toBe('PATCH');
    expect(writes[0].url).toContain('user_id=eq.u1&log_date=eq.2026-12-18&session_id=eq.s1&avg_heart_rate_bpm=is.null');
    expect(writes[0].body).toEqual({ calories_burned: 348, avg_heart_rate_bpm: 126, max_heart_rate_bpm: 158 });
  });
  it('finds a session without an id by its save time', async () => {
    await run({ ...good, sessionId: null, createdAt: '2026-12-18T10:55:00Z' });
    expect(writes[0].url).toContain('created_at=eq.2026-12-18T10:55:00Z');
  });
  it('refuses made-up numbers', async () => {
    expect((await run({ ...good, kcal: 90000 })).status).toBe(400);
    expect((await run({ ...good, avgHr: 5 })).status).toBe(400);
    expect((await run({ ...good, maxHr: 100 })).status).toBe(400);
    expect(writes).toHaveLength(0);
  });
  it('needs to know which workout', async () => {
    expect((await run({ ...good, sessionId: null })).status).toBe(400);
  });
  it('reports a failed write', async () => {
    reply = json(null, 500);
    expect((await run(good)).status).toBe(502);
  });
});
