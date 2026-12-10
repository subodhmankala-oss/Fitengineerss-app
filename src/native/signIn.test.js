import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { makePkce, googleUrl, parseAppUrl, signedInPath, handleAppUrl, AUTH_RETURN } from './signIn.js';
import { APP_ORIGIN } from './platform.js';

const pend = (over) => localStorage.setItem('nativeGooglePending', JSON.stringify({ verifier: 'v1', intent: '', at: Date.now(), ...over }));
const SESSION = { access_token: 'AT', refresh_token: 'RT', expires_in: 3600 };

describe('native sign-in', () => {
  let fetchMock;
  beforeEach(() => {
    localStorage.clear();
    fetchMock = vi.fn(async () => ({ ok: true, json: async () => SESSION }));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('alert', vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('makes a matching verifier and challenge', async () => {
    const { verifier, challenge } = await makePkce();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
  });

  it('asks Google to return to the app', () => {
    const q = new URL(googleUrl('ch', undefined, 'https://x.supabase.co')).searchParams;
    expect(q.get('redirect_to')).toBe(AUTH_RETURN);
    expect(q.get('code_challenge_method')).toBe('s256');
    expect(q.get('prompt')).toBe('select_account');
    expect(new URL(googleUrl('ch', 'a@b.c', 'https://x.co')).searchParams.get('login_hint')).toBe('a@b.c');
    expect(googleUrl('ch', { type: 'click' }, 'https://x.co')).not.toContain('login_hint');
  });

  it('only recognises our own links', () => {
    expect(parseAppUrl(`${AUTH_RETURN}?code=abc`)).toMatchObject({ kind: 'google', code: 'abc' });
    expect(parseAppUrl(`${APP_ORIGIN}/auth/confirm?token_hash=t&type=recovery`)).toEqual({ kind: 'page', path: '/auth/confirm?token_hash=t&type=recovery' });
    for (const bad of ['https://evil.example/auth/confirm?x=1', `${APP_ORIGIN}/anything`, 'com.fitengineers.app://authx?code=1', 'javascript:1', 'nope']) expect(parseAppUrl(bad)).toBeNull();
  });

  it('signs in with the code and keeps coach intent', async () => {
    pend({ intent: 'coach' });
    const go = vi.fn();
    await handleAppUrl(`${AUTH_RETURN}?code=abc`, go);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ auth_code: 'abc', code_verifier: 'v1' });
    expect(go).toHaveBeenCalledWith(signedInPath(SESSION, 'coach'));
    expect(go.mock.calls[0][0]).toMatch(/^\/\?authIntent=coach#access_token=AT&refresh_token=RT/);
    await handleAppUrl(`${AUTH_RETURN}?code=abc`, go);
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('ignores a sign-in this phone did not start, or an old one', async () => {
    const go = vi.fn();
    await handleAppUrl(`${AUTH_RETURN}?code=abc`, go);
    pend({ at: Date.now() - 60 * 60 * 1000 });
    await handleAppUrl(`${AUTH_RETURN}?code=abc`, go);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
  });

  it('says so when Google sign-in fails', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) });
    pend();
    const go = vi.fn();
    await handleAppUrl(`${AUTH_RETURN}?code=abc`, go);
    expect(go).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalled();
  });
});
