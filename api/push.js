// Consolidated push-notification endpoint — merged from four formerly
// separate functions (send-nudges.js, notify-user.js, subscribe.js,
// test-nudge.js) purely to stay under the Vercel Hobby plan's 12-Serverless-
// Functions-per-deployment cap (2026-08-11: 17 api/*.js files, every deploy
// failing with "No more than 12 Serverless Functions can be added to a
// Deployment on the Hobby plan"). Each original file's handler logic is
// preserved verbatim below as its own function; this file only adds the
// `action` dispatch.
//
// Public URLs are unchanged via vercel.json rewrites:
//   /api/send-nudges          -> /api/push                       (no action = original default/cron behavior, job=... still works)
//   /api/notify-user          -> /api/push?action=notify-user
//   /api/subscribe            -> /api/push?action=subscribe
//   /api/test-nudge           -> /api/push?action=test-nudge
// vercel.json's cron entries hit /api/send-nudges (and
// /api/send-nudges?job=inactivity) directly, which the rewrite above sends
// here with no `action` set — so the default branch below must keep
// behaving exactly like the old send-nudges.js default export.

import { createClient } from '@supabase/supabase-js';
import webPush from 'web-push';
import { sendPush } from './_pushSend.js';
import { authorizeNotify } from './_notifyAuth.js';
import { loadSender, senderIdFor } from './_pushSender.js';
import { runIncompleteSignupSweep, alertSuperAdmin } from './_adminAlert.js';
import { runFinishSignupReminders } from './_signupReminders.js';
// Reused verbatim from the in-app Muscle Analytics screen (see that file's
// header) rather than re-implemented here, so the weekly muscle-balance
// nudge (runMuscleBalanceSweep below) can never drift from what the client
// actually sees when they open that screen themselves. Pure logic, no
// browser globals (window/document/localStorage) — safe in this serverless
// runtime, confirmed 2026-08-11.
import { getWeeklyMuscleStats, RECOMMENDED_EXERCISES } from '../src/utils/muscleAnalytics.js';
import { decayWarningMessage } from '../src/utils/trainingLevelDecay.js';
import { normalizeBreak, coachBreakTitle, activeBreak } from '../src/utils/clientBreaks.js';
import { getLocalDateString, parseLocalDateString, shiftLocalDateString } from '../src/utils/dateUtils.js';
import { getSelfMissedAlert } from '../src/utils/selfMissedAlert.js';

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
// SERVICE ROLE, not anon — this file writes to push_log and
// push_subscriptions directly (subscribe/unsubscribe, expired-subscription
// cleanup, per-send logging), entirely server-side with no user session to
// prove ownership through auth.uid(). Every one of those tables' write
// policies is auth.uid()-based (push_subscriptions since
// sql/lock_down_writes_phase1.sql, push_log's own lockdown deferred
// specifically until this file stopped using the anon key — see
// sql/lock_down_writes_phase3_batch2.sql's comment), so the anon key this
// used to run as could never satisfy them: auth.uid() is NULL for a
// server-to-server request with no bearer token, and a NULL check never
// evaluates true no matter what user_id the payload claims.
//
// This was not a paper cut. Confirmed directly against production before
// this fix (2026-09-05): POST /api/subscribe on the live site returned 500
// "new row violates row-level security policy for table
// push_subscriptions" for every request with no way to succeed — even one
// carrying a verified bearer token, since resolveOwnVerifiedUserId below
// proves ownership at the APPLICATION layer, but the actual INSERT still
// went out under the anon key, where auth.uid() is NULL regardless. New
// subscriptions and unsubscribes have been silently failing since Phase 1
// shipped (2026-08-30) — this fixes that, not just the still-permissive
// push_log policy Phase 3 batch 2 flagged.
//
// The `secret`-gated get_*_for_server / get_push_subscriptions_for_broadcast
// RPCs (rpcAll below) are SECURITY DEFINER and already bypassed RLS
// regardless of which key called them — service_role changes nothing for
// those, only for the direct table writes.
//
// Falls back to the anon key only so a misconfigured deployment doesn't
// crash at import time; every push_log/push_subscriptions write will 42501
// exactly as before if SUPABASE_SERVICE_ROLE_KEY is ever unset here.
const supabase = createClient(supabaseUrl, serviceKey || anonKey);

// Verifies the caller actually owns `claimedUserId` before letting a push
// subscription be filed under it. Without this, POST /api/subscribe took
// any client-supplied userId with no proof of ownership — anyone who knew
// or guessed a valid account UUID could register their own device under a
// stranger's id and silently receive every push meant for that person
// (coach notes, client replies, workout/measurement summaries), since
// pushToUserId/findSubscriptions fan out to every subscription row sharing
// that user_id. Same bearer-token-to-email verification pattern as
// api/data-read.js's resolveVerifiedEmail, plus one extra step (matching the
// verified email back to a users.id) since this endpoint deals in ids, not
// emails. Returns claimedUserId only when it provably belongs to the caller;
// null otherwise (never throws — a subscription with no user_id still works
// for the email/name-matched notify-user path, just not the id-targeted
// scheduled nudges).
async function resolveOwnVerifiedUserId(req, claimedUserId) {
  if (!claimedUserId || !serviceKey) return null;
  const authHeader = req.headers.authorization || '';
  const accessToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!accessToken || accessToken === anonKey) return null;

  try {
    const userResp = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` }
    });
    if (!userResp.ok) return null;
    const authUser = await userResp.json().catch(() => null);
    const verifiedEmail = (authUser?.email || '').trim().toLowerCase();
    if (!verifiedEmail) return null;

    const rows = await fetch(
      `${supabaseUrl}/rest/v1/users?email=ilike.${encodeURIComponent(verifiedEmail)}&select=id`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
    ).then(r => r.json()).catch(() => []);
    const ownId = Array.isArray(rows) && rows[0]?.id;
    return ownId && ownId === claimedUserId ? claimedUserId : null;
  } catch {
    return null;
  }
}

// Resolves who is calling from their Supabase bearer token: the verified
// auth email, matched back to the public.users row (id + role) — public.users
// .id is NOT the auth uid in this project, so the id has to come from the
// email match, same as resolveOwnVerifiedUserId above. Returns null for a
// missing/anon/expired token or any lookup failure (never throws).
async function resolveCaller(req) {
  if (!serviceKey) return null;
  const authHeader = req.headers.authorization || '';
  const accessToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!accessToken || accessToken === anonKey) return null;
  try {
    const userResp = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` }
    });
    if (!userResp.ok) return null;
    const authUser = await userResp.json().catch(() => null);
    const email = (authUser?.email || '').trim().toLowerCase();
    if (!email) return null;
    const rows = await fetch(
      `${supabaseUrl}/rest/v1/users?email=ilike.${encodeURIComponent(email)}&select=id,role`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
    ).then(r => r.json()).catch(() => []);
    const row = Array.isArray(rows) ? rows[0] : null;
    return { email, id: row?.id || null, role: row?.role || null };
  } catch {
    return null;
  }
}

