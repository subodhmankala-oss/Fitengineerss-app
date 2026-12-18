// Sign in with Apple in the iPhone app (App Review asks for it beside Google).
// iOS shows its own sheet (ios/App/App/AppleSignInPlugin.swift) and returns a
// signed token, which Supabase turns into a session. Supabase → Authentication
// → Providers → Apple must list com.fitengineers.app as a client ID.
//
// Someone who shares their real email lands in the account that already has
// that email; "Hide My Email" gives a new address, so a new account.
import { registerPlugin } from '@capacitor/core';
import { signedInPath, reloadAt } from './signIn.js';

const AppleSignIn = registerPlugin('AppleSignIn');

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

// Apple gets the hash and Supabase the original, so a stolen token can't be replayed.
export async function makeNonce() {
  const raw = hex(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return { raw, hashed: hex(new Uint8Array(digest)) };
}

const headers = (token) => ({
  'Content-Type': 'application/json',
  apikey: supabaseKey,
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
});

// On success the app reloads signed in. Resolves quietly if the person closes
// Apple's sheet; rejects when sign-in fails.
// Apple's "Hide My Email" makes a new address, so someone who already uses
// Fitengineers lands in an empty new account. The account is brand new and its
// address hidden when this is true.
export function madeNewHiddenAccount(user, now = Date.now()) {
  return /@privaterelay\.appleid\.com$/i.test(user?.email || '') && now - Date.parse(user?.created_at) < 2 * 60 * 1000;
}

const askNewAccount = () => window.confirm(
  'This created a new Fitengineers account with a hidden email.\n\n'
  + 'OK: continue with this new account.\n'
  + 'Cancel: I already use Fitengineers. You can then pick "Share My Email" instead.'
);
const tellRetry = () => window.alert('Done. Tap Continue with Apple again and choose "Share My Email".');

export async function startAppleSignIn({ intent, confirmNew = askNewAccount, notify = tellRetry } = {}, go = reloadAt) {
  const nonce = await makeNonce();
  let apple;
  try {
    apple = await AppleSignIn.signIn({ nonce: nonce.hashed });
  } catch (err) {
    if (err?.code === 'CANCELLED') return false;
    throw new Error("Apple sign-in didn't finish. Please try again.");
  }

  const resp = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=id_token`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ provider: 'apple', id_token: apple.identityToken, nonce: nonce.raw }),
  });
  const session = await resp.json().catch(() => ({}));
  if (!resp.ok || !session.access_token) throw new Error("Apple sign-in didn't finish. Please try again.");

  // Keep the name from the first sign-in, without replacing one we already have.
  const known = session.user?.user_metadata?.full_name || session.user?.user_metadata?.name;
  if (apple.name && !known) {
    await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'PUT',
      headers: headers(session.access_token),
      body: JSON.stringify({ data: { full_name: apple.name } }),
    }).catch(() => {});
  }

  // So deleting the account can cancel Apple sign-in (api/_appleRevoke.js).
  // A failure here must not stop someone signing in.
  if (apple.authorizationCode) {
    await fetch('/api/save-user-data?action=apple-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ code: apple.authorizationCode }),
      signal: AbortSignal.timeout(6000),
    }).catch(() => {});
  }

  if (madeNewHiddenAccount(session.user) && !confirmNew()) {
    const undone = await fetch('/api/save-user-data?action=apple-cancel', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}` },
      signal: AbortSignal.timeout(8000),
    }).then((r) => r.ok).catch(() => false);
    if (undone) { notify(); return false; }
    throw new Error("We couldn't undo that. Please try again, or use Google or email.");
  }

  go(signedInPath(session, intent));
  return true;
}
