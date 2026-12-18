import { useEffect, useState } from 'react';
import { connectHealth, readSteps, isHealthConnected, setHealthConnected } from '../native/health';

// Profile → Health (iPhone app only). Asks Apple Health for steps; calories
// and heart rate from a watch come with the next step. Apple never says
// whether access was refused, so "no steps" gets a hint, not an error.
export default function ClientHealthSection({ email }) {
  const [connected, setConnected] = useState(() => isHealthConnected(email));
  const [steps, setSteps] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!connected) return undefined;
    let cancelled = false;
    readSteps(1).then((days) => { if (!cancelled) setSteps(days.at(-1)?.steps ?? 0); }).catch(() => { if (!cancelled) setSteps(null); });
    return () => { cancelled = true; };
  }, [connected]);

  const connect = async () => {
    setBusy(true);
    try {
      const done = await connectHealth();
      if (done) {
        setHealthConnected(email, true);
        setConnected(true);
        window.dispatchEvent(new Event('health-connected'));
      }
    } finally { setBusy(false); }
  };
  const disconnect = () => { setHealthConnected(email, false); setConnected(false); setSteps(null); };

  return (
    <>
      <div className="cp-form-section-label">Apple Health</div>
      <div className="cp-form-card">
        <div className="cp-field cp-field--last" style={{ paddingTop: 18, paddingBottom: 18 }}>
          <div>
            <div className="cp-field-label" style={{ marginBottom: 4 }}>Steps from your iPhone or watch</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {!connected
                ? 'Show your daily steps in Fitengineers. Your coach can see them too.'
                : steps == null
                  ? 'Connected.'
                  : steps > 0
                    ? `Connected · ${steps.toLocaleString()} steps today`
                    : 'Connected · no steps yet today'}
            </div>
          </div>
          <button
            className={`cp-notif-toggle${connected ? ' cp-notif-toggle--on' : ''}`}
            onClick={connected ? disconnect : connect}
            disabled={busy}
          >
            {connected ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>
      <p className="cp-notif-hint">
        Fitengineers only reads steps, calories burned and heart rate. It never writes anything to Apple Health.
        {connected && steps === 0 ? ' If you see no steps, open the Settings app → Health → Data Access & Devices → Fitengineers and allow Steps.' : ''}
        {connected ? ' To stop sharing completely, turn it off there too.' : ''}
      </p>
    </>
  );
}
