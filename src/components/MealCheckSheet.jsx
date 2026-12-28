import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import useSheetAboveKeyboard from '../hooks/useSheetAboveKeyboard';
import databaseService from '../services/databaseService';
import { notifyEvent } from '../utils/pushNotify';
import { shrinkPhoto, cachedMealPhoto } from '../utils/mealPhoto';
import { foodByKey, portionText, tableItem } from '../utils/foodTable';
import MealFoodPicker from './MealFoodPicker';
import {
  OIL_LEVELS, CLIENT_CHIPS, mealTotals, nextPortion, portionLabel, mealLabelFor, stepCount, editableItems,
} from '../utils/mealCheck';
import { addMealToDay, replaceMealInDay } from '../utils/mealDay';
import { proteinTarget } from '../utils/proteinPlan';
import { buildMealThread, THREAD_POLL_MS, MEAL_CHAT_NOTICE, MEAL_CHAT_NOTICE_TEAM, getCachedChat, setCachedChat } from '../utils/mealThread';
import { buildChatBubbles } from '../utils/teamChat';
import { useMealDay } from '../hooks/useMealDay';
import { CameraIcon, PhotoIcon, CloseIcon, CheckIcon, LockIcon, MealTotals, MacroTags, MealTip } from './MealCheckParts';
import { MealPlanStrip, MealThread, ChatComposer } from './MealChatParts';
import { TeamLogo } from './TeamChatSheet';
import './MealCheckSheet.css';