webPush.setVapidDetails(
  'mailto:support@fitengineers.com',
  process.env.VITE_VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

// sql/lock_down_reads.sql gates SELECT on users/clients/coaches/tracker_logs/
// push_subscriptions to auth.uid()-derived checks. This code runs server-side
// with the anon key and no user session, so auth.uid() is NULL and direct
// .from().select() reads on those tables silently return zero rows. The
// get_*_for_server / get_push_subscriptions_for_broadcast RPCs
// (sql/server_reads_rpc.sql, sql/push_subscriptions_broadcast_rpc.sql) are
// SECURITY DEFINER, secret-gated escape hatches for exactly this case —
// writes (insert/update/delete) are unaffected and still go through the
// normal client.
const BROADCAST_SECRET = process.env.BROADCAST_SECRET;

async function rpcAll(supabaseClient, fn) {
  if (!BROADCAST_SECRET) throw new Error(`BROADCAST_SECRET is not set — required for ${fn}.`);
  const { data, error } = await supabaseClient.rpc(fn, { secret: BROADCAST_SECRET });
  if (error) throw error;
  return data || [];
}

// One row per logical notification (per recipient per event) so "how many
// push notifications are we sending per day" is a real query — see
// sql/supabase_push_log.sql. Best-effort: a logging failure must never break
// the actual notification send it's recording, so this only ever warns.
async function logPushSend(supabaseClient, { event, targetUserId, title, body, sent, failed }) {
  try {
    await supabaseClient.from('push_log').insert({
      event,
      target_user_id: targetUserId || null,
      title: title || null,
      body: body || null,
      sent_count: sent || 0,
      failed_count: failed || 0
    });
  } catch (e) {
    console.warn('[push_log] failed to record send (non-fatal):', e.message || e);
  }
}

// Same alert to the same person within this window = a retry of one already
// sent, not a new one. Best-effort: if push_log can't be read, send.
const RETRIED_EVENTS = new Set(['workout_started', 'workout_finished']);
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
async function sentRecently(supabaseClient, { event, targetUserId, title, body }) {
  if (!targetUserId) return false;
  try {
    const { data, error } = await supabaseClient.from('push_log').select('id')
      .eq('event', event).eq('target_user_id', targetUserId)
      .eq('title', title || '').eq('body', body || '')
      .gte('created_at', new Date(Date.now() - DUPLICATE_WINDOW_MS).toISOString())
      .limit(1);
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

// Pushes that are only "come back to the app" nudges — nothing specific is
// waiting behind them, so they don't leave an unread dot. client_connected
// is skipped because link_coach_and_enter_transaction already writes its row.
// meal_check / meal_check_reply: the meal chat itself shows what's unread
// (bell, client-list pill, Profile badge) and it all clears at 12 AM, so
// no durable copy.
const NO_UNREAD_DOT_EVENTS = new Set(['client_connected', 'client_inactivity_nudge', 'coach_self_inactivity_nudge', 'meal_check', 'meal_check_reply']);

// Durable in-app copy of a push (public.notifications), written for every
// push that points somewhere specific — whether or not the recipient has a
// subscribed device. The app reads unread rows on open and shows blue dots
// on the client's row / tab (coach) or bottom-nav tab (client) that `url`
// leads to, so a push that was swiped away, or never delivered, still
// surfaces. The dot clears when the user opens that place (see
// TrainerDashboard.jsx / App.jsx). One unread row per recipient + event +
// client: five measurement saves before the coach looks are still one dot.
// Non-fatal: never blocks the push itself.
async function recordUnreadNotification(recipientUserId, event, url, title, body) {
  if (!recipientUserId || !url || NO_UNREAD_DOT_EVENTS.has(event)) return;
  let params;
  try { params = new URL(url, 'https://app.invalid').searchParams; } catch { return; }
  const viewClient = params.get('viewClient');
  const actorUserId = viewClient && /^[0-9a-f-]{36}$/i.test(viewClient) ? viewClient : null;
  // A bare "/" points nowhere in particular — no dot.
  if (!actorUserId && [...params.keys()].length === 0) return;
  try {
    let existing = supabase
      .from('notifications')
      .select('id')
      .eq('recipient_user_id', recipientUserId)
      .eq('type', event)
      .is('read_at', null)
      .limit(1);
    existing = actorUserId ? existing.eq('actor_user_id', actorUserId) : existing.is('actor_user_id', null);
    const { data, error: selErr } = await existing;
    if (selErr) throw selErr;
    if (data && data.length > 0) return;
    const { error } = await supabase.from('notifications').insert({
      recipient_user_id: recipientUserId,
      type: event,
      actor_user_id: actorUserId,
      payload: { url, title: title || null, body: body || null }
    });
    if (error) throw error;
  } catch (e) {
    console.warn(`[notifications] failed to record ${event} (non-fatal):`, e.message || e);
  }
}

// ════════════════════════════════════════════════════════════════════════
// ─── send-nudges.js (default behavior — hourly wellness cycle + cron
//     job=inactivity sweep) ───
// ════════════════════════════════════════════════════════════════════════

const morningQuotes = [
  "Good morning. Today is another chance to invest in yourself — one steady, intentional choice at a time. Let's make it count. ☀️",
  "Rise and shine. Progress is built on consistency, not perfection. Show up for yourself today and the results will follow. 💪",
  "Good morning. Your body is capable of remarkable things when you treat it with care. Start today strong and hydrated. 🌿",
  "A fresh morning, a fresh start. Small disciplined actions today become the strength you'll be proud of tomorrow. 🌅",
  "Good morning. Fuel your body well, move with purpose, and be kind to yourself. You've got everything it takes. 🙌"
];

function daysSinceLogin(lastLogin) {
  if (!lastLogin) return null;
  return Math.floor((Date.now() - new Date(lastLogin).getTime()) / (24 * 60 * 60 * 1000));
}

// Only fires at 3+ days quiet (see runInactivitySweep's own `days < 3` skip
// below) — days 1-2 no longer get a client-facing nudge at all. Deliberately
// drops the old "X days and counting"/"let's restart" framing: that's exactly
// the guilt-driven language the Welcome Back screen (WelcomeBackScreen.jsx)
// was built to avoid ("you missed X days", "you're falling behind", "get
// back on track"). Same warm/low-pressure tone here — the notification's job
// is just to get them to open the app; the actual re-engagement moment lives
// in the Welcome Back screen itself.
function clientInactivityMessage(name, days) {
  if (days < 7) {
    return {
      title: `👀 Look who we're thinking about, ${name}`,
      body: "Your progress didn't go anywhere — it's exactly where you left it. Got a few minutes today? We'd love to see you back. 😄"
    };
  }
  return {
    title: `We saved your spot, ${name} 🙌`,
    body: "No pressure, no countdown — just a friendly nudge that Fitengineers (and your progress) is still here whenever you're ready."
  };
}

function coachSelfInactivityMessage(name, days) {
  if (days === 1) {
    return {
      title: `Welcome back, Coach ${name} 👋`,
      body: "You haven't checked in since yesterday. Your clients may have updates waiting — take a look today."
    };
  }
  return {
    title: `${days} days since your last check-in, Coach ${name}`,
    body: `It's been ${days} days. A few clients may need a nudge or a note from you — open the dashboard when you can.`
  };
}

function coachAboutInactiveClientMessage(clientName, days) {
  return {
    title: `👀 ${clientName} has gone quiet`,
    body: `${clientName} hasn't logged in for ${days} days. A quick check-in message from you could help them get back on track.`
  };
}

// identityHints ({ email, name }, optional) lets this match a subscription
// by email/device-name too, not just user_id — added 2026-08-30 alongside
// /api/subscribe now requiring a verified session before it will attach
// user_id (closing the IDOR where anyone could claim any account's id; see
// resolveOwnVerifiedUserId above). Without this fallback, a real user whose
// device subscribed before ever getting a persisted Supabase Auth session
// would have a user_id-less row and silently stop receiving these
// strictly-by-id sweeps — the three the app leans on most (inactivity,
// muscle-balance, measurement-reminder). This mirrors the matching
// notify-user's own pushToUser/findSubscriptions already trusts for its
// direct-message targeting; identityHints here always comes from this
// server's own get_users_for_server/get_clients_for_server RPCs, never from
// unauthenticated client input, so it can't be used to redirect a push
// anywhere the real account data doesn't already point.
async function pushToUserId(supabaseClient, userId, title, body, event = 'inactivity_nudge', url = null, identityHints = null) {
  if (!userId) return { sent: 0, failed: 0 };
  await recordUnreadNotification(userId, event, url, title, body);
  const allSubs = await rpcAll(supabaseClient, 'get_push_subscriptions_for_broadcast');
  const email = identityHints?.email ? identityHints.email.trim().toLowerCase() : null;
  const name = identityHints?.name || null;
  const subs = allSubs.filter((s) =>
    s.user_id === userId ||
    (email && (s.subscription?.userEmail || '').trim().toLowerCase() === email) ||
    (name && s.user_name === name)
  );
  if (!subs || subs.length === 0) return { sent: 0, failed: 0 };
  // sw.js's push handler reads this and sets it as the notification's
  // click-through target — without it, every notification opens the bare
  // homepage no matter how specific its own text is (confirmed 2026-08-12).
  const payload = JSON.stringify({ title, body, icon: '/logo.png', vibrate: [300, 100, 300], url: url || undefined });
  let sent = 0, failed = 0;
  for (const sub of subs) {
    try {
      await sendPush(sub.subscription, payload);
      sent++;
    } catch (err) {
      failed++;
      if (err.statusCode === 410 || err.statusCode === 404) {
        await supabaseClient.from('push_subscriptions').delete().eq('id', sub.id);
      }
    }
  }
  await logPushSend(supabaseClient, { event, targetUserId: userId, title, body, sent, failed });
  return { sent, failed };
}

// user_id → that client's breaks ("Taking a break", sql/client_breaks.sql)
// from the last 120 days. Empty map if the table isn't there or the read
// fails — the sweeps then behave as before.
async function loadBreaksByUser(supabaseClient) {
  const out = new Map();
  try {
    const since = shiftLocalDateString(getLocalDateString(new Date(), 'Asia/Kolkata'), -120);
    const { data, error } = await supabaseClient
      .from('client_breaks')
      .select('id,client_user_id,reason,note,start_date,back_date')
      .gte('back_date', since);
    if (error) throw error;
    (data || []).forEach((row) => {
      const b = normalizeBreak(row);
      (out.get(b.clientUserId) || out.set(b.clientUserId, []).get(b.clientUserId)).push(b);
    });
  } catch (e) {
    console.warn('client_breaks read failed, sweeping without breaks:', e.message || e);
  }
  return out;
}

// True when a break covers today (IST) for this client: no reminders then.
function onBreakToday(breaksByUser, userId) {
  const breaks = breaksByUser.get(userId);
  return !!breaks && !!activeBreak(breaks, getLocalDateString(new Date(), 'Asia/Kolkata'));
}

async function runInactivitySweep(supabaseClient, res) {
  try {
    const users = await rpcAll(supabaseClient, 'get_users_for_server');
    const clientRows = await rpcAll(supabaseClient, 'get_clients_for_server');
    const coachRows = await rpcAll(supabaseClient, 'get_coaches_for_server');
    const usersById = new Map((users || []).map((u) => [u.id, u]));
    const lastWorkoutByUser = await rpcLastWorkoutDates(supabaseClient);
    const breaksByUser = await loadBreaksByUser(supabaseClient);

    let clientNudges = 0, coachNudges = 0, coachAlerts = 0, decayWarnings = 0, skipped = 0, onBreak = 0;

    for (const u of users || []) {
      // On a break the client set: no nudge, no decay warning, and no
      // "gone quiet" alert to the coach — the coach already knows.
      if (onBreakToday(breaksByUser, u.id)) { onBreak++; continue; }

      // Training Level decay: on each day a point drops (7, 14, 21… days
      // since the last logged workout) the client gets this warning instead
      // of the generic nudge below. Keyed on workouts, not last_login — a
      // client who opens the app but doesn't train still loses the point.
      const decayClientRow = (clientRows || []).find((c) => c.user_id === u.id);
      if (decayClientRow) {
        const decayName = decayClientRow.full_name || u.full_name || 'there';
        const warning = decayWarningMessage(decayName, lastWorkoutByUser.get(u.id), Date.now(), breaksByUser.get(u.id) || []);
        if (warning) {
          const result = await pushToUserId(supabaseClient, u.id, warning.title, warning.body, 'training_level_decay', '/?tab=progress', { email: u.email, name: decayName });
          if (result.sent > 0) decayWarnings++;
          continue;
        }
      }

      const days = daysSinceLogin(u.last_login);
      if (days === null || days < 1) { skipped++; continue; } // never logged in, or active today

      const clientRow = (clientRows || []).find((c) => c.user_id === u.id);
      const coachRow = (coachRows || []).find((c) => c.user_id === u.id && c.status === 'approved');

      if (clientRow) {
        // Client-facing nudge only starts at 3+ days quiet — see
        // clientInactivityMessage's own comment for why days 1-2 no longer
        // get a push at all. Coach-self and coach-about-client nudges below
        // are a separate concern and keep their own existing thresholds.
        if (days < 3) { skipped++; continue; }

        const name = clientRow.full_name || u.full_name || 'there';
        const msg = clientInactivityMessage(name, days);
        const result = await pushToUserId(supabaseClient, u.id, msg.title, msg.body, 'client_inactivity_nudge', '/?tab=home', { email: u.email, name });
        if (result.sent > 0) clientNudges++;

        // Same 3+ day threshold as the client's own nudge above (was 2+) —
        // keeps the coach alert from firing a day before the client ever
        // gets nudged themselves, since both read the same "client gone
        // quiet" signal.
        if (clientRow.coach_id) {
          const alert = coachAboutInactiveClientMessage(name, days);
          const coachUser = usersById.get(clientRow.coach_id);
          // Deep-link straight to this client's History tab (same
          // ?viewClient= pattern as the other coach-facing pushes below) —
          // their last session is right there, and the coach-note composer
          // sits above every tab, so the coach lands right where they'd send
          // the nudge instead of the bare homepage.
          const coachResult = await pushToUserId(supabaseClient, clientRow.coach_id, alert.title, alert.body, 'coach_inactive_client_alert', `/?viewClient=${u.id}&clientTab=workout`, { email: coachUser?.email, name: coachUser?.full_name });
          if (coachResult.sent > 0) coachAlerts++;
        }
      } else if (coachRow) {
        const name = coachRow.brand_name || u.full_name || 'there';
        const msg = coachSelfInactivityMessage(name, days);
        const result = await pushToUserId(supabaseClient, u.id, msg.title, msg.body, 'coach_self_inactivity_nudge', '/', { email: u.email, name });
        if (result.sent > 0) coachNudges++;
      } else {
        skipped++;
      }
    }

    return res.status(200).json({
      success: true,
      message: `Inactivity sweep complete. Training Level decay warnings: ${decayWarnings}, client nudges: ${clientNudges}, coach self-nudges: ${coachNudges}, coach alerts about inactive clients: ${coachAlerts}, on a break: ${onBreak}, skipped (active/never logged in/unmatched): ${skipped}.`
    });
  } catch (error) {
    console.error('Inactivity nudge sweep error:', error);
    return res.status(500).json({ error: 'Inactivity nudge sweep failed.', details: error.message });
  }
}

// Monday-Sunday week containing "now", anchored to IST regardless of this
// function's actual server runtime timezone (Vercel runs UTC) — matches the
// same week the client sees on their own Muscle Analytics screen, since
// every other IST-hour check in this file (see the wellness cycle below)
// already assumes IST is the app's reference timezone. Once anchored to the
// correct IST calendar day, shiftLocalDateString's day-integer arithmetic is
// timezone-agnostic, so no further timezone handling is needed past this.
function getIstWeekBounds(now = new Date()) {
  const todayIst = getLocalDateString(now, 'Asia/Kolkata');
  const dayOfWeek = parseLocalDateString(todayIst).getDay(); // 0=Sun..6=Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const weekStart = shiftLocalDateString(todayIst, diffToMonday);
  const weekEnd = shiftLocalDateString(weekStart, 6);
  return { weekStart, weekEnd };
}

// user_id → last logged workout date ('YYYY-MM-DD'). Empty map if the RPC
// isn't there yet (sql/get_last_workout_dates_for_server.sql) — the sweep
// then just skips decay warnings rather than failing.
async function rpcLastWorkoutDates(supabaseClient) {
  if (!BROADCAST_SECRET) return new Map();
  const { data, error } = await supabaseClient.rpc('get_last_workout_dates_for_server', { secret: BROADCAST_SECRET });
  if (error) {
    console.warn('get_last_workout_dates_for_server failed, skipping decay warnings:', error.message);
    return new Map();
  }
  return new Map((data || []).map((r) => [r.user_id, r.last_date]));
}

async function rpcRecentWorkoutLogs(supabaseClient, sinceDateStr) {
  if (!BROADCAST_SECRET) throw new Error('BROADCAST_SECRET is not set — required for get_recent_workout_logs_for_server.');
  const { data, error } = await supabaseClient.rpc('get_recent_workout_logs_for_server', {
    secret: BROADCAST_SECRET,
    since_date: sinceDateStr
  });
  if (error) throw error;
  return data || [];
}

// Weekly "you still have time this week" nudge — reuses getWeeklyMuscleStats
// (the exact function driving the in-app Muscle Analytics screen) to find
// muscles with zero sets logged so far this week, and points at
// RECOMMENDED_EXERCISES to fix it. Deliberately narrow triggering conditions:
// only fires for a client who's ALREADY trained at least once this week (so
// it never overlaps with/duplicates the separate inactivity nudge, which
// already covers "you haven't worked out at all") but still has a genuinely
// neglected muscle. See sql/get_recent_workout_logs_for_server.sql for the
// RPC this depends on.
async function runMuscleBalanceSweep(supabaseClient, res) {
  try {
    const { weekStart, weekEnd } = getIstWeekBounds();
    const clientRows = await rpcAll(supabaseClient, 'get_clients_for_server');
    const usersRows = await rpcAll(supabaseClient, 'get_users_for_server');
    const logs = await rpcRecentWorkoutLogs(supabaseClient, weekStart);
    const usersById = new Map((usersRows || []).map((u) => [u.id, u]));
    const breaksByUser = await loadBreaksByUser(supabaseClient);

    let notified = 0, skipped = 0;
    for (const client of clientRows || []) {
      if (onBreakToday(breaksByUser, client.user_id)) { skipped++; continue; }
      const clientLogs = logs.filter((l) => l.user_id === client.user_id);
      const stats = getWeeklyMuscleStats(clientLogs, weekStart, weekEnd);
      const hasTrainedThisWeek = stats.some((m) => m.sets > 0);
      const neglected = stats.filter((m) => m.status.key === 'neglected');

      if (!hasTrainedThisWeek || neglected.length === 0) { skipped++; continue; }

      const topMuscles = neglected.slice(0, 2).map((m) => m.muscle);
      const muscleText = topMuscles.join(' and ');
      const isPlural = topMuscles.length > 1;
      const exercises = RECOMMENDED_EXERCISES[neglected[0].muscle] || [];

      const title = '🎯 Muscle Balance Check';
      const body = exercises.length > 0
        ? `Your ${muscleText} ${isPlural ? 'are' : 'is'} trained less this week — let's cover it up. Try ${exercises.slice(0, 2).join(' or ')}.`
        : `Your ${muscleText} ${isPlural ? 'are' : 'is'} trained less this week — let's cover it up before the week ends.`;

      const clientUser = usersById.get(client.user_id);
      const result = await pushToUserId(supabaseClient, client.user_id, title, body, 'muscle_balance_nudge', '/?openMuscleMap=1&section=balance', { email: clientUser?.email, name: client.full_name || clientUser?.full_name });
      if (result.sent > 0) notified++;
    }

    return res.status(200).json({
      success: true,
      message: `Muscle balance sweep complete (week ${weekStart} to ${weekEnd}). Notified: ${notified}, skipped (idle or fully balanced): ${skipped}.`
    });
  } catch (error) {
    console.error('Muscle balance sweep error:', error);
    return res.status(500).json({ error: 'Muscle balance sweep failed.', details: error.message });
  }
}

// Sunday evening (IST): tell a self-guided user (no coach) about parts they
// saved "for next time" and didn't get to this week. Coached clients are
// skipped: their coach sees the same thing on the bell.
async function runMissedPartSweep(supabaseClient, res) {
  try {
    const today = getLocalDateString(new Date(), 'Asia/Kolkata');
    const clientRows = await rpcAll(supabaseClient, 'get_clients_for_server');
    const usersRows = await rpcAll(supabaseClient, 'get_users_for_server');
    const usersById = new Map((usersRows || []).map((u) => [u.id, u]));
    const breaksByUser = await loadBreaksByUser(supabaseClient);
    const { data: leftovers, error } = await supabaseClient.from('workout_leftovers').select('user_id,items');
    if (error) throw error;
    const itemsByUser = new Map((leftovers || []).map((r) => [r.user_id, r.items]));

    let notified = 0, skipped = 0;
    for (const client of clientRows || []) {
      if (client.coach_id || onBreakToday(breaksByUser, client.user_id)) { skipped++; continue; }
      const alert = getSelfMissedAlert(itemsByUser.get(client.user_id), today);
      // Only on the Sunday the week ends; the home card covers the days after.
      if (!alert || alert.weekEnd !== today) { skipped++; continue; }
      const clientUser = usersById.get(client.user_id);
      const result = await pushToUserId(supabaseClient, client.user_id, alert.title, alert.body, 'missed_part_nudge', '/', { email: clientUser?.email, name: client.full_name || clientUser?.full_name });
      if (result.sent > 0) notified++;
    }
    return res.status(200).json({ success: true, message: `Missed-part sweep complete (${today}). Notified: ${notified}, skipped: ${skipped}.` });
  } catch (error) {
    console.error('Missed-part sweep error:', error);
    return res.status(500).json({ error: 'Missed-part sweep failed.', details: error.message });
  }
}

async function rpcBodyMeasurements(supabaseClient) {
  if (!BROADCAST_SECRET) throw new Error('BROADCAST_SECRET is not set — required for get_body_measurements_for_server.');
  const { data, error } = await supabaseClient.rpc('get_body_measurements_for_server', { secret: BROADCAST_SECRET });
  if (error) throw error;
  return data || [];
}

// Nudges a client to log fresh body measurements, and separately tells their
// coach to follow up, once 15+ days have passed since the last one — the
// same cadence the app's own Measurements form already enforces client-side
// (see sql/supabase_body_measurements.sql's header). Runs daily; the
// `daysSince % 15 === 0` check is what makes a daily cron self-dedupe into a
// once-per-15-days reminder without needing a separate "already sent" log —
// it only fires on the exact day the count crosses each 15-day multiple (15,
// 30, 45, ...), and naturally repeats for as long as the client stays
// non-compliant. A brand new client with zero measurements ever is anchored
// to their account created_at, so day 15 after SIGNUP is their first nudge,
// not an immediate one.
async function runMeasurementReminderSweep(supabaseClient, res) {
  try {
    const clientRows = await rpcAll(supabaseClient, 'get_clients_for_server');
    const usersRows = await rpcAll(supabaseClient, 'get_users_for_server');
    const measurements = await rpcBodyMeasurements(supabaseClient);

    const lastMeasuredByUser = new Map();
    measurements.forEach((m) => {
      const existing = lastMeasuredByUser.get(m.user_id);
      const at = new Date(m.measured_at);
      if (!existing || at > existing) lastMeasuredByUser.set(m.user_id, at);
    });
    const usersById = new Map(usersRows.map((u) => [u.id, u]));
    const breaksByUser = await loadBreaksByUser(supabaseClient);

    const now = new Date();
    let clientsNotified = 0, coachesNotified = 0, skipped = 0;

    for (const client of clientRows || []) {
      const anchor = lastMeasuredByUser.get(client.user_id) || new Date(usersById.get(client.user_id)?.created_at || now);
      const daysSince = Math.floor((now.getTime() - anchor.getTime()) / 86_400_000);

      if (daysSince < 15 || daysSince % 15 !== 0) { skipped++; continue; }
      if (onBreakToday(breaksByUser, client.user_id)) { skipped++; continue; }

      const clientName = client.full_name || 'there';
      const clientUser = usersById.get(client.user_id);

      const clientResult = await pushToUserId(
        supabaseClient,
        client.user_id,
        '📏 Time for a Measurement Update',
        `It's been ${daysSince} days since your last measurement log — take a couple minutes to log fresh numbers and track your progress.`,
        'measurement_reminder_client',
        // Deep link: App.jsx reads this query param on load and jumps
        // straight to Profile > Measurements instead of the bare homepage.
        '/?openMeasurements=1',
        { email: clientUser?.email, name: clientName }
      );
      if (clientResult.sent > 0) clientsNotified++;

      if (client.coach_id) {
        const coachUser = usersById.get(client.coach_id);
        const coachResult = await pushToUserId(
          supabaseClient,
          client.coach_id,
          '📏 Measurement Check-in Needed',
          `${clientName} hasn't logged measurements in ${daysSince} days — a quick nudge from you could help them stay on track.`,
          'measurement_reminder_coach',
          // Deep link: opens this exact client's Measurements tab in the
          // coach dashboard, where the "Send Measurement Reminder" button
          // (TrainerDashboard.jsx) lets the coach act on it immediately.
          `/?viewClient=${client.user_id}&clientTab=measurements`,
          { email: coachUser?.email, name: coachUser?.full_name }
        );
        if (coachResult.sent > 0) coachesNotified++;
      }
    }

    return res.status(200).json({
      success: true,
      message: `Measurement reminder sweep complete. Clients notified: ${clientsNotified}, coaches notified: ${coachesNotified}, skipped (not yet due): ${skipped}.`
    });
  } catch (error) {
    console.error('Measurement reminder sweep error:', error);
    return res.status(500).json({ error: 'Measurement reminder sweep failed.', details: error.message });
  }
}

async function handleSendNudges(req, res) {
  // CRON_SECRET gate — this endpoint fans out real push notifications to
  // real users on every call, so an unauthenticated trigger isn't a
  // theoretical concern: confirmed 2026-08-30 when a manual verification
  // call against this exact route (with no CRON_SECRET configured anywhere,
  // dev or production) actually delivered live inactivity nudges to real
  // client/coach accounts, off-schedule. CRON_SECRET was unset in every
  // environment up to that point, so the `expectedSecret &&` guard below
  // never activated — anyone who found this URL could have fired it
  // repeatedly. Vercel's own Cron Jobs send this as `Authorization: Bearer
  // <CRON_SECRET>` (its documented format once the env var is set), so the
  // header is unwrapped before comparing — a raw-string compare against
  // "Bearer <secret>" would 401 every legitimate scheduled run in
  // vercel.json the moment the secret was configured. ?secret= query param
  // stays supported too, for manual/admin-triggered runs.
  const authHeader = req.headers['authorization'] || '';
  const triggerAuth = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : (authHeader || req.query.secret);
  const expectedSecret = process.env.CRON_SECRET;
  if (expectedSecret && triggerAuth !== expectedSecret) {
    return res.status(401).json({ error: 'Unauthorized secret credentials.' });
  }

  if (req.query.job === 'inactivity') {
    return runInactivitySweep(supabase, res);
  }
  if (req.query.job === 'muscle_balance') {
    return runMuscleBalanceSweep(supabase, res);
  }
  if (req.query.job === 'missed_part') {
    return runMissedPartSweep(supabase, res);
  }
  if (req.query.job === 'measurement_reminder') {
    return runMeasurementReminderSweep(supabase, res);
  }

  try {
    let subscribers, allUsers, allClients, allTrackerLogs;
    try {
      [subscribers, allUsers, allClients, allTrackerLogs] = await Promise.all([
        rpcAll(supabase, 'get_push_subscriptions_for_broadcast'),
        rpcAll(supabase, 'get_users_for_server'),
        rpcAll(supabase, 'get_clients_for_server'),
        rpcAll(supabase, 'get_tracker_logs_for_server')
      ]);
    } catch (rpcError) {
      if (rpcError.message?.includes('does not exist')) {
        return res.status(200).json({ message: 'No subscriptions found because push_subscriptions table does not exist.' });
      }
      throw rpcError;
    }

    // Piggybacks on these five daily slots (Hobby crons can't run hourly):
    // alert the super-admin about clients who started signing up but didn't
    // finish. Runs before the subscriber/sleeping-hours early returns below,
    // and is non-fatal — the wellness cycle must still go out if it fails.
    let incompleteSignups = null;
    try {
      incompleteSignups = await runIncompleteSignupSweep({ supabaseUrl, serviceKey, clients: allClients, users: allUsers });
    } catch (sweepErr) {
      console.error('Incomplete sign-up sweep failed (non-fatal):', sweepErr);
    }
    // ...and nudge those same clients themselves to finish (email + push,
    // max 3 — see api/_signupReminders.js). Same non-fatal rule.
    let finishSignupReminders = null;
    try {
      finishSignupReminders = await runFinishSignupReminders({ supabaseUrl, serviceKey, clients: allClients, users: allUsers });
    } catch (reminderErr) {
      console.error('Finish-sign-up reminders failed (non-fatal):', reminderErr);
    }

    if (!subscribers || subscribers.length === 0) {
      return res.status(200).json({ success: true, message: 'Zero subscribers found. Fired 0 notifications.' });
    }

    const now = new Date();
    const utcHours = now.getUTCHours();
    const istHours = (utcHours + 5.5) % 24;
    const hours = Math.floor(istHours);

    if (hours < 8 || hours > 22) {
      return res.status(200).json({
        success: true,
        message: `Current IST hour is ${hours}. Skipping notification broadcasts during sleeping hours (10PM - 8AM).`
      });
    }

    const dateStr = now.toISOString().split('T')[0];
    let successCount = 0;
    let failureCount = 0;

    for (const sub of subscribers) {
      const userName = sub.user_name || 'Warrior';
      const email = sub.subscription.userEmail || `${userName.toLowerCase().replace(/\s+/g, '')}@fitengineers.com`;

      let title = "Fitengineers Coach 🥗";
      let body = "Stay focused on your wellness habits today. Consistency is key! ✨";

      try {
        const userProfile = allUsers.find((u) => u.email === email) || null;

        let calorieTarget = 1800;
        let proteinTarget = 100;
        let weight = 70;

        if (userProfile) {
          calorieTarget = userProfile.calorie_target || 1800;
          proteinTarget = userProfile.protein_target || 100;
          weight = userProfile.weight_kg || 70;
        }

        let waterGlasses = 0;
        let steps = 0;
        let loggedProtein = 0;
        let loggedCalories = 0;

        if (userProfile) {
          const logToday = allTrackerLogs.find((l) => l.user_id === userProfile.id && l.log_date === dateStr) || null;

          if (logToday) {
            waterGlasses = logToday.water_glasses || 0;
            steps = logToday.synced_steps || 0;
            loggedCalories = logToday.logged_calories || 0;
            loggedProtein = logToday.logged_protein || 0;
          }
        }

        const baseCalorieGlasses = calorieTarget / 250;
        const baseWeightGlasses = (weight * 35) / 250;
        const baselineTarget = Math.round((baseCalorieGlasses + baseWeightGlasses) / 2);
        const stepBooster = Math.floor(steps / 3000);
        const proteinBooster = proteinTarget > 100 ? 1 : 0;
        const recommendedWaterTarget = Math.max(6, baselineTarget + stepBooster + proteinBooster);
        const glassesLeft = Math.max(0, recommendedWaterTarget - waterGlasses);

        let finalProtein = loggedProtein;
        if (finalProtein === 0 && loggedCalories > 0) {
          finalProtein = Math.round(proteinTarget * (loggedCalories / calorieTarget));
        }
        const proteinLeft = Math.max(0, proteinTarget - finalProtein);

        if (userProfile) {
          const clientRow = allClients.find((c) => c.user_id === userProfile.id) || null;
          if (!clientRow || !clientRow.coach_id) {
            continue; // no coach — skip this subscriber
          }
        }

        if (hours === 8) {
          title = `Good Morning, ${userName} ☀️`;
          body = morningQuotes[now.getDate() % morningQuotes.length];
        } else if (hours === 11) {
          title = "Mid-Morning Reset 🚶";
          body = `Time for a short reset, ${userName}. Take a 5–10 minute walk to loosen up, and keep your hydration steady${glassesLeft > 0 ? ` — about ${glassesLeft} more glasses to reach today's target` : ''}. Small habits, big results. 💧`;
        } else if (hours === 13) {
          title = "Post-Lunch Movement 🍱";
          body = `Try not to sit right after lunch, ${userName}. A gentle 10-minute walk now supports your digestion and metabolism, and keeps your energy steady through the afternoon. 🌿`;
        } else if (hours === 19) {
          title = "Dinner Reminder 🍽️";
          body = proteinLeft > 0
            ? `Time to wind down with dinner. Focus on a high-protein, balanced plate${proteinLeft > 0 ? ` — around ${proteinLeft}g of protein left for today` : ''} to support your recovery. Try to eat a little earlier so your body can rest well tonight. 🥗`
            : `Time to wind down with dinner. Focus on a high-protein, balanced plate to support your recovery and strength. Try to eat a little earlier so your body can rest well tonight. 🥗`;
        } else if (hours === 21) {
          title = "Well Done Today 🌙";
          body = `You showed up and gave your best today, ${userName}, and that matters. Rest deeply tonight, let your body recover, and we'll do it all again tomorrow. Proud of you. ✨`;
        } else {
          continue;
        }

        const payload = JSON.stringify({
          title,
          body,
          icon: '/logo.png',
          vibrate: [300, 100, 300, 100, 300],
          url: '/?tab=home'
        });

        await sendPush(sub.subscription, payload);
        successCount++;
        await logPushSend(supabase, { event: 'wellness_nudge', targetUserId: sub.user_id, title, body, sent: 1, failed: 0 });
      } catch (err) {
        console.error(`Failed to notify subscriber ${sub.id}:`, err);
        failureCount++;
        await logPushSend(supabase, { event: 'wellness_nudge', targetUserId: sub.user_id, title, body, sent: 0, failed: 1 });
        if (err.statusCode === 410 || err.statusCode === 404) {
          console.log(`Subscription expired (status ${err.statusCode}). Cleaning up database.`);
          await supabase
            .from('push_subscriptions')
            .delete()
            .eq('id', sub.id);
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: `Hourly nudge cycle triggered. Notifications sent: ${successCount} successful, ${failureCount} failed. IST Hour: ${hours}`,
      incompleteSignups,
      finishSignupReminders
    });
  } catch (error) {
    console.error('Nudge broadcast error:', error);
    return res.status(500).json({ error: 'Nudge cycle failed.', details: error.message });
  }
}

// ════════════════════════════════════════════════════════════════════════
// ─── notify-user.js (action=notify-user) ───
// ════════════════════════════════════════════════════════════════════════

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Same hardcoded super-admin identity App.jsx's processSessionUser uses to
// grant the super-admin role — kept in sync deliberately rather than reading
// a role column, since that's the one account this alert must always reach
// regardless of DB role drift.
const SUPER_ADMIN_EMAIL = 'subodhmankala@gmail.com';

async function getUserContact(userId) {
  const users = await rpcAll(supabase, 'get_users_for_server');
  const user = users.find((u) => u.id === userId);
  return user ? { email: user.email, full_name: user.full_name } : null;
}

async function getSuperAdminUserId() {
  const users = await rpcAll(supabase, 'get_users_for_server');
  const admin = users.find((u) => (u.email || '').toLowerCase() === SUPER_ADMIN_EMAIL);
  return admin?.id || null;
}

// Role-based version for the "notify every super-admin" case (custom
// exercise creation) — getSuperAdminUserId above only ever resolves the one
// hardcoded SUPER_ADMIN_EMAIL account, but role='super-admin' can be
// granted to more than one user.
async function getSuperAdminUserIds() {
  const users = await rpcAll(supabase, 'get_users_for_server');
  return users.filter((u) => u.role === 'super-admin').map((u) => u.id);
}

async function findSubscriptions(targetUserId, email, name) {
  const all = await rpcAll(supabase, 'get_push_subscriptions_for_broadcast');
  const byEndpoint = new Map();
  for (const r of all) {
    const matches = r.user_id === targetUserId
      || (email && r.subscription?.userEmail === email)
      || (name && r.user_name === name);
    if (matches) byEndpoint.set(r.endpoint, r);
  }
  return Array.from(byEndpoint.values());
}

async function pushToUser(targetUserId, title, body, event = 'notify_user', url = null, sender = null) {
  await recordUnreadNotification(targetUserId, event, url, title, body);
  const contact = await getUserContact(targetUserId);
  const subs = await findSubscriptions(targetUserId, contact?.email, contact?.full_name);
  if (!subs || subs.length === 0) return { sent: 0, failed: 0, matched: 0 };

  const payload = JSON.stringify({ title, body, icon: '/logo.png', vibrate: [300, 100, 300], url: url || undefined, sender: sender || undefined });
  let sent = 0, failed = 0;
  for (const sub of subs) {
    try {
      await sendPush(sub.subscription, payload);
      if (!sub.user_id) {
        await supabase.from('push_subscriptions').update({ user_id: targetUserId }).eq('id', sub.id);
      }
      sent++;
    } catch (err) {
      failed++;
      if (err.statusCode === 410 || err.statusCode === 404) {
        await supabase.from('push_subscriptions').delete().eq('id', sub.id);
      }
    }
  }
  await logPushSend(supabase, { event, targetUserId, title, body, sent, failed });
  return { sent, failed, matched: subs.length };
}

async function getClientRow(clientUserId) {
  const clients = await rpcAll(supabase, 'get_clients_for_server');
  const row = clients.find((c) => c.user_id === clientUserId);
  return row ? { coach_id: row.coach_id, full_name: row.full_name } : null;
}

async function getCoachDisplayName(coachId) {
  if (!coachId) return 'Your Coach';
  const contact = await getUserContact(coachId);
  return contact?.full_name || 'Your Coach';
}

// Email leg of the client_connected notification (2026-09-16). Web Push
// alone reaches only coaches who enabled the bell — 1 of 12 in production
// when this was added — so the "your invite worked" moment was invisible
// to almost every coach. Same Resend setup + sender as the password-reset
// email (api/password.js); logs to email_events like that path does so
// delivery is debuggable. Best-effort: never throws, and a missing
// RESEND_API_KEY just means no email.
const APP_ORIGIN = 'https://fitengineerss-app.vercel.app';

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function sendClientConnectedEmail({ coachEmail, coachName, clientName, clientUserId, isNew }) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey || !coachEmail) return { emailed: false, reason: 'not_configured' };

  const senderEmail = process.env.SENDER_EMAIL || 'noreply@fitengineerss.com';
  const senderName = process.env.SENDER_NAME || 'Fitengineers';
  const openLink = `${APP_ORIGIN}/?viewClient=${encodeURIComponent(clientUserId)}`;
  const safeClient = escapeHtml(clientName);
  const safeCoach = escapeHtml(coachName || 'Coach');
  const subject = isNew
    ? `${clientName} just joined your coaching program`
    : `${clientName} reconnected with you on Fitengineers`;

  try {
    const sendResp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${resendApiKey}` },
      body: JSON.stringify({
        from: `${senderName} <${senderEmail}>`,
        to: [coachEmail],
        subject,
        html: `
          <div style="font-family: sans-serif; max-width: 500px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 10px;">
            <h2 style="color: #6d28d9; margin-top: 0;">🎉 ${isNew ? 'New client' : 'Client reconnected'}</h2>
            <p>Hi ${safeCoach},</p>
            <p><strong>${safeClient}</strong> ${isNew ? 'just used your invitation code and is now linked to you as their coach.' : 'just reconnected to you using a fresh invitation code.'}</p>
            <p>Open Fitengineers to review their profile and set up their first plan:</p>
            <p style="margin: 24px 0;">
              <a href="${openLink}" style="background-color: #6d28d9; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">View ${safeClient}</a>
            </p>
            <p style="font-size: 12px; color: #64748b; margin-bottom: 0;">You're receiving this because a client redeemed an invitation code you generated in the Fitengineers coach app.</p>
          </div>
        `
      })
    });
    const sendData = await sendResp.json().catch(() => ({}));
    if (!sendResp.ok) {
      console.error('client_connected email: Resend send failed:', sendResp.status, sendData.message || sendData.name);
      return { emailed: false, reason: 'resend_error' };
    }
    try {
      await supabase.from('email_events').insert({
        event_type: 'client_connected.sent',
        email_id: sendData.id || null,
        recipient: coachEmail,
        subject
      });
    } catch (e) {
      console.error('email_events insert failed (non-fatal):', e.message || e);
    }
    return { emailed: true };
  } catch (err) {
    console.error('client_connected email error:', err);
    return { emailed: false, reason: 'exception' };
  }
}

async function handleNotifyUser(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const { event, clientUserId, planName, durationSeconds, caloriesBurned, workoutName, workoutDate, message, sessionsLeft, oldCoachId, exerciseName, creatorRole, creatorName, isNew, mealKind } = req.body || {};
  if (!event || !clientUserId || !UUID_RE.test(clientUserId)) {
    return res.status(400).json({ error: 'event and a valid clientUserId are required.' });
  }

  try {
    const [caller, client] = await Promise.all([resolveCaller(req), getClientRow(clientUserId)]);
    // Caller must be the right person for this notification's direction —
    // see api/_notifyAuth.js. This endpoint used to trust any request.
    const auth = authorizeNotify({ event, caller, clientUserId, clientCoachId: client?.coach_id || null });
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    const clientName = client?.full_name || 'Your client';

    let targetUserId = null;
    let title = '';
    let body = '';
    let url = null;
    // Whose photo the iPhone app shows on this notification.
    let founderId = null;
    const senderFor = () => loadSender(supabase, senderIdFor({
      event, clientUserId, coachId: client?.coach_id, founderId, callerId: caller.id, creatorRole,
    }));

    if (event === 'workout_started') {
      if (!client?.coach_id) return res.status(200).json({ success: true, message: 'Client has no coach; nothing to send.' });
      targetUserId = client.coach_id;
      title = clientName;
      // workoutName was already being sent by the "completed" event but
      // never read here — this event never received it from the client at
      // all until now (see WorkoutTracker.jsx's handleToggleSetCompleted).
      body = workoutName ? `Started "${workoutName}" session` : 'Session started';
      url = `/?viewClient=${clientUserId}&clientTab=workout`;
    } else if (event === 'measurements_saved') {
      if (!client?.coach_id) return res.status(200).json({ success: true, message: 'Client has no coach; nothing to send.' });
      targetUserId = client.coach_id;
      title = clientName;
      body = 'Updated body measurements';
      url = `/?viewClient=${clientUserId}&clientTab=measurements`;
    } else if (event === 'workout_finished') {
      if (!client?.coach_id) return res.status(200).json({ success: true, message: 'Client has no coach; nothing to send.' });
      targetUserId = client.coach_id;
      const mins = Number.isFinite(durationSeconds) ? Math.max(1, Math.round(durationSeconds / 60)) : null;
      const cals = Number.isFinite(caloriesBurned) ? Math.round(caloriesBurned) : null;
      const stats = [mins != null ? `${mins} min` : null, cals != null ? `${cals} kcal` : null].filter(Boolean).join(' · ');
      title = clientName;
      // workoutName was already sent by the client (see WorkoutTracker.jsx's
      // notifyEvent('workout_finished', ...)) but silently dropped here —
      // req.body destructures it above but this branch never read it.
      body = workoutName
        ? `"${workoutName}" completed${stats ? ` — ${stats}` : ''}`
        : `Workout completed${stats ? ` — ${stats}` : ''}`;
      url = `/?viewClient=${clientUserId}&clientTab=workout`;
    } else if (event === 'coach_note') {
      if (!message || !message.trim()) return res.status(400).json({ error: 'message is required for coach_note.' });
      targetUserId = clientUserId;
      title = await getCoachDisplayName(client?.coach_id);
      body = message.trim();
      // The note shows as a banner at the top of Home (CoachNoteBanner).
      url = '/?tab=home';
    } else if (event === 'monthly_report') {
      // Coach sent a monthly progress report (TrainerDashboard's
      // MonthlyReportComposer → databaseService.sendMonthlyReport). The full
      // report is stored in monthly_progress_reports; this push just gets the
      // client to open the app, where MonthlyReportCard shows it. `message`
      // carries a one-line summary ("12 sessions · 48.6t · 2 PRs") and
      // workoutName the month label ("August 2026").
      targetUserId = clientUserId;
      title = `${await getCoachDisplayName(client?.coach_id)} · ${workoutName || 'Monthly report'}`;
      body = (message && message.trim()) || 'Your monthly progress report is ready';
      // Same "force Home" deep link as openMuscleMap/openMeasurements below —
      // without it, a client who last left the app on Workouts/Profile taps
      // the notification and lands wherever they were, not on the card.
      url = '/?openMonthlyReport=1';
    } else if (event === 'client_reply') {
      if (!message || !message.trim()) return res.status(400).json({ error: 'message is required for client_reply.' });
      if (!client?.coach_id) return res.status(200).json({ success: true, message: 'Client has no coach; nothing to send.' });
      targetUserId = client.coach_id;
      title = clientName;
      // Prefix the session the reply is about (the note's workout_name /
      // workout_date, sent by CoachNoteBanner) so a coach reading "Thank
      // you" on their lock screen knows which workout it refers to.
      // workoutDate is a YYYY-MM-DD; parse as UTC noon so it can't roll
      // back a day on the server.
      let replyContext = '';
      if (workoutDate && /^\d{4}-\d{2}-\d{2}$/.test(workoutDate)) {
        const dayLabel = new Date(`${workoutDate}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
        replyContext = `Re: ${workoutName ? `${workoutName} · ` : ''}${dayLabel}`;
      } else if (workoutName) {
        replyContext = `Re: ${workoutName}`;
      }
      body = replyContext ? `${replyContext} — ${message.trim()}` : message.trim();
      url = `/?viewClient=${clientUserId}`;
    } else if (event === 'client_break') {
      // "Taking a break" (Profile → Taking a break). The text comes from the
      // saved client_breaks row, not the request: breakOp is 'start' |
      // 'update' (the latest break) or 'end' (back early).
      if (!client?.coach_id) return res.status(200).json({ success: true, message: 'Client has no coach; nothing to send.' });
      const { data: rows } = await supabase
        .from('client_breaks')
        .select('reason,note,start_date,back_date,updated_at')
        .eq('client_user_id', clientUserId)
        .order('updated_at', { ascending: false })
        .limit(1);
      const latest = rows?.[0];
      if (!latest) return res.status(200).json({ success: true, message: 'No break to tell the coach about.' });
      targetUserId = client.coach_id;
      if (req.body?.breakOp === 'end') {
        title = `${clientName} is back early`;
        body = 'Ended their break today and is training again.';
      } else {
        title = coachBreakTitle(clientName, normalizeBreak(latest));
        body = latest.note;
      }
      url = `/?viewClient=${clientUserId}`;
    } else if (event === 'session_reminder') {
      targetUserId = clientUserId;
      const left = Number.isFinite(sessionsLeft) ? sessionsLeft : null;
      title = await getCoachDisplayName(client?.coach_id);
      body = left != null
        ? `${left} session${left === 1 ? '' : 's'} left — talk to your coach about renewing`
        : 'Session package running low — talk to your coach about renewing';
      url = '/?tab=home';
    } else if (event === 'renewal_reminder') {
      // Coach-triggered from the Client Payments renewal row's "Gentle
      // reminder (no QR)" action (2026-09-11) — the phone-notification half
      // of that reminder; the WhatsApp message is sent client-side alongside
      // this call. message carries the same kind wording shown in WhatsApp
      // so the two don't say different things.
      if (!message || !message.trim()) return res.status(400).json({ error: 'message is required for renewal_reminder.' });
      targetUserId = clientUserId;
      title = await getCoachDisplayName(client?.coach_id);
      body = message.trim();
      url = '/?tab=home';
    } else if (event === 'client_disconnected') {
      if (!oldCoachId) return res.status(200).json({ success: true, message: 'No coach to notify.' });
      targetUserId = oldCoachId;
      title = clientName;
      body = 'Package ended — moved to unattached clients';
      // No longer this coach's client, so their profile won't open — land
      // on the coach's own client list instead.
      url = '/';
    } else if (event === 'client_connected') {
      // Fired right after connectClientToCoach's link transaction commits
      // (databaseService.connectClientToCoach, 2026-09-16 — previously only
      // one of the two ConnectCoachModal mounts fired it) — covers both a
      // brand-new client attaching via invite code AND an existing client
      // reattaching/renewing with the same coach on a fresh code (isNew
      // false). getClientRow reads the `clients` table, which the link
      // transaction has already committed to by the time this fires, so
      // client.coach_id here is already the NEW coach.
      //
      // Push AND email: push only reaches coaches who enabled the bell, so
      // the email is what actually closes the "did my invite work?" loop for
      // most coaches. The durable in-app copy (public.notifications) is
      // written by the RPC itself, not here.
      if (!client?.coach_id) return res.status(200).json({ success: true, message: 'Client has no coach; nothing to send.' });
      targetUserId = client.coach_id;
      const firstTime = isNew !== false;
      title = firstTime ? '🎉 New client joined' : '🔗 Client reconnected';
      body = firstTime
        ? `${clientName} just joined using your invite code.`
        : `${clientName} reconnected to you with a fresh invite code.`;
      url = `/?viewClient=${clientUserId}`;

      const coachContact = await getUserContact(client.coach_id);
      const [pushResult, emailResult] = await Promise.all([
        senderFor().then((sender) => pushToUser(targetUserId, title, body, event, url, sender)),
        sendClientConnectedEmail({
          coachEmail: coachContact?.email,
          coachName: coachContact?.full_name,
          clientName,
          clientUserId,
          isNew: firstTime
        })
      ]);
      return res.status(200).json({ success: true, event, ...pushResult, ...emailResult });
    } else if (event === 'meal_check') {
      // Client sent a meal or typed in the meal chat (MealChatSheet). No
      // numbers or text in the push: push text is copied into notifications /
      // push_log, and the meal chat must only live in meal_checks /
      // meal_messages, which clear at 12 AM India time.
      body = mealKind === 'message' ? 'Messaged you in Meal chat.' : 'Sent you a meal. Open it before 12 AM.';
      if (!client?.coach_id) {
        // No coach: the Fitengineers team answers (every super-admin).
        const adminIds = await getSuperAdminUserIds();
        let sent = 0, failed = 0;
        const sender = await senderFor();
        for (const adminId of adminIds) {
          const r = await pushToUser(adminId, `${clientName} · Meal chat`, body, event, `/?viewClient=${clientUserId}&mealCheck=1`, sender);
          sent += r.sent; failed += r.failed;
        }
        return res.status(200).json({ success: true, event, sent, failed, matched: adminIds.length });
      }
      targetUserId = client.coach_id;
      title = clientName;
      url = `/?viewClient=${clientUserId}&mealCheck=1`;
    } else if (event === 'meal_check_reply') {
      // Coach / team replied in the meal chat. The text sits in
      // meal_messages (cleared at 12 AM), so it isn't copied into push_log.
      targetUserId = clientUserId;
      title = `${client?.coach_id ? await getCoachDisplayName(client.coach_id) : 'Fitengineers team'} · Meal chat`;
      body = 'Replied about your meals. Tap to read.';
      url = '/?tab=profile&openMealCheck=1';
    } else if (event === 'plan_assigned') {
      targetUserId = clientUserId;
      title = await getCoachDisplayName(client?.coach_id);
      body = planName ? `Sent you a new plan: "${planName}"` : 'Sent you a new workout plan';
      url = '/?tab=workouts';
    } else if (event === 'session_handed_over') {
      // Coach had to leave mid Live Log and handed the session over (see
      // TrainerDashboard.jsx's handleHandOverLiveSession). It opens as the
      // client's own in-progress workout.
      targetUserId = clientUserId;
      title = await getCoachDisplayName(client?.coach_id);
      body = planName ? `Your coach sent you the rest of "${planName}". Finish it in the app.` : "Your coach sent you the rest of today's workout. Finish it in the app.";
      url = '/?tab=workouts';
    } else if (event === 'measurement_reminder_manual') {
      // Coach-triggered version of the automated 15-day sweep's client push
      // (runMeasurementReminderSweep) — same message/deep-link, but fired on
      // demand from the "Send Measurement Reminder" button on a client's
      // profile (TrainerDashboard.jsx) instead of waiting for the cron.
      targetUserId = clientUserId;
      title = '📏 Time for a Measurement Update';
      body = `${await getCoachDisplayName(client?.coach_id)} would like you to log fresh measurements — take a couple minutes to update your progress.`;
      url = '/?openMeasurements=1';
    } else if (event === 'new_client_signup') {
      // Fired once per account from api/complete-onboarding.js (that endpoint
      // only ever runs for a client who hasn't finished the one-time wizard
      // yet, so every call here really is a brand-new client) — lets the
      // super-admin see growth happen live instead of checking the dashboard.
      const adminId = await getSuperAdminUserId();
      if (!adminId) return res.status(200).json({ success: true, message: 'Super-admin has no account; nothing to send.' });
      targetUserId = adminId;
      title = '🎉 New client joined';
      body = `${clientName} just signed up on Fitengineers.`;
      url = `/?viewClient=${clientUserId}`;
    } else if (event === 'founder_message') {
      // Founder wrote this client a personal message from Super-Admin (the
      // row is already saved by send_founder_message; this is the push).
      // Only the super-admin passes authorizeNotify for this event.
      if (!message || !message.trim()) return res.status(400).json({ error: 'message is required for founder_message.' });
      targetUserId = clientUserId;
      founderId = await getSuperAdminUserId();
      const founder = await getUserContact(founderId);
      title = `${founder?.full_name || 'Fitengineers'} · Founder`;
      body = message.trim();
      // The message card lives on Home.
      url = '/?tab=home';
    } else if (event === 'founder_reply') {
      // Client replied to a founder message (FounderMessageCard). Push + an
      // Inbox card in Super-Admin, one per reply (no dedupe).
      if (!message || !message.trim()) return res.status(400).json({ error: 'message is required for founder_reply.' });
      const r = await alertSuperAdmin({
        supabaseUrl,
        serviceKey,
        type: 'founder_reply',
        actorUserId: clientUserId,
        title: `💬 ${clientName === 'Your client' ? 'A client' : clientName} replied`,
        body: message.trim().slice(0, 500),
        url: `/?viewClient=${clientUserId}`,
        payload: { client_name: client?.full_name || null },
        dedupe: false,
        fromPerson: true
      });
      return res.status(200).json({ success: true, event, ...r });
    } else if (event === 'custom_exercise_created') {
      // Fired from databaseService.createCustomExercise right after a coach
      // or client saves a new custom exercise from the Add Exercise
      // picker's "Create" row — fans out to every role='super-admin'
      // account, each getting its own push_log row via pushToUser below.
      const adminIds = await getSuperAdminUserIds();
      if (adminIds.length === 0) return res.status(200).json({ success: true, message: 'No super-admin accounts; nothing to send.' });
      title = '🏷️ New custom exercise';
      body = `${creatorName || (creatorRole === 'coach' ? 'A coach' : 'A client')} created "${exerciseName || 'a new exercise'}"${creatorRole === 'coach' ? ` for ${clientName}` : ''}.`;
      let sent = 0, failed = 0;
      const sender = await senderFor();
      for (const adminId of adminIds) {
        const r = await pushToUser(adminId, title, body, event, `/?viewClient=${clientUserId}`, sender);
        sent += r.sent; failed += r.failed;
      }
      return res.status(200).json({ success: true, event, sent, failed, matched: adminIds.length });
    } else {
      return res.status(400).json({ error: `Unknown event "${event}".` });
    }

    // The phone retries a "started"/"completed" alert it got no answer for
    // (src/utils/pushNotify.js) — if an earlier try did get through, don't
    // buzz the coach twice.
    if (RETRIED_EVENTS.has(event) && await sentRecently(supabase, { event, targetUserId, title, body })) {
      return res.status(200).json({ success: true, event, duplicate: true });
    }
    const result = await pushToUser(targetUserId, title, body, event, url, await senderFor());
    return res.status(200).json({ success: true, event, ...result });
  } catch (error) {
    console.error('notify-user error:', error);
    return res.status(500).json({ error: 'Notification failed.', details: error.message });
  }
}

