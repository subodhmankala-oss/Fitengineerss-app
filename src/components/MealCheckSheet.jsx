import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import databaseService from '../services/databaseService';
import { notifyEvent } from '../utils/pushNotify';
import { shrinkPhoto } from '../utils/mealPhoto';
import {
  OIL_LEVELS, mealTotals, nextPortion, portionLabel, mealLabelFor, isMealCheckLive,
} from '../utils/mealCheck';
import {
  BowlIcon, CameraIcon, PhotoIcon, CloseIcon, CheckIcon, LockIcon, MealTotals, MealTip,
} from './MealCheckParts';
import './MealCheckSheet.css';

// Profile → Meal check. The client snaps a plate; the AI (Groq, free plan)
// estimates calories / protein / carbs / fat and gives one tip.
//
// Nothing is kept: the photo goes to the server, is read and dropped; the
// result lives only in this component's state and is gone when the sheet
// closes. "Send to coach" sends numbers + food names (never the photo), and
// that copy is deleted once the coach has read it (sql/meal_checks.sql).
const ago = (iso) => {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(mins)) return '';
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  return `${Math.round(mins / 60)} h ago`;
};

// Coach's reviews of meals this client sent (op=review). Shown on top of
// Meal check until the client taps Got it, which deletes them (op=seen).
function CoachReviews({ reviews, coachName, onSeen }) {
  const name = (coachName || 'Your coach').trim();
  return reviews.map(r => (
    <div key={r.id} className="mc-review">
      <div className="mc-review-head">
        <span className="mc-review-av">{name.charAt(0).toUpperCase()}</span>
        <span className="mc-review-who"><b>{name}</b><small>Coach · {ago(r.reviewedAt)}</small></span>
      </div>
      <div className="mc-review-bubble">{r.review}</div>
      <div className="mc-review-meal">
        <div className="mc-meal-head"><BowlIcon size={14} /> {r.mealLabel}</div>
        <MealTotals totals={r.totals} compact />
        {r.items.length > 0 && <div className="mc-meal-items">{r.items.map(it => it.name).join(' · ')}</div>}
      </div>
      <button type="button" className="mc-primary mc-review-ok" onClick={() => onSeen(r.id)}>
        <CheckIcon /> Got it
      </button>
    </div>
  ));
}

