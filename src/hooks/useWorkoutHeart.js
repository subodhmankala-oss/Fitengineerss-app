import { useEffect, useState } from 'react';
import databaseService from '../services/databaseService';

// The heart-rate summaries (workout_heart rows that have one) of the workouts
// saved on `date`, newest first. [] until loaded, on failure, or when the
// watch gave nothing for that day.
export function useWorkoutHeart(date) {
  const [state, setState] = useState({ date: null, rows: [] });
  useEffect(() => {
    if (!date) return undefined;
    let cancelled = false;
    databaseService.resolveUserId()
      .then((userId) => (userId ? databaseService.getWorkoutHeart(userId, date) : null))
      .then((rows) => {
        if (cancelled) return;
        setState({ date, rows: (rows || []).filter((r) => r.log_date === date && r.hr) });
      })
      .catch(() => { /* heart rate is a bonus */ });
    return () => { cancelled = true; };
  }, [date]);
  // Rows for another day are never shown while the new day loads.
  return state.date === date ? state.rows : [];
}
