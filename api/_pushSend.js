// One place that delivers a push, whatever kind of device it is going to.
//
// A row in push_subscriptions is either a browser (web push, the original
// kind) or the installed app, whose `subscription` looks like
//   { endpoint: 'fcm:<token>', fcmToken: '<token>', platform: 'android' }
// and is sent through Firebase Cloud Messaging. The iPhone app's row has an
// apnsToken instead and goes straight to Apple (api/_apns.js). Both kinds throw on failure
// with err.statusCode 404/410 meaning "this device is gone, delete the row",
// which is what every caller already checks for.
//
// FIREBASE_SERVICE_ACCOUNT (Vercel env) holds the Firebase service-account
// JSON, raw or base64. Without it, app sends fail and web push carries on.
import { createSign } from 'node:crypto';
import webPush from 'web-push';
import { isIphoneSubscription, sendToIphone } from './_apns.js';

export const isAppSubscription = (sub) =>
  (typeof sub?.fcmToken === 'string' && sub.fcmToken.length > 0) || isIphoneSubscription(sub);

function readServiceAccount() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set.');
  let account;
  try {
    account = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
  } catch {
    // Never echo the value: it contains a private key.
    throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON.');
  }
  if (!account.project_id || !account.client_email || !account.private_key) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is missing fields.');
  }
  return account;
}

const b64url = (value) => Buffer.from(value).toString('base64url');

// Google access tokens last an hour; reuse one while this function is warm.
let cachedToken = null;

async function accessToken(account) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.email === account.client_email && cachedToken.expires > now + 60) return cachedToken.value;
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }))}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key.replace(/\\n/g, '\n'), 'base64url');
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }).toString(),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.access_token) throw new Error(`Firebase sign-in failed (${resp.status}).`);
  cachedToken = { email: account.client_email, value: data.access_token, expires: now + (data.expires_in || 3600) };
  return cachedToken.value;
}

async function sendToApp(sub, payload) {
  const account = readServiceAccount();
  const { title, body, url } = JSON.parse(payload);
  const resp = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken(account)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token: sub.fcmToken,
        notification: { title, body },
        // The screen to open on tap; read in src/native/push.js.
        data: { url: url || '/' },
        android: { priority: 'HIGH', notification: { channel_id: 'coach' } },
      },
    }),
  });
  if (resp.ok) return;
  if (resp.status === 401) cachedToken = null;
  const data = await resp.json().catch(() => ({}));
  const code = data.error?.details?.find((d) => d.errorCode)?.errorCode;
  const err = new Error(`Firebase send failed (${resp.status}${code ? ` ${code}` : ''}).`);
  // Only Firebase's own "app uninstalled" answer may delete the phone. A bare
  // 404 can also mean a wrong project, which must not wipe every phone.
  err.statusCode = code === 'UNREGISTERED' ? 410 : 502;
  throw err;
}

export function sendPush(subscription, payload) {
  if (isIphoneSubscription(subscription)) return sendToIphone(subscription, payload);
  return isAppSubscription(subscription)
    ? sendToApp(subscription, payload)
    : webPush.sendNotification(subscription, payload);
}
