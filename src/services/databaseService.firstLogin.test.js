// @vitest-environment jsdom
//
// A brand-new account's users row must carry last_login. The session
// handler's touch_last_login fires before the row exists on a first sign-up,
// so without this the admin dashboard showed one-day users as
// "Never logged in" (2026-12-14).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({ auth: {}, from: vi.fn(), rpc: vi.fn() })),
}));

const USER = '11111111-2222-3333-4444-555555555555';
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

describe('saveUserProfile — first sign-up stamps last_login', () => {
  let databaseService;
  let userWrites;

  const setup = async (existing) => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://placeholder.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'placeholder-anon-key');
    localStorage.clear();
    userWrites = [];
    global.fetch = vi.fn(async (url, opts = {}) => {
      const u = String(url);
      const method = opts.method || 'GET';
      if (u.includes('/rest/v1/users') && method === 'GET') return json(existing ? [{ id: USER, email: 'new@example.com' }] : []);
      if (u.includes('/rest/v1/users') && method === 'POST') {
        userWrites.push(JSON.parse(opts.body));
        return json([{ id: USER, email: 'new@example.com' }], 201);
      }
      return json([]);
    });
    databaseService = (await import('./databaseService')).default;
  };

  beforeEach(() => {});
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const save = () => databaseService.saveUserProfile({
    userName: 'Asha', email: 'new@example.com', role: 'client', userWeight: '60',
  });

  it('creates the users row with a last_login time', async () => {
    await setup(false);
    const before = Date.now();
    await save();
    expect(userWrites).toHaveLength(1);
    const row = Array.isArray(userWrites[0]) ? userWrites[0][0] : userWrites[0];
    expect(row.email).toBe('new@example.com');
    expect(new Date(row.last_login).getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it('does not write the users row when it already exists', async () => {
    await setup(true);
    await save();
    expect(userWrites).toHaveLength(0);
  });
});
