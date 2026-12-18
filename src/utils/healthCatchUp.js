// Catch-up: workouts saved without the watch's numbers (the coach logged them
// live, or the watch had not synced yet at Save) get them later, from the
// client's own phone, because only that phone can read the client's Health.
//
// rows = workout_logs rows (one per set) of the client's last few days, with
// session_id, created_at, started_at, ended_at, calories_burned,
// avg_heart_rate_bpm. Returns the sessions still worth asking Health about.
export const CATCH_UP_DAYS = 3;
const SETTLE_MS = 5 * 60 * 1000; // give the watch a few minutes to hand its readings to the phone

export function sessionsNeedingWatch(rows, now = Date.now()) {
  const sessions = new Map();
  (rows || []).forEach((r) => {
    const key = r.session_id ? `sid:${r.session_id}` : `at:${r.created_at}`;
    const s = sessions.get(key) || { key, logDate: r.log_date, sessionId: r.session_id || null, createdAt: r.created_at, startedAt: null, endedAt: null, kcal: null, measured: false };
    if (r.started_at && !s.startedAt) s.startedAt = r.started_at;
    if (r.ended_at && !s.endedAt) s.endedAt = r.ended_at;
    if (r.calories_burned != null && s.kcal == null) s.kcal = Number(r.calories_burned);
    if (r.avg_heart_rate_bpm != null) s.measured = true;
    sessions.set(key, s);
  });
  const oldest = now - CATCH_UP_DAYS * 24 * 3600 * 1000;
  return [...sessions.values()].filter((s) => {
    if (s.measured || !s.startedAt || !s.endedAt) return false;
    const start = Date.parse(s.startedAt);
    const end = Date.parse(s.endedAt);
    return Number.isFinite(start) && Number.isFinite(end) && end > start && end >= oldest && now - end >= SETTLE_MS;
  });
}

// workout_heart rows that know when each set was ticked but have no heart-rate
// summary yet (same waiting and 3-day rules as above).
export function heartRowsNeedingHr(rows, now = Date.now()) {
  const oldest = now - CATCH_UP_DAYS * 24 * 3600 * 1000;
  return (rows || []).filter((h) => {
    if (h.hr || !Array.isArray(h.set_times) || !h.set_times.length) return false;
    const start = Date.parse(h.started_at);
    const end = Date.parse(h.ended_at);
    return Number.isFinite(start) && Number.isFinite(end) && end > start && end >= oldest && now - end >= SETTLE_MS;
  });
}
