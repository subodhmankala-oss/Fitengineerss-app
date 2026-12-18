import { useEffect } from 'react';
import databaseService from '../services/databaseService';
import { healthSupported, isHealthConnected, readSteps, readWatchSeen, readSessionStats, toDailyRows, syncDue, lastSyncMs, markSynced } from '../native/health';
import { pickWatchStats } from '../utils/watchCalories';
import { sessionsNeedingWatch, CATCH_UP_DAYS } from '../utils/healthCatchUp';
import { getLocalDateString } from '../utils/dateUtils';

// Workouts saved without the watch's numbers (a coach logged them live, or the
// watch had not synced at Save) get them now, from this phone's Health.
async function catchUpWorkouts(userId, isCancelled) {
  const since = getLocalDateString(new Date(Date.now() - (CATCH_UP_DAYS + 1) * 24 * 3600 * 1000));
  const rows = await databaseService.getRecentWorkoutRowsForHealth(userId, since);
  for (const s of sessionsNeedingWatch(rows)) {
    if (isCancelled()) return;
    try {
      const raw = await readSessionStats(Date.parse(s.startedAt), Date.parse(s.endedAt));
      const picked = pickWatchStats(raw, s.kcal);
      if (picked) {
        await databaseService.applyWatchStats({
          userId, logDate: s.logDate, sessionId: s.sessionId, createdAt: s.createdAt,
          kcal: picked.kcal, avgHr: picked.avgHr, maxHr: picked.maxHr,
        });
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
