import { useState, useEffect } from 'react';
import databaseService from '../services/databaseService';

// How often the coach's client list re-checks who is training. A session
// lasts ~an hour, so a minute's lag on the pulse starting/stopping is fine.
export const LIVE_POLL_MS = 60 * 1000;

const sameSessions = (a, b) => a.size === b.size
  && [...b].every(([id, s]) => a.has(id) && a.get(id).planName === s.planName && a.get(id).doneSets === s.doneSets);

// Clients training right now (see api/_liveClients.js), as a Map of client
// id → { planName, doneSets } — .has / .size work as they did on the old Set.
// Refreshed every LIVE_POLL_MS while the page is visible and straight away
// when the coach comes back to it. Pass null to switch it off (empty).
export function useLiveClientIds(coachId) {
  const [live, setLive] = useState(() => new Map());

  useEffect(() => {
    if (!coachId) return undefined;
    let cancelled = false;
    const load = () => {
      if (document.visibilityState === 'hidden') return;
      databaseService.getCoachLiveClients(coachId).then(list => {
        if (cancelled) return;
        setLive(prev => {
          const next = new Map(list.map(s => [s.userId, { planName: s.planName || null, doneSets: Number(s.doneSets) || 0 }]));
          // Nothing changed → keep the old Map so the list doesn't re-render.
          return sameSessions(prev, next) ? prev : next;
        });
      });
    };
    load();
    const timer = setInterval(load, LIVE_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [coachId]);

  return coachId ? live : EMPTY;
}

const EMPTY = new Map();
