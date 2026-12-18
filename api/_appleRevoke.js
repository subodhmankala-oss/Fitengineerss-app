// Apple asks that deleting an account also cancels its Sign in with Apple.
// Cancelling needs a token that only comes from the one-time code of a sign-in,
// so the iPhone app sends that code here (api/save-user-data.js?action=
// apple-token), we keep the refresh token, and api/_deleteAccount.js revokes it.
//
// Table apple_tokens (supabase_apple_tokens.sql): service role only.
//
// Vercel env (Production): APPLE_SIGNIN_KEY and APPLE_SIGNIN_KEY_ID, a key with
// Sign in with Apple switched on. Without them the push key (APNS_KEY,
// APNS_KEY_ID) is used, so one key with both services also works. APNS_TEAM_ID.
import { createSign } from 'node:crypto';

const APPLE = 'https://appleid.apple.com';
export const APPLE_CLIENT_ID = 'com.fitengineers.app';

const supabaseUrl = () => process.env.VITE_SUPABASE_URL;
const anonKey = () => process.env.VITE_SUPABASE_ANON_KEY;
const svc = () => ({
  apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
  'Content-Type': 'application/json',
});

const b64url = (value) => Buffer.from(value).toString('base64url');

// The "client secret" Apple wants: a short-lived JWT signed with our key.
export function clientSecret(now = Math.floor(Date.now() / 1000)) {
  const env = process.env;
  const own = (env.APPLE_SIGNIN_KEY || '').trim();
  const raw = own || (env.APNS_KEY || '').trim();
  const keyId = ((own ? env.APPLE_SIGNIN_KEY_ID : env.APNS_KEY_ID) || '').trim();
  const teamId = (env.APNS_TEAM_ID || '').trim();
  if (!raw || !keyId || !teamId) throw new Error('Apple sign-in key is not set.');
  const pem = raw.includes('BEGIN PRIVATE KEY') ? raw.replace(/\\n/g, '\n') : Buffer.from(raw, 'base64').toString('utf8');
  const unsigned = `${b64url(JSON.stringify({ alg: 'ES256', kid: keyId }))}.${b64url(JSON.stringify({
    iss: teamId, iat: now, exp: now + 300, aud: APPLE, sub: APPLE_CLIENT_ID,
  }))}`;
  const signature = createSign('SHA256').update(unsigned).sign({ key: pem, dsaEncoding: 'ieee-p1363' }, 'base64url');
  return `${unsigned}.${signature}`;
}

const appleForm = (path, fields) => fetch(`${APPLE}${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ client_id: APPLE_CLIENT_ID, client_secret: clientSecret(), ...fields }).toString(),
  signal: AbortSignal.timeout(8000),
});

// The Apple user id inside a token Apple has just handed us directly.
const subOf = (idToken) => {
  try { return JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString()).sub || null; } catch { return null; }
};

export async function handleAppleToken(req, res) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token || token === anonKey()) return res.status(401).json({ error: 'Not signed in.' });
  const code = String(req.body?.code || '');
  if (!code) return res.status(400).json({ error: 'code is required.' });

  try {
    const who = await fetch(`${supabaseUrl()}/auth/v1/user`, { headers: { apikey: anonKey(), Authorization: `Bearer ${token}` } });
    const user = who.ok ? await who.json() : null;
    if (!user?.id) return res.status(401).json({ error: 'Not signed in.' });

    const resp = await appleForm('/auth/token', { grant_type: 'authorization_code', code });
    const apple = await resp.json().catch(() => ({}));
    if (!resp.ok || !apple.refresh_token) {
      console.error('[apple-token] exchange failed', resp.status, apple.error || '');
      return res.status(502).json({ error: 'Apple did not accept the code.' });
    }

    // Only keep a token for the Apple ID this account actually signs in with.
    const sub = subOf(apple.id_token || '');
    const mine = (user.identities || []).some((i) => i.provider === 'apple' && i.identity_data?.sub === sub);
    if (!sub || !mine) return res.status(403).json({ error: 'That Apple ID is not on this account.' });

    const saved = await fetch(`${supabaseUrl()}/rest/v1/apple_tokens?on_conflict=auth_id`, {
      method: 'POST',
      headers: { ...svc(), Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ auth_id: user.id, refresh_token: apple.refresh_token, updated_at: new Date().toISOString() }),
    });
    if (!saved.ok) {
      console.error('[apple-token] save failed', saved.status);
      return res.status(500).json({ error: 'Could not save.' });
    }
    return res.status(200).json({ saved: true });
  } catch (e) {
    console.error('[apple-token] error', e.message);
    return res.status(500).json({ error: 'Could not save.' });
  }
}

// "I already have an account": the Apple sign-in a moment ago made a brand-new
// account with a hidden email. Remove it, and revoke the Apple token, which also
// makes Apple ask Share / Hide My Email again next time. Only ever for an
// account that is minutes old, hidden-email, Apple-only and has no profile.
export const FRESH_MS = 15 * 60 * 1000;

export function isFreshHiddenAppleAccount(user, hasProfile, now = Date.now()) {
  return !!user && !hasProfile
    && /@privaterelay\.appleid\.com$/i.test(user.email || '')
    && (user.identities || []).length > 0
    && (user.identities || []).every((i) => i.provider === 'apple')
    && now - Date.parse(user.created_at) < FRESH_MS;
}

export async function handleAppleCancel(req, res) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token || token === anonKey()) return res.status(401).json({ error: 'Not signed in.' });
  try {
    const who = await fetch(`${supabaseUrl()}/auth/v1/user`, { headers: { apikey: anonKey(), Authorization: `Bearer ${token}` } });
    const user = who.ok ? await who.json() : null;
    if (!user?.id) return res.status(401).json({ error: 'Not signed in.' });
    const rows = await fetch(`${supabaseUrl()}/rest/v1/users?email=ilike.${encodeURIComponent(user.email || '')}&select=id&limit=1`, { headers: svc() })
      .then((r) => r.json()).catch(() => null);
    if (!Array.isArray(rows)) return res.status(500).json({ error: 'Could not check.' });
    if (!isFreshHiddenAppleAccount(user, rows.length > 0)) return res.status(403).json({ error: 'This account can’t be undone here.' });

    await revokeApple(user.id);
    const del = await fetch(`${supabaseUrl()}/auth/v1/admin/users/${user.id}`, { method: 'DELETE', headers: svc() });
    if (!del.ok && del.status !== 404) return res.status(500).json({ error: 'Could not remove it.' });
    return res.status(200).json({ removed: true });
  } catch (e) {
    console.error('[apple-cancel] error', e.message);
    return res.status(500).json({ error: 'Could not remove it.' });
  }
}

// Never throws: a problem at Apple must not stop someone deleting their account.
export async function revokeApple(authId) {
  try {
    const rows = await fetch(`${supabaseUrl()}/rest/v1/apple_tokens?auth_id=eq.${authId}&select=refresh_token`, { headers: svc() })
      .then((r) => r.json());
    const refresh = Array.isArray(rows) && rows[0]?.refresh_token;
    if (!refresh) return false;
    const resp = await appleForm('/auth/revoke', { token: refresh, token_type_hint: 'refresh_token' });
    if (!resp.ok) console.error('[apple-revoke] failed', resp.status, authId);
    return resp.ok;
  } catch (e) {
    console.error('[apple-revoke] error', authId, e.message);
    return false;
  }
}
