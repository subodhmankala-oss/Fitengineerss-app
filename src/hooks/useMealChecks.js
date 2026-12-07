import { useCallback, useEffect, useState } from 'react';
import databaseService from '../services/databaseService';
import { isMealCheckLive } from '../utils/mealCheck';

// Same pace as the "Training now" pulse (useLiveClientIds).
export const MEAL_POLL_MS = 60 * 1000;

// What's waiting for this coach in the meal chat (api/_mealCheck.js
// op=list): meals not opened yet + client messages not read yet, today only.
// The super-admin also gets clients without a coach (team: true). Held in
// memory only, refreshed every minute while the page is visible. Pass null
// to switch it off. removeFor(clientId) drops a client's rows once the
// coach has opened their chat (the server marks them read at the same time).
export function useMealChecks(coachId) {
  const [rows, setRows] = useState([]);
  const [names, setNames] = useState({});
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!coachId) return undefined;
    let cancelled = false;
    const load = () => {
      if (document.visibilityState === 'hidden') return;
      databaseService.mealCheck('list').then(res => {
        if (cancelled) return;
        setRows(waitingRows(res));
        setNames(res?.names && typeof res.names === 'object' ? res.names : {});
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

  const removeFor = useCallback((clientId) => {
    setRows(prev => prev.filter(r => r.clientId !== clientId));
  }, []);
  const refresh = useCallback(() => setTick(t => t + 1), []);

  const live = coachId ? rows.filter(r => isMealCheckLive(r)) : EMPTY;
  return { mealChecks: live, mealNames: names, removeMealChecksFor: removeFor, refreshMealChecks: refresh };
}

const EMPTY = [];

// op=list → one list: { id, clientId, team, kind: 'meal' | 'message', createdAt, ... }.
export function waitingRows(res) {
  const meals = Array.isArray(res?.mealChecks) ? res.mealChecks : [];
  const messages = Array.isArray(res?.messages) ? res.messages : [];
  return [
    ...meals.map(m => ({ ...m, kind: 'meal' })),
    ...messages.map(m => ({ ...m, kind: 'message' })),
  ];
}

// clientId → { count, meals, messages, latest, latestMeal, team } for the
// client list pill and the bell.
export function mealChecksByClient(rows) {
  const map = {};
  for (const r of rows) {
    const cur = map[r.clientId] || (map[r.clientId] = { count: 0, meals: 0, messages: 0, latest: null, latestMeal: null, team: false });
    cur.count += 1;
    if (r.kind === 'meal') {
      cur.meals += 1;
      if (!cur.latestMeal || Date.parse(r.createdAt) > Date.parse(cur.latestMeal.createdAt)) cur.latestMeal = r;
    } else cur.messages += 1;
    if (r.team) cur.team = true;
    if (!cur.latest || Date.parse(r.createdAt) > Date.parse(cur.latest.createdAt)) cur.latest = r;
  }
  return map;
}

// Bell / pill wording — no message text, just what's waiting.
export function mealWaitingText({ meals, messages, latestMeal }) {
  const parts = [];
  if (meals) parts.push(meals > 1 ? `${meals} meals` : `${latestMeal?.mealLabel || 'a meal'} · ${latestMeal?.totals?.kcal ?? '?'} kcal`);
  if (messages) parts.push(messages > 1 ? `${messages} messages` : '1 message');
  return parts.join(' · ');
}
