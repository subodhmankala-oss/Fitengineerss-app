import { useEffect } from 'react';
import databaseService from '../services/databaseService';
import { healthSupported, isHealthConnected, readSteps, readWatchSeen, toDailyRows, syncDue, lastSyncMs, markSynced } from '../native/health';

// Keeps the client's daily steps up to date in the database while the iPhone
// app is open: once on start, then whenever the app comes back to the front
// (at most every 10 minutes). Does nothing on the website, on Android, or
// until the client has turned Health on in Profile → Health.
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