// ════════════════════════════════════════════════════════════════════════
// ─── subscribe.js (action=subscribe, POST or DELETE) ───
// ════════════════════════════════════════════════════════════════════════

async function handleSubscribe(req, res) {
  if (req.method === 'DELETE') {
    const { endpoint } = req.body || {};
    if (!endpoint) return res.status(400).json({ error: 'endpoint is required.' });
    try {
      const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
      if (error) throw error;
      return res.status(200).json({ success: true });
    } catch (error) {
      console.error('Push Subscription Removal Error:', error);
      return res.status(500).json({ error: 'Failed to unsubscribe.', details: error.message });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Please use POST or DELETE.' });
  }

  const { userName, subscription, userId } = req.body;

  if (!userName || !subscription) {
    return res.status(400).json({ error: 'userName and subscription parameters are required.' });
  }

  const looksLikeUuid = typeof userId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
  const validUserId = looksLikeUuid ? await resolveOwnVerifiedUserId(req, userId) : null;

  try {
    const endpoint = subscription.endpoint;

    const fields = { user_name: userName, endpoint, subscription };
    if (validUserId) fields.user_id = validUserId;

    const { error: insertError } = await supabase
      .from('push_subscriptions')
      .insert(fields);

    if (insertError) {
      if (insertError.message?.includes('does not exist')) {
        return res.status(500).json({
          error: 'Supabase push_subscriptions table does not exist. Please create the table in your Supabase SQL Editor.',
          sql: `
            CREATE TABLE IF NOT EXISTS push_subscriptions (
              id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
              user_name TEXT NOT NULL,
              endpoint TEXT NOT NULL UNIQUE,
              subscription JSONB NOT NULL,
              created_at TIMESTAMPTZ DEFAULT now()
            );
          `
        });
      }

      if (insertError.code === '23505') {
        const { error: updateError } = await supabase
          .from('push_subscriptions')
          .update(fields)
          .eq('endpoint', endpoint);
        if (updateError) throw updateError;
      } else {
        throw insertError;
      }
    }

    return res.status(200).json({ success: true, message: 'Push subscription registered successfully.' });
  } catch (error) {
    console.error('Push Subscription Registration Error:', error);
    return res.status(500).json({ error: 'Failed to register subscription.', details: error.message });
  }
}

// ════════════════════════════════════════════════════════════════════════
// ─── test-nudge.js (action=test-nudge) ───
// ════════════════════════════════════════════════════════════════════════

async function handleTestNudge(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Please use POST.' });
  }

  const { subscription, userName } = req.body;

  if (!subscription) {
    return res.status(400).json({ error: 'subscription parameter is required.' });
  }

  try {
    const title = "Fitengineers Test Nudge 🥗";
    const body = `Hey ${userName || 'Warrior'}! This is a test push notification. If you received this, your mobile push pipeline is 100% active and working in the background! 💪`;

    const payload = JSON.stringify({
      title,
      body,
      icon: '/logo.png',
      vibrate: [300, 100, 300, 100, 300]
    });

    await sendPush(subscription, payload);

    return res.status(200).json({ success: true, message: 'Test notification sent successfully.' });
  } catch (error) {
    console.error('Test Push Notification Error:', error);
    return res.status(500).json({ error: 'Failed to send test push notification.', details: error.message });
  }
}

// ════════════════════════════════════════════════════════════════════════
// ─── dispatch ───
// ════════════════════════════════════════════════════════════════════════

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const action = req.query?.action;
  if (action === 'notify-user') return handleNotifyUser(req, res);
  if (action === 'subscribe') return handleSubscribe(req, res);
  if (action === 'test-nudge') return handleTestNudge(req, res);

  // No action = original send-nudges.js default export (hourly cycle, or
  // the job=inactivity sweep) — this is what vercel.json's cron entries hit.
  return handleSendNudges(req, res);
}
