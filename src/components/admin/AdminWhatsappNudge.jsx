import React, { useState } from 'react';
import { APP_LINK, NUDGE_PRESETS, toWhatsappNumber, isFounderAudience, buildNudgeMessage, openWhatsapp } from '../../utils/whatsappNudge';

// "WhatsApp these clients as the Fitengineers team" for the admin Clients
// tab's 6+ days inactive / Never logged in tiles. Only people the founder is
// responsible for get messaged: Self-Guided clients (no coach) and clients
// of the founder's own coach account. Other coaches' clients are left to
// their coach.
//
// There is no WhatsApp API behind this — each Send opens WhatsApp with the
// number and the message already filled in, and the admin taps send there.
// Sent ticks are remembered per device so the list can be worked through
// over several sittings.

const DRAFT_KEY = 'adminWhatsappNudgeDraft';
const SENT_KEY = 'adminWhatsappNudgeSent';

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

export default function AdminWhatsappNudge({ clients = [], coachesList = [], tileKey, tileLabel }) {
  const presets = NUDGE_PRESETS[tileKey] || NUDGE_PRESETS['inactive-long'];
  const draftKey = `${DRAFT_KEY}:${tileKey}`;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => readStore(draftKey, presets[0].text));
  const [sent, setSent] = useState(() => readStore(SENT_KEY, {}));

  const audience = clients.filter(c => isFounderAudience(c, coachesList));
  const reachable = audience.filter(c => toWhatsappNumber(c.phone));
  const noPhone = audience.length - reachable.length;
  const sentCount = reachable.filter(c => sent[c.id]).length;

  const updateDraft = (value) => { setDraft(value); writeStore(draftKey, value); };
  const markSent = (id, value) => {
    setSent(prev => {
      const next = { ...prev };
      if (value) next[id] = new Date().toISOString(); else delete next[id];
      writeStore(SENT_KEY, next);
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

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{
          display: 'flex', alignItems: 'center', gap: '8px', width: '100%', textAlign: 'left',
          margin: '0 0 10px 0', padding: '10px 12px', borderRadius: '10px', cursor: 'pointer', fontFamily: 'inherit',
          fontSize: '0.8125rem', fontWeight: 700, color: '#16a34a',
          background: 'rgba(37, 211, 102, 0.08)', border: '1px solid rgba(37, 211, 102, 0.3)'
        }}
      >
        💬 WhatsApp these as Fitengineers team
        <span style={{ marginLeft: 'auto', fontWeight: 600, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
          {reachable.length} {reachable.length === 1 ? 'client' : 'clients'}
        </span>
      </button>
    );
  }

  return (
    <div style={{
      margin: '0 0 12px 0', padding: '12px', borderRadius: '10px',
      background: 'rgba(37, 211, 102, 0.05)', border: '1px solid rgba(37, 211, 102, 0.3)',
      display: 'flex', flexDirection: 'column', gap: '10px'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <strong style={{ fontSize: '0.8125rem', color: 'var(--text-main)' }}>💬 WhatsApp — {tileLabel}</strong>
        <button
          type="button"
          onClick={() => setOpen(false)}
          style={{ marginLeft: 'auto', background: 'none', border: '1px solid var(--border-color)', color: 'var(--text-muted)', padding: '3px 10px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
        >
          Close
        </button>
      </div>
      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
        Self-Guided clients and your own clients only — other coaches' clients are left out.
        {noPhone > 0 && ` ${noPhone} skipped (no phone number).`}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {presets.map(p => {
          const active = draft === p.text;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => updateDraft(p.text)}
              style={{
                padding: '4px 10px', borderRadius: '999px', cursor: 'pointer', fontFamily: 'inherit',
                fontSize: '0.75rem', fontWeight: 700,
                color: active ? '#16a34a' : 'var(--text-muted)',
                background: active ? 'rgba(37, 211, 102, 0.12)' : 'var(--bg-card)',
                border: `1px solid ${active ? 'rgba(37, 211, 102, 0.6)' : 'var(--border-color)'}`
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)' }}>
        Message ({'{name}'} = first name, app link is added at the end)
        <textarea
          value={draft}
          onChange={(e) => updateDraft(e.target.value)}
          rows={4}
          style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-card)', color: 'var(--text-main)', fontFamily: 'inherit', fontSize: '0.8125rem', fontWeight: 400, resize: 'vertical' }}
        />
      </label>
      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
        Link sent: <span style={{ color: 'var(--text-main)' }}>{APP_LINK}</span>
      </div>

      <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-main)' }}>
        {sentCount} of {reachable.length} sent
        {sentCount > 0 && (
          <button
            type="button"
            onClick={() => reachable.forEach(c => markSent(c.id, false))}
            style={{ marginLeft: '8px', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '0.75rem', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}
          >
            Clear ticks
          </button>
        )}
      </div>

      {reachable.length > 0 && (
        nextClient ? (
          <button
            type="button"
            onClick={() => handleSend(nextClient)}
            disabled={!draft.trim()}
            style={{
              position: 'sticky', top: '8px', zIndex: 1,
              display: 'flex', alignItems: 'center', gap: '10px', width: '100%', textAlign: 'left',
              padding: '12px 14px', borderRadius: '10px', border: 'none', fontFamily: 'inherit',
              background: '#25d366', color: '#fff', boxShadow: '0 4px 14px rgba(37, 211, 102, 0.35)',
              cursor: draft.trim() ? 'pointer' : 'not-allowed', opacity: draft.trim() ? 1 : 0.5
            }}
          >
            <span style={{ minWidth: 0, flex: 1 }}>
              <span style={{ display: 'block', fontSize: '0.9375rem', fontWeight: 800 }}>
                Send next → {nextClient.userName || nextClient.email}
              </span>
              <span style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, opacity: 0.9 }}>
                {sentCount + 1} of {reachable.length} · opens WhatsApp, tap send there, then come back
              </span>
            </span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        ) : (
          <div style={{ padding: '10px 12px', borderRadius: '10px', fontSize: '0.8125rem', fontWeight: 700, color: '#16a34a', background: 'rgba(37, 211, 102, 0.12)', border: '1px solid rgba(37, 211, 102, 0.4)' }}>
            All {reachable.length} sent ✓
          </div>
        )
      )}

      {reachable.length === 0 ? (
        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>No one to message here.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {reachable.map(client => {
            const isSent = !!sent[client.id];
            const isNext = client.id === nextClient?.id;
            return (
              <div key={client.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 8px', borderRadius: '8px', background: isNext ? 'rgba(37, 211, 102, 0.08)' : 'var(--bg-card)', border: `1px solid ${isNext ? 'rgba(37, 211, 102, 0.6)' : 'var(--border-color)'}`, opacity: isSent ? 0.6 : 1 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {client.userName || client.email}
                    {isNext && <span style={{ marginLeft: '6px', fontSize: '0.75rem', fontWeight: 800, color: '#16a34a', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Next</span>}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {client.phone} · {client.coach_id ? 'Your client' : 'Self-Guided'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleSend(client)}
                  disabled={!draft.trim()}
                  style={{
                    background: isSent ? 'none' : '#25d366', border: isSent ? '1px solid var(--border-color)' : 'none',
                    color: isSent ? 'var(--text-muted)' : '#fff', padding: '5px 12px', borderRadius: '6px',
                    fontSize: '0.75rem', fontWeight: 700, cursor: draft.trim() ? 'pointer' : 'not-allowed', fontFamily: 'inherit', flexShrink: 0
                  }}
                >
                  {isSent ? '✓ Sent · again' : 'Send'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
