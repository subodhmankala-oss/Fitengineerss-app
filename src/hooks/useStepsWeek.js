import { useEffect, useState } from 'react';
import { healthSupported, isHealthConnected, readSteps } from '../native/health';

// The last 7 days of steps, read straight from Apple Health on this phone.
// `days` stays [] on the website, on Android, or when Health isn't turned on.
export function useStepsWeek(email, enabled = true) {
  const [days, setDays] = useState([]);
  useEffect(() => {
    if (!enabled || !healthSupported() || !isHealthConnected(email)) return undefined;
    let cancelled = false;
    const load = () => readSteps(7)
      .then((d) => { if (!cancelled) setDays(d); })
      .catch(() => { /* keep what is showing */ });
    load();
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', onVisible); };
  }, [email, enabled]);
  return { days };
}
