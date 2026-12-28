import { useState, useEffect, useMemo } from 'react';
import databaseService from '../services/databaseService';
import { getLocalDateString, shiftLocalDateString } from '../utils/dateUtils';
import { GLANCE_LOOKBACK_DAYS, trainedDatesByClient, clientGlance } from '../utils/clientWeekGlance';
import { summarizeRecentSessions } from '../utils/quietClients';

const SAVED_KEY = 'coachWeekGlance';
// A failed load tries again after these waits (weak signal, timeout).
const RETRY_DELAYS_MS = [2000, 6000];

// Only today's save counts: an older one could turn a client red ("9 days
// since last workout") who has trained since.
function readSaved(idsKey) {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_KEY));
    if (!idsKey || saved?.key !== idsKey || saved.today !== getLocalDateString()) return null;
    const dates = {};
    Object.entries(saved.dates).forEach(([id, list]) => { dates[id] = new Set(list); });
    return { ...saved, dates, recaps: saved.recaps || {} };
  } catch { return null; }
}

function writeSaved(result) {
  try {
    const dates = {};
    Object.entries(result.dates).forEach(([id, set]) => { dates[id] = [...set]; });
    localStorage.setItem(SAVED_KEY, JSON.stringify({ ...result, dates }));
  } catch { /* storage full or blocked: just loads again next time */ }
}

// Coach client list: fetches the last GLANCE_LOOKBACK_DAYS of workout_logs
// for these clients and returns
//   { glances: { [id]: clientGlance } | null while loading, recaps }.
// A result is only used for the exact client list it was fetched for: the
// list first renders empty, and reusing that empty result for the real
// clients made everyone "30+ days since last workout" until the fetch landed.
// A failed fetch shows no glance at all — never "no workouts" (all red).
// The last good result stays on screen while a fresh one loads, and is saved on
// this device for the day, so coming back to the list (another tab, a reload)
// shows the days at once instead of the loading dots.
// recaps feed the WhatsApp check-in text (same as CoachQuietClients).
// breaksByClient: { [client id]: breaks } ("Taking a break"), optional.
export function useClientWeekGlance(clients, breaksByClient = null) {
  const [fetched, setFetched] = useState(null); // { key, today, now, dates, recaps } | { key, failed }
  const idsKey = clients.map(c => c.id).sort().join(',');
  const saved = useMemo(() => readSaved(idsKey), [idsKey]);
  useEffect(() => {
    // No clients to show (list still loading, or another tab is open): keep
    // the last result for when they're back.
    if (!idsKey) return undefined;
    let cancelled = false;
    // A failed refresh keeps the good result already on screen.
    let retryTimer = null;
    const fail = (attempt) => {
      if (cancelled) return;
      setFetched(prev => (prev?.key === idsKey ? prev : { key: idsKey, failed: true }));
      if (attempt < RETRY_DELAYS_MS.length) retryTimer = setTimeout(() => load(attempt + 1), RETRY_DELAYS_MS[attempt]);
    };
    const since = shiftLocalDateString(getLocalDateString(), -(GLANCE_LOOKBACK_DAYS - 1));
    const load = (attempt) => databaseService.getRecentWorkoutRowsForClients(idsKey.split(','), since)
      .then(rows => {
        if (cancelled) return;
        if (rows === null) { fail(attempt); return; }
        const result = {
          key: idsKey,
          today: getLocalDateString(),
          now: Date.now(),
          dates: trainedDatesByClient(rows || []),
          recaps: summarizeRecentSessions(rows || []),
        };
        setFetched(result);
        writeSaved(result);
      })
      .catch(() => fail(attempt));
    load(0);
    return () => { cancelled = true; clearTimeout(retryTimer); };
  }, [idsKey]);

  if (!idsKey) return { glances: {}, recaps: {} };
  const current = fetched?.key === idsKey ? fetched : null;
  const result = current && !current.failed ? current : saved || current;
  // Still loading this client list, with nothing saved from today.
  if (!result) return { glances: null, recaps: {} };
  // Fetch failed: no glance per client (rows show no dots), nobody "needs you".
  if (result.failed) return { glances: {}, recaps: {} };
  // One cheap pass per client, so recomputed per render — keeps paused /
  // joined changes on the client objects current without refetching.
  const glances = {};
  clients.forEach(c => { glances[c.id] = clientGlance(c, result.dates[c.id], result.today, result.now, breaksByClient?.[c.id] || []); });
  return { glances, recaps: result.recaps };
}
