import React, { useEffect, useRef, useState } from 'react';
import { APP_LINK, NUDGE_PRESETS, toWhatsappNumber, isFounderAudience, buildNudgeMessage, openWhatsapp } from '../../utils/whatsappNudge';
import { getAdminActivity } from '../../utils/activityStatus';
import AdminIcon from './AdminIcon';
import './AdminOverview.css';

// "WhatsApp these clients" for the admin Clients boxes (New this week,
// Slipping away, Gone quiet, Never logged in). Only people the founder is
// responsible for get messaged: Self-guided clients (no coach) and clients
// of the founder's own coach account. Other coaches' clients are left to
// their coach.
//
// There is no WhatsApp API behind this — each Send opens WhatsApp with the
// number and the message already filled in, and the admin taps send there.
// Sent ticks are remembered per device so the list can be worked through
// over several sittings.

const DRAFT_KEY = 'adminWhatsappNudgeDraft';
const SENT_KEY = 'adminWhatsappNudgeSent';

// Gone quiet and Never logged in share the original key. The newer ones keep their own
// ticks: a client welcomed this week may well need a "gone quiet" message
// later, and must not already show as sent there.
const sentKeyFor = (tileKey) => (['new', 'slipping'].includes(tileKey) ? `${SENT_KEY}:${tileKey}` : SENT_KEY);

const readStore = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
};
const writeStore = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode — ticks just won't persist */ }
};

export default function AdminWhatsappNudge({ clients = [], coachesList = [], tileKey }) {
  const presets = NUDGE_PRESETS[tileKey] || NUDGE_PRESETS['inactive-long'];
  const draftKey = `${DRAFT_KEY}:${tileKey}`;
  const sentKey = sentKeyFor(tileKey);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => readStore(draftKey, presets[0].text));
  const [sent, setSent] = useState(() => readStore(sentKey, {}));
  const listRef = useRef(null);

  const audience = clients.filter(c => isFounderAudience(c, coachesList));
  const reachable = audience.filter(c => toWhatsappNumber(c.phone));
  const noPhone = audience.length - reachable.length;
  const sentCount = reachable.filter(c => sent[c.id]).length;

  const updateDraft = (value) => { setDraft(value); writeStore(draftKey, value); };
  const markSent = (id, value) => {
    setSent(prev => {
      const next = { ...prev };
      if (value) next[id] = new Date().toISOString(); else delete next[id];
      writeStore(sentKey, next);
      return next;
    });
  };

  const handleSend = (client) => {
    openWhatsapp(toWhatsappNumber(client.phone), buildNudgeMessage(draft, client));
    markSent(client.id, true);
  };

  // "Send next" walks the list top to bottom: each tap opens the first unsent
  // client and ticks them, so coming back from WhatsApp leaves the button
  // already pointing at the following person — no scrolling or aiming at rows.
  const nextClient = reachable.find(c => !sent[c.id]);
  const nextId = nextClient?.id;

  // Keep the next person in view inside the scrolling list (never the page).
  useEffect(() => {
    const row = listRef.current?.querySelector('.is-next');
    if (row) listRef.current.scrollTop = Math.max(0, row.offsetTop - row.offsetHeight);
  }, [open, nextId]);

  const canSend = !!draft.trim();

  return (
    <div className="adm-wa">
      <button type="button" className="adm-wa-bar" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <AdminIcon name="chat" size={17} />
        WhatsApp these clients
        <span>{open ? 'Close' : `${reachable.length} ${reachable.length === 1 ? 'client' : 'clients'}`}</span>
      </button>

      {open && (
        <div className="adm-wa-body">
          <p className="adm-wa-note">
            Your own and self-guided clients only. Other coaches' clients are left out.
            {noPhone > 0 && ` ${noPhone} skipped (no phone number).`}
          </p>
          {reachable.length === 0 ? (
            <div>No one to message here.</div>
          ) : (
            <>
              <div className="adm-wa-write">
                <div className="adm-wa-presets">
                  {presets.map(p => (
                    <button key={p.label} type="button" className="adm-pill" aria-pressed={draft === p.text} onClick={() => updateDraft(p.text)}>
                      {p.label}
                    </button>
                  ))}
                </div>
                <textarea aria-label="Message" value={draft} onChange={(e) => updateDraft(e.target.value)} rows={4} />
                <div className="adm-wa-hint">{'{name}'} becomes their first name. {APP_LINK} is added at the end.</div>
                <div className="adm-wa-progress">
                  <span className="adm-wa-track"><i style={{ width: `${(sentCount / reachable.length) * 100}%` }} /></span>
                  <span>{sentCount} of {reachable.length} sent</span>
                  {sentCount > 0 && (
                    <button type="button" className="adm-link" onClick={() => reachable.forEach(c => markSent(c.id, false))}>Clear ticks</button>
                  )}
                </div>
                {nextClient ? (
                  <button type="button" className="adm-wa-next" onClick={() => handleSend(nextClient)} disabled={!canSend}>
                    <span>
                      <b>Send next: {nextClient.userName || nextClient.email}</b>
                      <small>{sentCount + 1} of {reachable.length} · opens WhatsApp, tap send there, then come back</small>
                    </span>
                    <AdminIcon name="chevron" size={20} />
                  </button>
                ) : (
                  <div className="adm-wa-done">All {reachable.length} sent ✓</div>
                )}
              </div>

              <div className="adm-wa-list" ref={listRef}>
                {reachable.map(client => {
                  const isSent = !!sent[client.id];
                  const away = getAdminActivity(client.last_login);
                  return (
                    <div key={client.id} className={`adm-wa-person ${isSent ? 'is-sent' : ''} ${client.id === nextId ? 'is-next' : ''}`}>
                      <div>
                        <b>{client.userName || client.email}</b>
                        <small>{client.coach_id ? 'Your client' : 'Self-guided'} · {away.key === 'never' ? 'Never logged in' : away.label}</small>
                      </div>
                      <button type="button" className="adm-wa-send" onClick={() => handleSend(client)} disabled={!canSend}>
                        {isSent ? '✓ Sent · again' : 'Send'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