// Profile → Chats & meals → the meal chat. ONE screen: the protein strip on
// top, today's thread (meals + messages) and a composer with the camera.
//
//  * Coached client: the chat is with their coach (meal_messages).
//  * No coach (withTeam): the chat is with the Fitengineers team. Their kept
//    team chat (founder_messages) shows above today's part, and typed text
//    goes there (kept); meals and the team's meal replies clear at 12 AM.
//
// The photo is read on the server and dropped; on this phone it shows only
// while the result card is open. Everything about meals clears at 12 AM
// India time (sql/meal_chat.sql).
export default function MealCheckSheet({ onClose, withTeam = false, coachName, userName, startWithCamera = false, onUnreadChange, onTeamRead }) {
  const day = useMealDay();
  const [target] = useState(() => proteinTarget());
  const [thread, setThread] = useState(() => getCachedChat('own-thread')); // { meals, messages, otherName }
  const [teamRows, setTeamRows] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(startWithCamera);
  const [stage, setStage] = useState('idle'); // idle | reading | result
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null); // { items, tip }
  const [portions, setPortions] = useState({});
  const [oil, setOil] = useState('normal');
  // A new scan opens on "Is this right?": foods and amounts only, no
  // calories, until the client confirms (2026-12-28 — clients said the scan
  // got calories wrong, and most never opened "tap to fix"). Fixing a sent
  // meal skips this step.
  const [confirmed, setConfirmed] = useState(false);
  const [mealLabel, setMealLabel] = useState(() => mealLabelFor());
  const [picker, setPicker] = useState(null); // null | { index } (change) | { add: true }
  const [editing, setEditing] = useState(null); // a sent meal being fixed (client only)
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  const alive = useRef(true);
  const backdropRef = useRef(null);
  useSheetAboveKeyboard(backdropRef);
  // Parent callbacks are new functions each render; read them through a ref
  // so the poll below isn't restarted by every Profile render.
  const cb = useRef({ onUnreadChange, onTeamRead });
  useEffect(() => { cb.current = { onUnreadChange, onTeamRead }; });

  useEffect(() => {
    alive.current = true; // StrictMode remount
    return () => { alive.current = false; };
  }, []);

  // force: the first load on open always runs; only the background poll
  // skips while the page is hidden.
  const load = useCallback(async (force = false) => {
    if (!force && document.visibilityState === 'hidden') return;
    // The team chat loads alongside the meal chat, not after it.
    const team = withTeam ? databaseService.getMyTeamChat().catch(() => null) : null;
    try {
      const res = await databaseService.mealCheck('thread');
      if (!alive.current) return;
      setThread(setCachedChat('own-thread', { meals: res.meals || [], messages: res.messages || [], otherName: res.otherName }));
      setLoadError('');
      cb.current.onUnreadChange?.(0); // the server marked them read
    } catch (err) {
      if (alive.current) setLoadError(err.message || 'Could not load the chat.');
    }
    if (team) {
      const rows = await team;
      if (!alive.current || !rows) return;
      setTeamRows(rows);
      if (rows.some(r => r.kind === 'message' && !r.readAt)) {
        databaseService.markTeamChatRead();
        cb.current.onTeamRead?.();
      }
    }
  }, [withTeam]);

  useEffect(() => {
    load(true);
    const timer = setInterval(() => load(), THREAD_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') load(true); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [load]);

  const items = useMemo(() => buildMealThread({
    meals: thread?.meals || [],
    messages: thread?.messages || [],
    teamBubbles: withTeam ? buildChatBubbles(teamRows) : [],
    side: 'client',
  }), [thread, teamRows, withTeam]);

  const otherName = withTeam ? 'Fitengineers team' : (thread?.otherName || coachName || 'Your coach');
  const otherFirst = withTeam ? 'the team' : otherName.trim().split(/\s+/)[0];

  const say = async (text) => {
    setBusy(true);
    setError('');
    try {
      if (withTeam) {
        // Typed questions to the team are kept (team chat), not wiped.
        const res = await databaseService.sendTeamMessage(text);
        if (!res.success) throw new Error(res.error);
        if (res.clientId) notifyEvent('founder_reply', { clientUserId: res.clientId, message: text });
        const now = res.createdAt || new Date().toISOString();
        if (alive.current) setTeamRows(prev => [...prev, { id: res.id || `local-${now}`, kind: 'client', clientReply: text, clientReplyAt: now, createdAt: now }]);
      } else {
        const res = await databaseService.mealCheck('say', { text });
        if (alive.current && res.message) setThread(t => ({ ...(t || { meals: [] }), messages: [...(t?.messages || []), res.message] }));
        const userId = localStorage.getItem('userId');
        if (userId) notifyEvent('meal_check', { clientUserId: userId, mealKind: 'message' });
      }
      return true;
    } catch (err) {
      if (alive.current) setError(err.message || 'Could not send. Try again.');
      return false;
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const totals = useMemo(() => (result ? mealTotals(result.items, portions, oil) : null), [result, portions, oil]);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPicking(false);
    setError('');
    setStage('reading');
    let image;
    try {
      image = await shrinkPhoto(file);
    } catch {
      setStage('idle');
      setError('That photo could not be opened. Try another one.');
      return;
    }
    if (!alive.current) return;
    setPreview(image);
    try {
      const res = await databaseService.mealCheck('analyse', { image, goal: localStorage.getItem('userGoal') || '' });
      if (!alive.current) return;
      setResult({ items: res.items || [], tip: res.tip || '' });
      setPortions({});
      setOil('normal');
      setConfirmed(false);
      setPicker(null);
      setMealLabel(mealLabelFor());
      setStage('result');
    } catch (err) {
      if (!alive.current) return;
      setStage('idle');
      setPreview(null);
      setError(err.message || 'Could not read that meal. Try again.');
    }
  };

  const finish = () => { setResult(null); setPreview(null); setPortions({}); setOil('normal'); setStage('idle'); setPicker(null); setEditing(null); setConfirmed(false); };
  const retake = () => { finish(); setPicking(true); };

  // Fix a meal already sent (wrong count or food). Only the client can; the
  // coach / team just sees the new numbers marked Edited.
  const startEdit = (meal) => {
    if (busy || (stage !== 'idle' && !editing)) return; // never over a new scan
    setError('');
    setResult({ items: editableItems(meal), tip: meal.tip || '' });
    setPortions({});
    setOil(meal.oil || 'normal');
    setMealLabel(meal.mealLabel && meal.mealLabel !== 'Meal' ? meal.mealLabel : mealLabelFor());
    setPicker(null);
    setPreview(meal.hasPhoto ? cachedMealPhoto(meal.id) : null);
    setConfirmed(true);
    setEditing(meal);
    setPicking(false);
    setStage('result');
  };

  // A table food's count: − / + in whole units (6 eggs, not "3×").
  const stepFood = (i, dir) => {
    setResult(r => ({
      ...r,
      items: r.items.map((it, j) => {
        const food = j === i && foodByKey(it.key);
        return food ? { ...tableItem(food, stepCount(it.count, dir)), name: it.name } : it;
      }),
    }));
  };

  // Fix the scan before sending (no AI call): swap a wrong food for one from
  // the food table, remove one, or add one the AI missed.
  const changeFood = (i, food) => {
    const m = portions[i] ?? 1;
    setResult(r => ({ ...r, items: r.items.map((it, j) => (j === i ? tableItem(food, it.key && it.count ? it.count : m) : it)) }));
    setPortions(p => ({ ...p, [i]: 1 }));
    setPicker(null);
  };
  const removeFood = (i) => {
    setResult(r => ({ ...r, items: r.items.filter((_, j) => j !== i) }));
    setPortions(p => {
      const next = {};
      Object.entries(p).forEach(([k, v]) => { const n = Number(k); if (n < i) next[n] = v; else if (n > i) next[n - 1] = v; });
      return next;
    });
    setPicker(null);
  };
  const addFood = (food) => {
    setResult(r => ({ ...r, items: [...r.items, tableItem(food, 1)] }));
    setPicker(null);
  };

  const keepOnly = () => {
    addMealToDay({ label: mealLabel, totals });
    finish();
  };

  // What goes to the server: each food with its amount and its own numbers
  // (portion applied), so the meal can be fixed later.
  const sentItems = () => result.items.map((it, i) => {
    const m = portions[i] ?? 1;
    return {
      name: it.name,
      amount: m === 1 ? it.amount
        : it.key ? portionText(it, m) : `${it.amount} (${portionLabel(m)})`.trim(),
      ...(it.key && it.count ? { key: it.key, count: it.count * m } : {}),
      kcal: Math.round(it.kcal * m), protein: Math.round(it.protein * m), carbs: Math.round(it.carbs * m), fat: Math.round(it.fat * m),
      ...(it.est ? { est: true } : {}),
    };
  });

  const saveEdit = async () => {
    if (!result || !editing || busy) return;
    setBusy(true);
    setError('');
    try {
      await databaseService.mealCheck('edit', { mealId: editing.id, mealLabel, items: sentItems(), totals, oil });
      replaceMealInDay({ mealId: editing.id, before: editing.totals, label: mealLabel, totals });
      if (!alive.current) return;
      finish();
      load(true);
    } catch (err) {
      if (alive.current) setError(err.message || 'Could not save. Try again.');
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const sendMeal = async () => {
    if (!result || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await databaseService.mealCheck('send', {
        mealLabel,
        items: sentItems(),
        totals,
        oil,
        tip: result.tip,
        photo: preview || undefined, // kept for today so the coach sees the plate
      });
      addMealToDay({ label: mealLabel, totals, mealId: res?.mealId });
      const userId = localStorage.getItem('userId');
      if (userId) notifyEvent('meal_check', { clientUserId: userId, mealKind: 'meal' });
      if (!alive.current) return;
      finish();
      load(true);
    } catch (err) {
      if (alive.current) setError(err.message || 'Could not send. Try again.');
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const firstName = (userName || '').trim().split(/\s+/)[0] || 'there';
  const emptyText = withTeam
    ? `Hi ${firstName}! Send a photo of your plate and we'll help you hit your protein. You can ask us anything here.`
    : `Send ${otherFirst} a photo of your plate, or ask about food.`;

  return createPortal(
    <div className="mc-backdrop" ref={backdropRef} onClick={onClose}>
      <div className="mc-sheet mch-sheet" role="dialog" aria-modal="true" aria-labelledby="mch-title" onClick={e => e.stopPropagation()}>
        <div className="mc-grip" />
        <div className="mc-head">
          {withTeam
            ? <TeamLogo size={36} />
            : <span className="mch-av">{otherName.trim().charAt(0).toUpperCase()}</span>}
          <div className="mc-head-text">
            <h3 id="mch-title" className="mc-title">{otherName}</h3>
            <p className="mc-sub">{withTeam ? 'Meal chat · we reply personally' : 'Coach · meal chat'}</p>
          </div>
          <button type="button" className="mc-close" onClick={onClose} aria-label="Close chat"><CloseIcon /></button>
        </div>

        <MealPlanStrip day={day} target={target} />

        <MealThread items={items} notice={withTeam ? MEAL_CHAT_NOTICE_TEAM : MEAL_CHAT_NOTICE} tailKey={`${stage}:${editing?.id || ''}`} onEditMeal={startEdit} emptyText={thread || withTeam ? emptyText : 'Loading…'}>
          {stage === 'reading' && (
            <div className="mch-row me">
              <div className="mc-photo mch-photo">
                {preview ? <img src={preview} alt="Your meal" /> : <div className="mc-photo-empty" />}
                <div className="mc-scan" />
                <div className="mc-reading">Reading your plate…</div>
              </div>
            </div>
          )}
          {stage === 'result' && result && totals && (
            <div className="mch-draft">
              {preview && <img className="mch-draft-photo" src={preview} alt="Your meal" />}
              {confirmed ? (
                <>
                  <div className="mc-label">{editing ? `Fixing ${mealLabel.toLowerCase()}` : mealLabel} · tap a food to fix it</div>
                  <MealTotals totals={totals} compact />
                  <MacroTags totals={totals} />
                </>
              ) : (
                <div className="mc-confirm-head">
                  <div className="mc-confirm-title">Is this your plate?</div>
                  <p className="mc-confirm-sub">Fix any food or amount, then see the calories.</p>
                </div>
              )}
              {result.items.map((it, i) => {
                const m = portions[i] ?? 1;
                return (
                  <div key={`${it.key || it.name}-${i}`}>
                    <div className={`mc-item${picker?.index === i ? ' picking' : ''}${it.check ? ' check' : ''}`}>
                      <button type="button" className="mc-item-name mc-item-fix" onClick={() => setPicker(p => (p?.index === i ? null : { index: i }))} aria-label={`Change ${it.name}`}>
                        {it.name}<small>{it.check ? 'Check this amount' : it.key ? 'per our food table' : it.amount}{it.est ? ' · estimate' : ''} · {confirmed ? 'tap to change' : 'Change food'}</small>
                      </button>
                      {it.key && it.count ? (
                        <span className="mc-count" role="group" aria-label={`${it.name} amount`}>
                          <button type="button" onClick={() => stepFood(i, -1)} disabled={it.count <= 0.5} aria-label={`Less ${it.name}`}>−</button>
                          <span aria-live="polite">{portionText(it, 1)}</span>
                          <button type="button" onClick={() => stepFood(i, 1)} disabled={it.count >= 12} aria-label={`More ${it.name}`}>+</button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className={`mc-chip${m !== 1 ? ' on' : ''}`}
                          onClick={() => setPortions(p => ({ ...p, [i]: nextPortion(m) }))}
                          aria-label={`${it.name} portion ${portionText(it, m)}`}
                        >
                          {portionText(it, m)}
                        </button>
                      )}
                      <button type="button" className="mc-item-x" onClick={() => removeFood(i)} aria-label={`Remove ${it.name}`}><CloseIcon size={14} /></button>
                    </div>
                    {picker?.index === i && (
                      <MealFoodPicker title={`Change ${it.name} to…`} onPick={f => changeFood(i, f)} onCancel={() => setPicker(null)} />
                    )}
                  </div>
                );
              })}
              {picker?.add
                ? <MealFoodPicker title="Add a food" onPick={addFood} onCancel={() => setPicker(null)} />
                : <button type="button" className="mc-add-food" onClick={() => setPicker({ add: true })}>+ Add item</button>}
              <div className="mc-label mc-label--gap">Oil / ghee</div>
              <div className="mc-oil" role="radiogroup" aria-label="Oil or ghee">
                {OIL_LEVELS.map(o => (
                  <button key={o.key} type="button" role="radio" aria-checked={oil === o.key}
                    className={`mc-oil-btn${oil === o.key ? ' on' : ''}`} onClick={() => setOil(o.key)}>
                    {o.label}
                  </button>
                ))}
              </div>
              {confirmed && <MealTip tip={result.tip} />}
              {!confirmed ? (
                <>
                  <div className="mch-draft-actions">
                    <button type="button" className="mc-primary" onClick={() => { setPicker(null); setConfirmed(true); }} disabled={result.items.length === 0}>
                      Yes, show calories
                    </button>
                    <button type="button" className="mc-secondary" onClick={retake}>Retake photo</button>
                  </div>
                  <p className="mc-foot">Calories come from our Indian food table. Foods marked estimate are a guess.</p>
                </>
              ) : editing ? (
                <>
                  <div className="mch-draft-actions">
                    <button type="button" className="mc-primary" onClick={saveEdit} disabled={busy || result.items.length === 0}>
                      {busy ? 'Saving…' : 'Save changes'}
                    </button>
                    <button type="button" className="mc-secondary" onClick={finish} disabled={busy}>Cancel</button>
                  </div>
                  <p className="mc-foot">{withTeam ? 'Our team' : otherFirst} sees the new numbers, marked Edited.</p>
                </>
              ) : (
                <>
                  <div className="mch-draft-actions">
                    <button type="button" className="mc-primary" onClick={sendMeal} disabled={busy || result.items.length === 0}>
                      {busy ? 'Sending…' : `Send to ${withTeam ? 'team' : otherFirst}`}
                    </button>
                    <button type="button" className="mc-secondary" onClick={keepOnly} disabled={busy || result.items.length === 0}><CheckIcon /> Just for me</button>
                  </div>
                  <p className="mc-foot"><LockIcon /> {withTeam ? 'Our team' : otherFirst} sees the photo until 12 AM. Just for me keeps nothing.</p>
                </>
              )}
            </div>
          )}
        </MealThread>

        {loadError && !thread && <div className="mc-error" role="alert">{loadError}</div>}
        {error && <div className="mc-error" role="alert">{error}</div>}

        {picking && stage === 'idle' && (
          <div className="mc-pick mch-pick">
            <button type="button" className="mc-pick-btn" onClick={() => cameraRef.current?.click()}>
              <CameraIcon size={24} /><span>Take photo</span>
            </button>
            <button type="button" className="mc-pick-btn" onClick={() => galleryRef.current?.click()}>
              <PhotoIcon size={24} /><span>From gallery</span>
            </button>
          </div>
        )}

        {stage !== 'result' && (
          <ChatComposer
            chips={CLIENT_CHIPS}
            onSend={say}
            onCamera={stage === 'idle' ? () => setPicking(p => !p) : null}
            placeholder={`Message ${withTeam ? 'the team' : otherFirst}…`}
            busy={busy}
          />
        )}

        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
        <input ref={galleryRef} type="file" accept="image/*" hidden onChange={onFile} />
      </div>
    </div>,
    document.body
  );
}
