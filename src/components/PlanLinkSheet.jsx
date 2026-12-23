import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import databaseService from '../services/databaseService';
import { setsLabel } from '../utils/coachPlanSplit';
import { openWorkoutName, queuePlanStart } from '../utils/planLink';
import { PlayIcon } from './TimerIcons';
import './WorkoutShareLinkSheet.css';
import './PlanLinkSheet.css';

/**
 * What the coach's WhatsApp plan link (?openPlan=<id>) opens for the client:
 * the workout and one Start button. `onStart` runs once the plan is queued
 * for the logger; `onOpenWorkout` goes to a workout that is already running.
 */
export default function PlanLinkSheet({ planId, onStart, onOpenWorkout, onClose }) {
  const [plan, setPlan] = useState(undefined); // undefined: loading, null: not found
  const [tries, setTries] = useState(0);
  const [error, setError] = useState('');
  const [openName] = useState(openWorkoutName);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const userId = localStorage.getItem('userId') || await databaseService.resolveUserId();
      const plans = await databaseService.getWorkoutPlansForUser(userId);
      if (!cancelled) setPlan((plans || []).find(p => p.id === planId) || null);
    })().catch(() => { if (!cancelled) setPlan(null); });
    return () => { cancelled = true; };
  }, [planId, tries]);

  const exercises = (plan?.exercises || []).filter(ex => ex?.name);
  const start = () => {
    try { queuePlanStart(plan); } catch {
      setError('Could not start it from here. Open the Workout tab and pick it there.');
      return;
    }
    onStart();
  };

  return createPortal(
    <div className="wsl-backdrop" onClick={onClose}>
      <div className="wsl-sheet pls-sheet" role="dialog" aria-modal="true" aria-labelledby="pls-title" onClick={e => e.stopPropagation()}>
        <div className="pls-head">
          <div>
            <p className="pls-from">From your coach</p>
            <h3 id="pls-title" className="wsl-title">{plan ? plan.planName : plan === null ? 'Workout not found' : 'Opening your workout…'}</h3>
          </div>
          <button type="button" className="pls-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        {plan === null && (
          <>
            <p className="pls-text">Your coach may have removed it, it may be for another account, or the internet dropped. Check you’re signed in to the account your coach uses for you.</p>
            <button type="button" className="pls-start" onClick={() => { setPlan(undefined); setTries(n => n + 1); }}>Try again</button>
          </>
        )}

        {plan && (
          <>
            <ol className="pls-list">
              {exercises.map((ex, i) => (
                <li key={`${ex.name}-${i}`}><span>{ex.name}</span><b>{setsLabel(ex)}</b></li>
              ))}
            </ol>
            {exercises.length === 0 && <p className="pls-text">This plan has no exercises yet. Ask your coach to add some.</p>}
            {openName !== null ? (
              <>
                <p className="pls-text">You already have {openName ? `“${openName}”` : 'a workout'} in progress. Finish it first, then open this link again.</p>
                <button type="button" className="pls-start" onClick={onOpenWorkout}>Go to my workout</button>
              </>
            ) : exercises.length > 0 && (
              <button type="button" className="pls-start" onClick={start}><PlayIcon size={16} />Start workout</button>
            )}
            {error && <p className="wsl-note err" role="alert">{error}</p>}
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
