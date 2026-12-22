// "Who is training right now?" for the coach's client list (pulsing green
// today dot). A workout_drafts row alone is not enough: abandoned sessions
// sit at timer_status 'running' for weeks (checked 2026-11-18). The draft
// autosaves on every set change, so a live session keeps updated_at fresh —
// running AND saved within LIVE_WINDOW_MINUTES counts as training now.
// Both sources count: the client's own session and the coach's Live Log.
export const LIVE_WINDOW_MINUTES = 20;

export function liveSince(now = Date.now()) {
  return new Date(now - LIVE_WINDOW_MINUTES * 60 * 1000).toISOString();
}

// workout_drafts rows ({ user_id, timer_status, updated_at }) → unique
// user ids training now. Re-checks the filter the query already applied so a
// looser query (or clock skew) can't light up a stale session.
export function liveUserIds(rows, now = Date.now()) {
  const since = Date.parse(liveSince(now));
  const ids = new Set();
  (Array.isArray(rows) ? rows : []).forEach(r => {
    if (!r?.user_id || r.timer_status !== 'running') return;
    const t = Date.parse(r.updated_at || '');
    if (Number.isFinite(t) && t >= since) ids.add(r.user_id);
  });
  return [...ids];
}

// What a live client is doing, for the line under their name ("Training now ·
// Push Day · 9 sets"). Only the workout's name and a count of ticked sets
// leave the server — never the sets themselves. When both the client's own
// session and the coach's Live Log are live, the most recently saved wins.
export function liveSessions(rows, now = Date.now()) {
  const live = new Set(liveUserIds(rows, now));
  const byUser = new Map();
  (Array.isArray(rows) ? rows : []).forEach(r => {
    if (!live.has(r?.user_id) || r.timer_status !== 'running') return;
    const prev = byUser.get(r.user_id);
    if (prev && Date.parse(prev.updated_at || '') >= Date.parse(r.updated_at || '')) return;
    byUser.set(r.user_id, r);
  });
  return [...byUser.values()].map(r => ({
    userId: r.user_id,
    planName: typeof r.plan_name === 'string' && r.plan_name.trim() ? r.plan_name.trim() : null,
    doneSets: countDoneSets(r.exercises),
  }));
}

function countDoneSets(exercises) {
  let list = exercises;
  if (typeof list === 'string') { try { list = JSON.parse(list); } catch { return 0; } }
  if (!Array.isArray(list)) return 0;
  return list.reduce((n, ex) => n + (Array.isArray(ex?.sets) ? ex.sets.filter(s => s?.isCompleted).length : 0), 0);
}
