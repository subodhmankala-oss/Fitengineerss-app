import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import databaseService from '../services/databaseService';
import { notifyEvent } from '../utils/pushNotify';
import { OIL_LEVELS } from '../utils/mealCheck';
import { BowlIcon, BulbIcon, ClockIcon, CloseIcon, MealTotals } from './MealCheckParts';
import './MealCheckSheet.css';

const QUICK_REPLIES = ['Good plate', 'Add more protein', 'Less rice next time', 'Less oil'];

const timeOf = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

// Coach side of a meal check. Opening it starts the server's 1-hour clock
// (op=open); closing it deletes the meal checks for good (op=clear) — also
// when the coach leaves the page with it open (pagehide). The 1-hour /
// 24-hour cleanup job catches anything a lost connection misses.
export default function MealCheckCoachSheet({ clientId, clientName, checks, onClose }) {
  const [replied, setReplied] = useState(() => new Set());
  const [replyError, setReplyError] = useState('');
  // The cards shown are the ones that were waiting when the sheet opened.
  const [shown] = useState(() => checks);
  const ids = useRef(shown.map(c => c.id));
  const cleared = useRef(false);
  const clearTimer = useRef(null);
  // The last review request — the close-time clear waits for it, so a fast
  // close can't delete a meal check before its review lands.
  const pendingReview = useRef(Promise.resolve());

  useEffect(() => {
    // StrictMode (dev) unmounts and remounts once: a clear scheduled by that
    // fake unmount is cancelled here so the meal check isn't deleted on open.
    if (clearTimer.current) { clearTimeout(clearTimer.current); clearTimer.current = null; }
    const list = ids.current;
    const clear = () => {
      if (cleared.current || list.length === 0) return;
      cleared.current = true;
      pendingReview.current
        .catch(() => {})
        .then(() => databaseService.mealCheck('clear', { ids: list }))
        .catch(() => { /* cleanup job deletes it */ });
    };
    if (list.length && !cleared.current) databaseService.mealCheck('open', { ids: list }).catch(() => {});
    window.addEventListener('pagehide', clear);
    return () => {
      window.removeEventListener('pagehide', clear);
      clearTimer.current = setTimeout(clear, 0);
    };
  }, []);

  const close = () => onClose(ids.current);

  // A reply is the coach's review: saved on these meal checks (they now
  // wait in the client's Meal check instead of being deleted on close), and
  // a push points the client there. Tapping a second reply adds to the first.
  const reply = (text) => {
    if (replied.has(text) || ids.current.length === 0) return;
    const next = new Set(replied).add(text);
    setReplied(next);
    setReplyError('');
    pendingReview.current = databaseService.mealCheck('review', { ids: ids.current, text: [...next].join('. ') });
    pendingReview.current
      .then(() => notifyEvent('meal_check_reply', { clientUserId: clientId, message: text }))
      .catch(() => {
        setReplied(prev => { const s = new Set(prev); s.delete(text); return s; });
        setReplyError('Could not send that. Try again.');
      });
  };

  const first = (clientName || 'Client').trim().split(/\s+/)[0];

  return createPortal(
    <div className="mc-backdrop" onClick={close}>
      <div className="mc-sheet" role="dialog" aria-modal="true" aria-labelledby="mcc-title" onClick={e => e.stopPropagation()}>
        <div className="mc-grip" />
        <div className="mc-head">
          <span className="mc-head-icon"><BowlIcon size={20} /></span>
          <div className="mc-head-text">
            <h3 id="mcc-title" className="mc-title">{first}&apos;s meal check{shown.length > 1 ? `s · ${shown.length}` : ''}</h3>
            <p className="mc-sub">Photo-based estimate · nothing is saved</p>
          </div>
          <button type="button" className="mc-close" onClick={close} aria-label="Close meal check"><CloseIcon /></button>
        </div>

        <div className="mc-body">
          <div className="mc-warn"><ClockIcon /> {replied.size > 0
            ? `Your reply waits in ${first}'s Meal check until they read it`
            : 'Meal checks disappear when you close this. Reply to send them back'}</div>
          {shown.length === 0 && <div className="mc-empty">No meal checks waiting.</div>}
          {shown.map(c => (
            <div key={c.id} className="mc-card">
              <div className="mc-meal-head"><BowlIcon size={14} /> {c.mealLabel} · {timeOf(c.createdAt)}</div>
              <MealTotals totals={c.totals} compact />
              <div className="mc-meal-items">
                {c.items.map(it => [it.name, it.amount].filter(Boolean).join(' ')).join(' · ')}
                {c.oil && c.oil !== 'normal' ? ` · Oil ${OIL_LEVELS.find(o => o.key === c.oil)?.label.toLowerCase()}` : ''}
              </div>
              {c.tip && <div className="mc-meal-tip"><BulbIcon size={15} /><span>App tip: {c.tip}</span></div>}
            </div>
          ))}
          {shown.length > 0 && (
            <>
              <div className="mc-label">Review for {first}</div>
              <div className="mc-replies">
                {QUICK_REPLIES.map(t => (
                  <button
                    key={t}
                    type="button"
                    className={`mc-reply${replied.has(t) ? ' sent' : ''}`}
                    onClick={() => reply(t)}
                    disabled={replied.has(t)}
                  >
                    {replied.has(t) ? `Sent: ${t}` : t}
                  </button>
                ))}
              </div>
              {replyError && <div className="mc-error" role="alert">{replyError}</div>}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
