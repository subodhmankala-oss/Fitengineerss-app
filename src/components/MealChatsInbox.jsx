import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import databaseService from '../services/databaseService';
import { THREAD_POLL_MS, getCachedChat, setCachedChat } from '../utils/mealThread';
import { CloseIcon, LockIcon } from './MealCheckParts';
import { ChatsIcon } from './MealChatParts';
import './MealCheckSheet.css';

// Coach side: the chat icon beside the bell (every coach screen) opens this
// list — one line per client who sent a meal or message today, newest
// first, unread count on each (api/_mealCheck.js op=inbox). Tap a line →
// that client's meal chat. It all clears at 12 AM India time.
export function MealChatsButton({ count = 0, onClick, variant = 'inline' }) {
  return (
    <button
      type="button"
      className={`mci-btn mci-${variant}${count ? ' has-new' : ''}`}
      onClick={onClick}
      aria-label={count ? `Meal chats, ${count} new` : 'Meal chats'}
      title="Meal chats"
    >
      <ChatsIcon size={variant === 'inline' ? 18 : 22} />
      {count > 0 && <span className="mci-badge">{count > 99 ? '99+' : count}</span>}
    </button>
  );
}

const timeOf = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

const lastLine = (c) => {
  if (!c.last) return '';
  if (c.last.kind === 'meal') return `Sent ${c.last.text}`;
  return c.last.sender === 'client' ? `“${c.last.text}”` : `You: ${c.last.text}`;
};

export default function MealChatsInbox({ onOpenChat, onClose }) {
  const [chats, setChats] = useState(() => getCachedChat('inbox'));
  const [error, setError] = useState('');
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const load = (force) => {
      if (!force && document.visibilityState === 'hidden') return;
      databaseService.mealCheck('inbox').then(res => {
        if (!alive.current) return;
        setChats(setCachedChat('inbox', Array.isArray(res?.chats) ? res.chats : []));
        setError('');
      }).catch(err => { if (alive.current) setError(err.message || 'Could not load the chats.'); });
    };
    load(true);
    const timer = setInterval(() => load(false), THREAD_POLL_MS);
    return () => { alive.current = false; clearInterval(timer); };
  }, []);

  return createPortal(
    <div className="mc-backdrop" onClick={onClose}>
      <div className="mc-sheet" role="dialog" aria-modal="true" aria-labelledby="mci-title" onClick={e => e.stopPropagation()}>
        <div className="mc-grip" />
        <div className="mc-head">
          <div className="mc-head-text">
            <h3 id="mci-title" className="mc-title">Meal chats</h3>
            <p className="mc-sub">Today · clears at 12 AM</p>
          </div>
          <button type="button" className="mc-close" onClick={onClose} aria-label="Close"><CloseIcon /></button>
        </div>
        <div className="mch-list mci-list">
          {chats === null && !error && <div className="mch-empty">Loading…</div>}
          {chats && chats.length === 0 && (
            <div className="mch-empty">No meal chats today yet. When a client sends a meal or a message, it shows here.</div>
          )}
          {(chats || []).map(c => (
            <button key={c.clientId} type="button" className="mch-conv" onClick={() => onOpenChat(c.clientId, c.name)}>
              <span className="mch-av">{(c.name || 'C').trim().charAt(0).toUpperCase()}</span>
              <span className="mch-conv-text">
                <b>{c.name}{c.team && <small className="team">Team</small>}</b>
                <span className={c.unread ? 'unread' : ''}>{lastLine(c)}</span>
              </span>
              <span className="mci-right">
                {c.lastMeal && <span className="mci-kcal">{c.lastMeal.label} {c.lastMeal.kcal}</span>}
                {c.unread > 0 ? <span className="mch-count">{c.unread}</span> : <span className="mci-time">{timeOf(c.lastAt)}</span>}
              </span>
            </button>
          ))}
          {error && <div className="mc-error" role="alert">{error}</div>}
        </div>
        <p className="mch-list-foot"><LockIcon /> Meal photos clear at 12 AM.</p>
      </div>
    </div>,
    document.body
  );
}
