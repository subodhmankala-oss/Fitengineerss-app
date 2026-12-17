// Sends a push straight to Apple for the iPhone app (no Firebase).
//
// The iPhone's push_subscriptions row looks like
//   { endpoint: 'apns:<token>', apnsToken: '<hex token>', platform: 'ios' }
// and is sent here by api/_pushSend.js.
//
// Vercel env (Production):
//   APNS_KEY     the .p8 file's contents, raw or base64 (a private key: never log it)
//   APNS_KEY_ID  the key's 10-character id
//   APNS_TEAM_ID the Apple team id
// The key is Production-only, which is what TestFlight and App Store builds use.
import { createSign } from 'node:crypto';
import http2 from 'node:http2';

const APNS_HOST = 'https://api.push.apple.com';
export const APNS_TOPIC = 'com.fitengineers.app';

export const isIphoneSubscription = (sub) =>
  typeof sub?.apnsToken === 'string' && /^[0-9a-f]{32,200}$/i.test(sub.apnsToken);

function readKey() {
  const raw = (process.env.APNS_KEY || '').trim();
  const keyId = (process.env.APNS_KEY_ID || '').trim();
  const teamId = (process.env.APNS_TEAM_ID || '').trim();
  if (!raw || !keyId || !teamId) throw new Error('APNS_KEY, APNS_KEY_ID or APNS_TEAM_ID is not set.');
  const pem = raw.includes('BEGIN PRIVATE KEY') ? raw.replace(/\\n/g, '\n') : Buffer.from(raw, 'base64').toString('utf8');
  if (!pem.includes('BEGIN PRIVATE KEY')) throw new Error('APNS_KEY is not a .p8 key.');
  return { pem, keyId, teamId };
}

const b64url = (value) => Buffer.from(value).toString('base64url');

// Apple wants a fresh token at most hourly and refuses one renewed more often
// than every 20 minutes; reuse one for 40 minutes while the function is warm.
let cachedJwt = null;

export function appleToken({ pem, keyId, teamId }, now = Math.floor(Date.now() / 1000)) {
  if (cachedJwt && cachedJwt.keyId === keyId && cachedJwt.issued > now - 40 * 60) return cachedJwt.value;
  const unsigned = `${b64url(JSON.stringify({ alg: 'ES256', kid: keyId }))}.${b64url(JSON.stringify({ iss: teamId, iat: now }))}`;
  const signature = createSign('SHA256').update(unsigned).sign({ key: pem, dsaEncoding: 'ieee-p1363' }, 'base64url');
  cachedJwt = { keyId, issued: now, value: `${unsigned}.${signature}` };
  return cachedJwt.value;
}

// One HTTP/2 request to Apple. Resolves { status, body }.
function http2Post(path, headers, body) {
  return new Promise((resolve, reject) => {
    const client = http2.connect(APNS_HOST);
    client.on('error', reject);
    const req = client.request({ ':method': 'POST', ':path': path, ...headers });
    let status = 0;
    let data = '';
    req.setEncoding('utf8');
    req.on('response', (h) => { status = h[':status']; });
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => { client.close(); resolve({ status, body: data }); });
    req.on('error', (err) => { client.close(); reject(err); });
    req.setTimeout(10000, () => { req.close(); client.close(); reject(new Error('Apple push timed out.')); });
    req.end(body);
  });
}

let transport = http2Post;
// Tests only.
export const setApnsTransport = (fn) => { transport = fn || http2Post; cachedJwt = null; };

export async function sendToIphone(sub, payload) {
  const key = readKey();
  const { title, body, url, sender } = JSON.parse(payload);
  const { status, body: reply } = await transport(`/3/device/${sub.apnsToken}`, {
    authorization: `bearer ${appleToken(key)}`,
    'apns-topic': APNS_TOPIC,
    'apns-push-type': 'alert',
    'apns-priority': '10',
    'content-type': 'application/json',
  }, JSON.stringify({
    // mutable-content wakes the app's NotificationService, which puts the
    // sender's photo on it; app builds without it just show the plain alert.
    aps: {
      alert: { title, body },
      sound: 'default',
      ...(sender ? { 'mutable-content': 1, 'thread-id': sender.id } : {}),
    },
    ...(sender ? { sender } : {}),
    // The screen to open on tap; read in src/native/push.js.
    url: url || '/',
  }));
  if (status === 200) return;
  let reason = '';
  try { reason = JSON.parse(reply || '{}').reason || ''; } catch { /* not json */ }
  if (status === 403) cachedJwt = null;
  const err = new Error(`Apple push failed (${status}${reason ? ` ${reason}` : ''}).`);
  // Only "this app was removed" may delete the phone; anything else (a wrong
  // key, a bad topic) must not wipe every iPhone.
  err.statusCode = status === 410 || reason === 'Unregistered' ? 410 : 502;
  throw err;
}
