import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import useSheetAboveKeyboard from '../hooks/useSheetAboveKeyboard';
import databaseService from '../services/databaseService';
import { notifyEvent } from '../utils/pushNotify';
import { suggestReplies } from '../utils/mealCheck';
import { buildMealThread, latestMeal, THREAD_POLL_MS } from '../utils/mealThread';
import { CloseIcon } from './MealCheckParts';
import { MealThread, ChatComposer } from './MealChatParts';
import { MEAL_CHAT_NOTICE, getCachedChat, setCachedChat } from '../utils/mealThread';
import { TeamLogo } from './TeamChatSheet';
import './MealCheckSheet.css';

// Coach side of the meal chat — or the Fitengineers team (super-admin) for a
// client without a coach. A normal chat: today's meals + messages, reply
// chips worked out from the last meal's numbers, and free typing. Opening it
// marks the client's meals / messages read (✓✓ on their phone). Nothing is
// deleted on close; it all clears at 12 AM India time.
export default function MealCheckCoachSheet({ clientId, clientName, onClose }) {
  const [thread, setThread] = useState(() => getCachedChat(`thread:${clientId}`)); // { side, meals, messages }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const alive = useRef(true);
  const backdropRef = useRef(null);
  useSheetAboveKeyboard(backdropRef);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  // force: the first load on open always runs; only the background poll
  // skips while the page is hidden.
  const load = useCallback(async (force = false) => {
    if (!force && document.visibilityState === 'hidden') return;
    try {
      const res = await databaseService.mealCheck('thread', { clientId });
      if (!alive.current) return;
      const next = { side: res.side, meals: res.meals || [], messages: res.messages || [] };
      setCachedChat(`thread:${clientId}`, next);
      setThread(next);
      setError('');
    } catch (err) {
      if (alive.current) setError(err.message || 'Could not load the chat.');
    }
  }, [clientId]);

  useEffect(() => {
    load(true);
    const timer = setInterval(() => load(), THREAD_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') load(true); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [load]);

  const items = useMemo(() => buildMealThread({
    meals: thread?.meals || [], messages: thread?.messages || [], side: thread?.side || 'coach',
  }), [thread]);
  const chips = useMemo(() => suggestReplies(latestMeal(thread?.meals || [])), [thread]);

  const say = async (text) => {
    setBusy(true);
    setError('');
    try {
      const res = await databaseService.mealCheck('say', { clientId, text });
      if (res.message) {
        const cur = getCachedChat(`thread:${clientId}`);
        if (cur) setCachedChat(`thread:${clientId}`, { ...cur, messages: [...cur.messages, res.message] });
        if (alive.current) setThread(t => ({ ...(t || { meals: [] }), messages: [...(t?.messages || []), res.message] }));
      }
      notifyEvent('meal_check_reply', { clientUserId: clientId });
      return true;
    } catch (err) {
      if (alive.current) setError(err.message || 'Could not send. Try again.');
      return false;
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const team = thread?.side === 'team';
  const name = (clientName || 'Client').trim();
  const first = name.split(/\s+/)[0];

  return createPortal(
    <div className="mc-backdrop" ref={backdropRef} onClick={onClose}>
      <div className="mc-sheet mch-sheet" role="dialog" aria-modal="true" aria-labelledby="mcc-title" onClick={e => e.stopPropagation()}>
        <div className="mc-grip" />
        <div className="mc-head">
          <span className="mch-av">{name.charAt(0).toUpperCase()}</span>
          <div className="mc-head-text">
            <h3 id="mcc-title" className="mc-title">{name}</h3>
            <p className="mc-sub">{team ? <>Meal chat · you reply as the team <TeamLogo size={14} /></> : 'Meal chat'}</p>
          </div>
          <button type="button" className="mc-close" onClick={onClose} aria-label="Close meal chat"><CloseIcon /></button>
        </div>

        <MealThread items={items} notice={MEAL_CHAT_NOTICE} emptyText={thread ? `Nothing from ${first} today yet.` : 'Loading…'} />

        {error && <div className="mc-error" role="alert">{error}</div>}
        <ChatComposer chips={chips} onSend={say} placeholder={`Message ${first}…`} busy={busy} />
      </div>
    </div>,
    document.body
  );
}
