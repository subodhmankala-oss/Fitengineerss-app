import { useCallback, useEffect, useState } from 'react';
import databaseService from '../services/databaseService';
import { isMealCheckLive } from '../utils/mealCheck';

// Same pace as the "Training now" pulse (useLiveClientIds).
export const MEAL_POLL_MS = 60 * 1000;

// The coach's waiting meal checks (api/_mealCheck.js op=list), refreshed
// every minute while the page is visible. Held in memory only. Pass null to
// switch it off. remove(ids) drops rows locally once the coach has closed
// them (the server deletes them at the same time).
export function useMealChecks(coachId) {
  const [rows, setRows] = useState([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!coachId) return undefined;
    let cancelled = false;
    const load = () => {
      if (document.visibilityState === 'hidden') return;
      databaseService.mealCheck('list').then(res => {
        if (!cancelled) setRows(Array.isArray(res?.mealChecks) ? res.mealChecks : []);
      }).catch(() => { /* keep what we had */ });
    };
    load();
    const timer = setInterval(load, MEAL_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [coachId, tick]);

  const remove = useCallback((ids) => {
    const gone = new Set(ids);
    setRows(prev => prev.filter(r => !gone.has(r.id)));
  }, []);
  const refresh = useCallback(() => setTick(t => t + 1), []);

  const live = coachId ? rows.filter(r => isMealCheckLive(r)) : EMPTY;
  return { mealChecks: live, removeMealChecks: remove, refreshMealChecks: refresh };
}

const EMPTY = [];

// clientId → { count, latest } for the client list badge.
export function mealChecksByClient(rows) {
  const map = {};
  for (const r of rows) {
    const cur = map[r.clientId];
    if (!cur) map[r.clientId] = { count: 1, latest: r };
    else {
      cur.count += 1;
      if (Date.parse(r.createdAt) > Date.parse(cur.latest.createdAt)) cur.latest = r;
    }
  }
  return map;
}
