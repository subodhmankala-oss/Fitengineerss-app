import { resolveRealAccessToken } from '../services/databaseService';

// Fire-and-forget trigger for a targeted cross-user push notification.
// Posts to the Vercel /api/notify-user backend, which resolves the correct
// recipient (a client's coach, or the client) and sends the web-push.
//
// Sends the signed-in user's access token: notify-user now verifies the
// caller is allowed to send each event (the client for client→coach events,
// the client's coach for coach→client ones — see api/_notifyAuth.js) and
// rejects anonymous requests, which it used to accept from anyone.
//
// Best-effort only: never throws and never blocks the calling flow — a failed
// or unavailable backend (e.g. local dev, where /api routes aren't served)
// must not break saving a workout, plan, or measurement.
//
// Retries when the request never got an answer. Clients do the first exercise
// with the phone locked, unlock it and tick the set straight away — before
// the phone's connection is back — so a single try was lost. In the 3 weeks
// to 2026-12-22 more than half of finished workouts had no "started" alert
// (one client: 5 of 7). A server error, or no token (its refresh needs the
// network too), is retried as well; any other answer ends it. The server
// drops a repeat "started" alert in case an answer was lost after it sent.
export const NOTIFY_RETRY_DELAYS_MS = [2000, 5000, 10000, 20000, 30000, 60000];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Waits out the delay, then — if the phone still says it's offline — until it
// comes back online (or the same delay runs out again).
async function waitToRetry(ms) {
  await wait(ms);
  if (typeof navigator === 'undefined' || navigator.onLine !== false || typeof window === 'undefined') return;
  await new Promise((resolve) => {
    let t = null;
    const done = () => { window.removeEventListener('online', done); clearTimeout(t); resolve(); };
    t = setTimeout(done, ms);
    window.addEventListener('online', done);
  });
}

// One try. true = finished (sent, or refused for good); false = try again.
async function attempt(event, payload) {
  const token = await resolveRealAccessToken().catch(() => null);
  let resp;
  try {
    resp = await fetch('/api/notify-user', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ event, ...payload })
    });
  } catch {
    return false; // no connection
  }
  if (resp.status >= 500 || resp.status === 429) return false;
  if (resp.status === 401 && !token) return false;
  return true;
}

export function notifyEvent(event, payload = {}, { retryDelays = NOTIFY_RETRY_DELAYS_MS } = {}) {
  (async () => {
    for (let i = 0; ; i += 1) {
      if (await attempt(event, payload)) return;
      if (i >= retryDelays.length) return;
      await waitToRetry(retryDelays[i]);
    }
  })().catch(() => {});
}
