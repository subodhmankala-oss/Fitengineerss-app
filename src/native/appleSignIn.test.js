import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const signIn = vi.fn();
vi.mock('@capacitor/core', () => ({
  registerPlugin: () => ({ signIn: (args) => signIn(args) }),
  Capacitor: { getPlatform: () => 'ios', isNativePlatform: () => true },
}));

import { startAppleSignIn, makeNonce } from './appleSignIn.js';

const session = { access_token: 'acc', refresh_token: 'ref', expires_in: 3600, user: { user_metadata: {} } };

describe('Sign in with Apple', () => {
  let calls, reply;
  beforeEach(() => {
    calls = [];
    reply = { ok: true, json: async () => session };
    signIn.mockReset().mockResolvedValue({ identityToken: 'apple-token', name: 'Asha Rao' });
    vi.stubGlobal('fetch', vi.fn(async (url, opts) => { calls.push({ url, opts }); return reply; }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('hashes the nonce for Apple', async () => {
    const { raw, hashed } = await makeNonce();
    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
    expect(hashed).not.toBe(raw);
  });

  it('swaps the Apple token for a session, saves the name and reloads signed in', async () => {
    const go = vi.fn();
    expect(await startAppleSignIn({ intent: 'coach' }, go)).toBe(true);
    const body = JSON.parse(calls[0].opts.body);
    expect(calls[0].url).toContain('grant_type=id_token');
    expect(body).toMatchObject({ provider: 'apple', id_token: 'apple-token' });
    expect(signIn.mock.calls[0][0].nonce).not.toBe(body.nonce);
    expect(JSON.parse(calls[1].opts.body)).toEqual({ data: { full_name: 'Asha Rao' } });
    expect(go.mock.calls[0][0]).toMatch(/^\/\?authIntent=coach#access_token=acc&refresh_token=ref/);
  });

  it('sends Apple\'s one-time code to the server, and signs in even if that fails', async () => {
    signIn.mockResolvedValue({ identityToken: 'apple-token', name: '', authorizationCode: 'one-time' });
    vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
      calls.push({ url, opts });
      if (url.startsWith('/api/')) throw new Error('offline');
      return reply;
    }));
    const go = vi.fn();
    expect(await startAppleSignIn({}, go)).toBe(true);
    expect(calls[1].url).toBe('/api/save-user-data?action=apple-token');
    expect(JSON.parse(calls[1].opts.body)).toEqual({ code: 'one-time' });
    expect(go).toHaveBeenCalled();
  });

  it('keeps a name the account already has', async () => {
    reply = { ok: true, json: async () => ({ ...session, user: { user_metadata: { full_name: 'Old Name' } } }) };
    await startAppleSignIn({}, vi.fn());
    expect(calls).toHaveLength(1);
  });

  it('does nothing when the sheet is closed', async () => {
    signIn.mockRejectedValue({ code: 'CANCELLED' });
    const go = vi.fn();
    expect(await startAppleSignIn({}, go)).toBe(false);
    expect(go).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('says so when Supabase refuses the token', async () => {
    reply = { ok: false, json: async () => ({ error: 'bad' }) };
    await expect(startAppleSignIn({}, vi.fn())).rejects.toThrow('Apple sign-in');
  });
});
