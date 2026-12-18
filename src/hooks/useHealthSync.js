import { useEffect } from 'react';
import databaseService from '../services/databaseService';
import { healthSupported, isHealthConnected, readSteps, readWatchSeen, readSessionStats, toDailyRows, syncDue, lastSyncMs, markSynced } from '../native/health';
import { pickWatchStats } from '../utils/watchCalories';
import { sessionsNeedingWatch, heartRowsNeedingHr, CATCH_UP_DAYS } from '../utils/healthCatchUp';
import { buildHeart, hrMaxFor } from '../utils/exerciseHeart';
import { getLocalDateString } from '../utils/dateUtils';

// Workouts saved without the watch's numbers (a coach logged them live, or the
// watch had not synced at Save) get them now, from this phone's Health: the
// calories and heart rate on the workout, and heart rate by exercise.
async function catchUpWorkouts(userId, isCancelled) {
  const since = getLocalDateString(new Date(Date.now() - (CATCH_UP_DAYS + 1) * 24 * 3600 * 1000));
  const [rows, heartRows] = await Promise.all([
    databaseService.getRecentWorkoutRowsForHealth(userId, since),
    databaseService.getWorkoutHeart(userId, since),
  ]);
  // One look at Health per workout, even when both the numbers and the
  // by-exercise heart rate are missing.
  const targets = new Map();
  sessionsNeedingWatch(rows).forEach((s) => targets.set(Date.parse(s.startedAt), { session: s, endedAt: s.endedAt }));
  const heartByStart = new Map((heartRows || []).map((h) => [Date.parse(h.started_at), h]));
  heartRowsNeedingHr(heartRows).forEach((h) => {
    const key = Date.parse(h.started_at);
    targets.set(key, { ...(targets.get(key) || {}), heart: h, endedAt: h.ended_at });
  });
  for (const [startMs, t] of targets) {
    if (isCancelled()) return;
    try {
      const endMs = Date.parse(t.endedAt);
      const raw = await readSessionStats(startMs, endMs);
      const picked = pickWatchStats(raw, t.session?.kcal ?? null);
      if (!picked) continue;
      if (t.session) {
        await databaseService.applyWatchStats({
          userId, logDate: t.session.logDate, sessionId: t.session.sessionId, createdAt: t.session.createdAt,
          kcal: picked.kcal, avgHr: picked.avgHr, maxHr: picked.maxHr,
        });
      }
      const heart = t.heart || heartByStart.get(startMs);
      if (heart && !heart.hr && heart.set_times?.length) {
        const hr = buildHeart({ samples: raw.samples, setTimes: heart.set_times, startMs, endMs, hrMax: hrMaxFor(localStorage.getItem('userAge')) });
        if (hr) await databaseService.saveWorkoutHeart({ user_id: userId, started_at: heart.started_at, ended_at: heart.ended_at, log_date: heart.log_date, set_times: heart.set_times, hr });
      }
    } catch { /* try again next time the app opens */ }
  }
}

// Keeps the client's daily steps up to date in the database while the iPhone
// app is open: once on start, then whenever the app comes back to the front
// (at most every 10 minutes). The same pass fills in watch numbers for recent
// workouts that lack them. Does nothing on the website, on Android, or until
// the client has turned Health on in Profile → Health.
export function useHealthSync(active, email) {
  useEffect(() => {
    if (!active || !healthSupported()) return undefined;
    let cancelled = false;
    const run = async (force = false) => {
      if (cancelled || !isHealthConnected(email)) return;
      if (!force && !syncDue(lastSyncMs())) return;
      try {
        const userId = await databaseService.resolveUserId();
        if (!userId || cancelled) return;
        const [days, watch] = await Promise.all([readSteps(7), readWatchSeen()]);
        const rows = toDailyRows(userId, days, watch);
        if (rows.length && !cancelled && await databaseService.saveDailyHealth(rows)) markSynced();
        if (!cancelled) await catchUpWorkouts(userId, () => cancelled);
      } catch { /* Health is a bonus: never bother the client */ }
    };
    run();
    const onVisible = () => { if (document.visibilityState === 'visible') run(); };
    const onNow = () => run(true);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('health-connected', onNow);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('health-connected', onNow);
    };
  }, [active, email]);
}