export default function MealCheckSheet({ onClose, coachName, hasCoach, onReviewsChange }) {
  const [stage, setStage] = useState('pick'); // pick | reading | result
  const [preview, setPreview] = useState(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null); // { items, tip }
  const [portions, setPortions] = useState({});
  const [oil, setOil] = useState('normal');
  const [sendState, setSendState] = useState('idle'); // idle | sending | sent
  const [mealLabel] = useState(() => mealLabelFor());
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  const alive = useRef(true);
  const [reviews, setReviews] = useState(null); // null until loaded
  const [reviewCoach, setReviewCoach] = useState(null);
  const shownReviews = reviews || [];

  useEffect(() => {
    alive.current = true; // StrictMode remount
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    if (!hasCoach) return;
    databaseService.mealCheck('mine').then(res => {
      if (!alive.current) return;
      const live = (res.reviews || []).filter(r => isMealCheckLive(r));
      setReviews(live);
      setReviewCoach(res.coachName || null);
    }).catch(() => { /* reviews are a bonus — the photo flow still works */ });
  }, [hasCoach]);

  // Profile's dot on the Meal check row follows what's left to read.
  const reviewCount = reviews ? reviews.length : null;
  useEffect(() => {
    if (reviewCount !== null) onReviewsChange?.(reviewCount);
  }, [reviewCount, onReviewsChange]);

  const markSeen = (id) => {
    setReviews(prev => (prev || []).filter(r => r.id !== id));
    databaseService.mealCheck('seen', { ids: [id] }).catch(() => { /* deleted within 24 h anyway */ });
  };

  const totals = useMemo(
    () => (result ? mealTotals(result.items, portions, oil) : null),
    [result, portions, oil]
  );

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setStage('reading');
    let image;
    try {
      image = await shrinkPhoto(file);
    } catch {
      setStage('pick');
      setError('That photo could not be opened. Try another one.');
      return;
    }
    if (!alive.current) return;
    setPreview(image);
    try {
      const res = await databaseService.mealCheck('analyse', {
        image,
        goal: localStorage.getItem('userGoal') || '',
        note: note.trim(),
      });
      if (!alive.current) return;
      setResult({ items: res.items || [], tip: res.tip || '' });
      setPortions({});
      setOil('normal');
      setSendState('idle');
      setStage('result');
      setPreview(null); // the photo isn't needed any more
    } catch (err) {
      if (!alive.current) return;
      setStage('pick');
      setPreview(null);
      setError(err.message || 'Could not read that meal. Try again.');
    }
  };

  const send = async () => {
    if (!result || sendState !== 'idle') return;
    setSendState('sending');
    setError('');
    try {
      await databaseService.mealCheck('send', {
        mealLabel,
        items: result.items.map((it, i) => ({
          name: it.name,
          amount: (portions[i] ?? 1) === 1 ? it.amount : `${it.amount} (${portionLabel(portions[i])})`.trim(),
        })),
        totals,
        oil,
        tip: result.tip,
      });
      if (!alive.current) return;
      const userId = localStorage.getItem('userId');
      if (userId) notifyEvent('meal_check', { clientUserId: userId });
      setSendState('sent');
    } catch (err) {
      if (!alive.current) return;
      setSendState('idle');
      setError(err.message || 'Could not send. Try again.');
    }
  };

  const reset = () => {
    setResult(null); setPortions({}); setOil('normal'); setSendState('idle'); setNote(''); setError(''); setStage('pick');
  };

  const coachFirst = (coachName || 'your coach').trim().split(/\s+/)[0];

  return createPortal(
    <div className="mc-backdrop" onClick={onClose}>
      <div className="mc-sheet" role="dialog" aria-modal="true" aria-labelledby="mc-title" onClick={e => e.stopPropagation()}>
        <div className="mc-grip" />
        <div className="mc-head">
          <span className="mc-head-icon"><BowlIcon size={20} /></span>
          <div className="mc-head-text">
            <h3 id="mc-title" className="mc-title">Meal check</h3>
            <p className="mc-sub">{stage === 'result'
              ? mealLabel
              : shownReviews.length > 0
                ? `${shownReviews.length} review${shownReviews.length > 1 ? 's' : ''} from your coach`
                : 'Photo → calories, protein, carbs, fat'}</p>
          </div>
          <button type="button" className="mc-close" onClick={onClose} aria-label="Close meal check"><CloseIcon /></button>
        </div>

        <div className="mc-body">
          {stage === 'pick' && (
            <>
              <CoachReviews reviews={shownReviews} coachName={reviewCoach || coachName} onSeen={markSeen} />
              <div className="mc-bubble">Send a photo of your plate. I&apos;ll work out the numbers and one tip.</div>
              <div className="mc-pick">
                <button type="button" className="mc-pick-btn" onClick={() => cameraRef.current?.click()}>
                  <CameraIcon size={26} /><span>Take photo</span>
                </button>
                <button type="button" className="mc-pick-btn" onClick={() => galleryRef.current?.click()}>
                  <PhotoIcon size={26} /><span>From gallery</span>
                </button>
              </div>
              <input
                className="mc-note"
                type="text"
                maxLength={140}
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder='Add a note (optional), e.g. "made with ghee"'
                aria-label="Note about the meal"
              />
              <p className="mc-foot"><LockIcon /> The photo is never saved</p>
            </>
          )}

          {stage === 'reading' && (
            <>
              <div className="mc-photo">
                {preview ? <img src={preview} alt="Your meal" /> : <div className="mc-photo-empty" />}
                <div className="mc-scan" />
                <div className="mc-reading">Reading your plate…</div>
              </div>
              <p className="mc-foot"><LockIcon /> The photo is never saved</p>
            </>
          )}

          {stage === 'result' && result && totals && (
            <>
              <div className="mc-card">
                <MealTotals totals={totals} />
              </div>
              <div className="mc-card">
                <div className="mc-label">On your plate · tap to change the portion</div>
                {result.items.map((it, i) => {
                  const m = portions[i] ?? 1;
                  return (
                    <div key={`${it.name}-${i}`} className="mc-item">
                      <span className="mc-item-name">{it.name}<small>{it.amount}</small></span>
                      <button
                        type="button"
                        className={`mc-chip${m !== 1 ? ' on' : ''}`}
                        onClick={() => setPortions(p => ({ ...p, [i]: nextPortion(m) }))}
                        aria-label={`${it.name} portion ${portionLabel(m)}`}
                      >
                        {portionLabel(m)}
                      </button>
                    </div>
                  );
                })}
                <div className="mc-label mc-label--gap">Oil / ghee</div>
                <div className="mc-oil" role="radiogroup" aria-label="Oil or ghee">
                  {OIL_LEVELS.map(o => (
                    <button
                      key={o.key}
                      type="button"
                      role="radio"
                      aria-checked={oil === o.key}
                      className={`mc-oil-btn${oil === o.key ? ' on' : ''}`}
                      onClick={() => setOil(o.key)}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
              <MealTip tip={result.tip} />
            </>
          )}

          {error && <div className="mc-error" role="alert">{error}</div>}
        </div>

        {stage === 'result' && (
          <div className="mc-actions">
            {hasCoach && (
              sendState === 'sent' ? (
                <div className="mc-sent"><CheckIcon /> Sent to {coachFirst} · their review will show here</div>
              ) : (
                <button type="button" className="mc-primary" onClick={send} disabled={sendState === 'sending'}>
                  {sendState === 'sending' ? 'Sending…' : `Send to ${coachFirst}`}
                </button>
              )
            )}
            <button type="button" className="mc-secondary" onClick={reset}>Check another meal</button>
            <p className="mc-foot">Closing this clears it. Nothing is kept on your phone.</p>
          </div>
        )}

        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
        <input ref={galleryRef} type="file" accept="image/*" hidden onChange={onFile} />
      </div>
    </div>,
    document.body
  );
}
