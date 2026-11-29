import { useState } from 'react';
import { createPortal } from 'react-dom';
import { BREAK_REASONS, formatBreakDate } from '../utils/clientBreaks';
import { LEVELS, levelKey, profileRows, storedLevel } from '../utils/coachClientProfile';
import './CoachClientProfile.css';

// The coach's Profile tab for a client (phones, 2026-11-29). The photo in its
// program ring, name, last workout and sessions sit in the header above; this
// is the rest: WhatsApp + Chat, one plain list of details, Edit details
// (level + injuries, the same client_training_profiles row the AI builder
// uses), the client's break when they're on one, and Unattach.

const Icon = ({ children, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export default function CoachClientProfile({
  hero, client, level, savedLevel, weight, injuries, plan, onEditPlan,
  hasPhone, onWhatsapp, canChat, onChat,
  onSaveDetails, activeBreak, joinedLabel, onUnattach, unattaching = false,
}) {
  const [editOpen, setEditOpen] = useState(false);
  const rows = profileRows({ client, level, weight, injuries, plan });
  return (
    <div className="ccp">
      {hero && (
        <div className="ccp-card ccp-hero">
          {hero.photo}
          <h4>{client.userName}</h4>
          <p>{hero.lastLine}</p>
          {hero.sessionsLabel && (
            <button type="button" className="ccp-sessions" onClick={onEditPlan}>{hero.sessionsLabel}</button>
          )}
        </div>
      )}
      <div className="ccp-actions">
        <button
          type="button"
          className="ccp-btn is-wa"
          onClick={onWhatsapp}
          title={hasPhone ? undefined : 'No phone number saved — WhatsApp will ask who to send it to'}
        >
          <Icon><path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21" /><path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" /></Icon>
          WhatsApp
        </button>
        {canChat && (
          <button type="button" className="ccp-btn is-chat" onClick={onChat}>
            <Icon><path d="M8 9h8M8 13h6" /><path d="M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3v-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z" /></Icon>
            Chat
          </button>
        )}
      </div>

      <dl className="ccp-card ccp-list">
        {rows.map(([k, v]) => (
          <div key={k} className="ccp-row">
            <dt>{k}</dt>
            <dd>
              {k === 'Plan' && onEditPlan
                ? <button type="button" className="ccp-link" onClick={onEditPlan}>{v}</button>
                : v}
            </dd>
          </div>
        ))}
      </dl>

      <button type="button" className="ccp-card ccp-nav" onClick={() => setEditOpen(true)}>
        <Icon><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></Icon>
        <span>Edit details</span>
        <Icon size={14}><path d="m9 6 6 6-6 6" /></Icon>
      </button>

      {activeBreak && (
        <div className="ccp-card ccp-nav is-static" style={{ '--break-tint': BREAK_REASONS[activeBreak.reason]?.color }}>
          <Icon><path d="M9 5v14M15 5v14" /></Icon>
          <span>
            Taking a break
            <small>{BREAK_REASONS[activeBreak.reason]?.status} · back {formatBreakDate(activeBreak.backDate)}{activeBreak.note ? ` · "${activeBreak.note}"` : ''}</small>
          </span>
        </div>
      )}

      <div className="ccp-foot">
        <span>{joinedLabel}</span>
        <button type="button" className="ccp-unattach" disabled={unattaching} onClick={onUnattach}>Unattach</button>
      </div>

      {editOpen && (
        <EditDetailsSheet
          initialLevel={levelKey(savedLevel)}
          initialInjuries={injuries || ''}
          onClose={() => setEditOpen(false)}
          onSave={async (next) => { await onSaveDetails(next); setEditOpen(false); }}
        />
      )}
    </div>
  );
}

function EditDetailsSheet({ initialLevel, initialInjuries, onClose, onSave }) {
  const [lvl, setLvl] = useState(initialLevel);
  const [inj, setInj] = useState(initialInjuries);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave({ experienceLevel: storedLevel(lvl), injuries: inj.trim() });
    } catch {
      setError("Couldn't save. Try again.");
      setSaving(false);
    }
  };
  return createPortal(
    <div className="ccp-sheet-back" onClick={onClose}>
      <div className="ccp-sheet" role="dialog" aria-label="Edit details" onClick={e => e.stopPropagation()}>
        <div className="ccp-sheet-head">
          <strong>Edit details</strong>
          <button type="button" className="ccp-x" aria-label="Close" onClick={onClose}>
            <Icon><path d="M6 6l12 12M18 6 6 18" /></Icon>
          </button>
        </div>
        <label className="ccp-label">Level</label>
        <div className="ccp-levels">
          {LEVELS.map(l => (
            <button
              key={l.key}
              type="button"
              className={`ccp-level is-${l.key}${lvl === l.key ? ' is-on' : ''}`}
              aria-pressed={lvl === l.key}
              onClick={() => setLvl(l.key)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <label className="ccp-label" htmlFor="ccp-injuries">Injuries</label>
        <textarea
          id="ccp-injuries"
          className="ccp-input"
          rows={3}
          maxLength={300}
          placeholder="Left knee — no deep squats"
          value={inj}
          onChange={e => setInj(e.target.value)}
        />
        {error && <p className="ccp-error">{error}</p>}
        <button type="button" className="ccp-save" disabled={saving} onClick={save}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>,
    document.body
  );
}
