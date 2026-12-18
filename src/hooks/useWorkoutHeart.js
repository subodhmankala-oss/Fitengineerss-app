import { useEffect, useState } from 'react';
import databaseService from '../services/databaseService';

// The heart-rate summaries (workout_heart rows that have one) of the workouts
// saved on `date`, newest first. [] until loaded, on failure, or when the
// watch gave nothing for that day. `forUserId`: a coach reading their client's
// rows (RLS allows it); leave out for the signed-in person's own.
export function useWorkoutHeart(date, forUserId = null) {
  const [state, setState] = useState({ key: null, rows: [] });
  const key = date ? `${forUserId || 'me'}|${date}` : null;
  useEffect(() => {
    if (!date) return undefined;
    let cancelled = false;
    (forUserId ? Promise.resolve(forUserId) : databaseService.resolveUserId())
      .then((userId) => (userId ? databaseService.getWorkoutHeart(userId, date) : null))
      .then((rows) => {
        if (cancelled) return;
        setState({ key, rows: (rows || []).filter((r) => r.log_date === date && r.hr) });
      })
      .catch(() => { /* heart rate is a bonus */ });
    return () => { cancelled = true; };
  }, [date, forUserId, key]);
  // Rows for another day (or client) are never shown while the new one loads.
  return state.key === key ? state.rows : [];
}
