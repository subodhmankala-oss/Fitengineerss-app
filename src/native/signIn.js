// Links that open the installed app: the return from Google sign-in, and the
// password-reset / confirm-email links.
//
// Google refuses to sign people in inside an app's own web view, so the app
// opens Google in the phone's browser and Supabase sends the result back to
// com.fitengineers.app://auth. That address must be listed in Supabase →
// Authentication → URL Configuration → Redirect URLs.
//
// PKCE: another app could claim the same address, so what comes back is only
// a one-time code, worthless without the verifier kept on this phone. The
// main Supabase client stays on the implicit flow because the website and its
// email links rely on it; only this exchange uses PKCE.
import { isNativeApp, APP_ORIGIN } from './platform.js';

export const AUTH_RETURN = 'com.fitengineers.app://auth';
const PENDING_KEY = 'nativeGooglePending';
const PENDING_MS = 15 * 60 * 1000;

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const base64Url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function makePkce() {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(48)));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64Url(new Uint8Array(hash)) };
}

export function googleUrl(challenge, loginHint, base = supabaseUrl) {
  const q = new URLSearchParams({
    provider: 'google',
    redirect_to: AUTH_RETURN,
    code_challenge: challenge,
    code_challenge_method: 's256',
  });
  // The coach button passes its click event here, so check it's an email.
  if (typeof loginHint === 'string' && loginHint.includes('@')) q.set('login_hint', loginHint);
  else q.set('prompt', 'select_account');
  return `${base}/auth/v1/authorize?${q}`;
}

// What an incoming link is for, or null for anything we don't recognise.
export function parseAppUrl(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (url === AUTH_RETURN || /^com\.fitengineers\.app:\/\/auth[/?#]/.test(url)) {
    const p = new URLSearchParams(u.search || u.hash.slice(1));
    return { kind: 'google', code: p.get('code'), error: p.get('error_description') || p.get('error') };
  }
  if (u.origin === new URL(APP_ORIGIN).origin && u.pathname === '/auth/confirm') {
    return { kind: 'page', path: u.pathname + u.search };
  }
  return null;
}

// The same address Google sends the website back to, so App.jsx signs the
// person in exactly as it does there.
export function signedInPath(session, intent) {
  const hash = new URLSearchParams({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: String(session.expires_in || 3600),
    token_type: 'bearer',
  });
  if (session.expires_at) hash.set('expires_at', String(session.expires_at));
  return `/${intent ? `?authIntent=${encodeURIComponent(intent)}` : ''}#${hash}`;
}

function takePending() {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY));
    localStorage.removeItem(PENDING_KEY);
    return p && Date.now() - p.at < PENDING_MS ? p : null;
  } catch { return null; }
}

const closeBrowser = () => import('@capacitor/browser').then(({ Browser }) => Browser.close()).catch(() => {});

// Opens Google. On success the app reloads signed in, so this never resolves;
// it rejects if the person closes Google without finishing.
export async function startNativeGoogleSignIn({ loginHint, intent } = {}) {
  const { Browser } = await import('@capacitor/browser');
  const { verifier, challenge } = await makePkce();
  localStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, intent: intent || '', at: Date.now() }));
  await Browser.removeAllListeners();
  return new Promise((_, reject) => {
    Browser.addListener('browserFinished', () => {
      // Also fires on success, just before the link arrives; wait for it.
      setTimeout(() => {
        const left = localStorage.getItem(PENDING_KEY);
        if (left && JSON.parse(left).verifier === verifier) reject(new Error('Google sign-in was not finished. Please try again.'));
      }, 1500);
    });
    Browser.open({ url: googleUrl(challenge, loginHint) }).catch(reject);
  });
}

export async function finishGoogleSignIn(code, pending, go) {
  const resp = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=pkce`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: supabaseKey },
    body: JSON.stringify({ auth_code: code, code_verifier: pending.verifier }),
  });
  const session = await resp.json().catch(() => ({}));
  if (!resp.ok || !session.access_token) throw new Error('Google sign-in failed.');
  go(signedInPath(session, pending.intent));
}

// A change of hash alone doesn't reload a page, so reload explicitly.
export const reloadAt = (path) => {
  window.history.replaceState(null, '', path);
  window.location.reload();
};

export async function handleAppUrl(url, go = reloadAt) {
  const link = parseAppUrl(url);
  if (!link) return;
  if (link.kind === 'page') { go(link.path); return; }
  // No sign-in was started on this phone: ignore, so nobody can sign a
  // person in to an account that isn't theirs by sending them a link.
  const pending = takePending();
  if (!pending) return;
  closeBrowser();
  try {
    if (!link.code) throw new Error(link.error || 'Google sign-in failed.');
    await finishGoogleSignIn(link.code, pending, go);
  } catch (err) {
    console.error('Google sign-in failed:', err);
    window.dispatchEvent(new Event('nativeSignInFailed'));
    if (link.error !== 'access_denied') alert("Google sign-in didn't finish. Please check your internet and try again.");
  }
}

export async function installAppLinks() {
  if (!isNativeApp()) return;
  try {
    const { App } = await import('@capacitor/app');
    // Also delivers the link that started the app.
    App.addListener('appUrlOpen', ({ url }) => { handleAppUrl(url); });
  } catch { /* plugin missing in this build */ }
}
