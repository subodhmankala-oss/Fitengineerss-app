import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { clientSecret, handleAppleToken, revokeApple } from './_appleRevoke.js';

const pem = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const idToken = `x.${Buffer.from(JSON.stringify({ sub: 'apple-1' })).toString('base64url')}.y`;
const user = { id: 'auth-1', identities: [{ provider: 'apple', identity_data: { sub: 'apple-1' } }] };
const ok = (data) => ({ ok: true, status: 200, json: async () => data });

const res = () => {
  const r = { status: vi.fn(() => r), json: vi.fn(() => r) };
  return r;
};
const request = { headers: { authorization: 'Bearer session' }, body: { code: 'one-time' } };

describe('Apple token', () => {
  let calls, replies;
  beforeEach(() => {
    calls = [];
    replies = {
      '/auth/v1/user': ok(user),
      '/auth/token': ok({ refresh_token: 'refresh-1', id_token: idToken }),
      '/rest/v1/apple_tokens': ok([{ refresh_token: 'refresh-1' }]),
      '/auth/revoke': ok({}),
    };
    vi.stubEnv('APPLE_SIGNIN_KEY', '');
    vi.stubEnv('APNS_KEY', Buffer.from(pem).toString('base64'));
    vi.stubEnv('APNS_KEY_ID', 'KEY1');
    vi.stubEnv('APNS_TEAM_ID', 'TEAM1');
    vi.stubGlobal('fetch', vi.fn(async (url, opts = {}) => {
      calls.push({ url, opts });
      return replies[new URL(url, 'http://db').pathname];
    }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it('signs a client secret for the app, with the push key if there is no other', () => {
    const [head, body] = clientSecret(1000).split('.').map((p, i) => i < 2 && JSON.parse(Buffer.from(p, 'base64url')));
    expect(head).toEqual({ alg: 'ES256', kid: 'KEY1' });
    expect(body).toMatchObject({ iss: 'TEAM1', sub: 'com.fitengineers.app', aud: 'https://appleid.apple.com', exp: 1300 });
  });

  it('exchanges the code and keeps the refresh token', async () => {
    const r = res();
    await handleAppleToken(request, r);
    expect(r.status).toHaveBeenCalledWith(200);
    expect(JSON.parse(calls.at(-1).opts.body)).toMatchObject({ auth_id: 'auth-1', refresh_token: 'refresh-1' });
  });

  it('will not keep a token for someone else\'s Apple ID', async () => {
    replies['/auth/v1/user'] = ok({ id: 'auth-1', identities: [] });
    const r = res();
    await handleAppleToken(request, r);
    expect(r.status).toHaveBeenCalledWith(403);
    expect(calls.some((c) => c.url.includes('apple_tokens'))).toBe(false);
  });

  it('revokes the saved token', async () => {
    expect(await revokeApple('auth-1')).toBe(true);
    expect(calls.at(-1).url).toBe('https://appleid.apple.com/auth/revoke');
    expect(calls.at(-1).opts.body).toContain('token=refresh-1');
  });

  it('does nothing without a saved token, and never throws', async () => {
    replies['/rest/v1/apple_tokens'] = ok([]);
    expect(await revokeApple('auth-1')).toBe(false);
    expect(calls).toHaveLength(1);
    delete replies['/rest/v1/apple_tokens'];
    expect(await revokeApple('auth-1')).toBe(false);
  });
});

describe('undoing a fresh hidden-email account', () => {
  it('only matches an Apple-only, hidden-email, minutes-old account with no profile', async () => {
    const { isFreshHiddenAppleAccount: f } = await import('./_appleRevoke.js');
    const now = Date.parse('2026-12-18T10:00:00Z');
    const u = { email: 'x@privaterelay.appleid.com', created_at: '2026-12-18T09:55:00Z', identities: [{ provider: 'apple' }] };
    expect(f(u, false, now)).toBe(true);
    expect(f(u, true, now)).toBe(false);
    expect(f({ ...u, email: 'me@gmail.com' }, false, now)).toBe(false);
    expect(f({ ...u, created_at: '2026-12-17T09:55:00Z' }, false, now)).toBe(false);
    expect(f({ ...u, identities: [{ provider: 'apple' }, { provider: 'google' }] }, false, now)).toBe(false);
  });
});
