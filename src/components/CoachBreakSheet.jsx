import { useState } from 'react';
import { createPortal } from 'react-dom';
import { MAX_BREAK_DAYS, NOTE_MAX, formatBreakDate } from '../utils/clientBreaks';
import { getLocalDateString, shiftLocalDateString } from '../utils/dateUtils';
import './ClientBreak.css';

// "Back next month" on the coach's renewal card: the client has told the
// coach they'll restart later. Sets a break from today to the restart date
// (api/save-user-data.js op=coach-start), so the renewal waits for it
// (utils/renewalBreaks), reminders stop and their level doesn't drop.
const LENGTHS = [
  { days: 14, label: '2 weeks' },
  { days: 30, label: '1 month' },
  { days: 60, label: '2 months' },
];

export default function CoachBreakSheet({ clientName, onSave, onClose }) {
  const today = getLocalDateString();
  const [backDate, setBackDate] = useState(shiftLocalDateString(today, 30));
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const minBack = shiftLocalDateString(today, 1);
  const maxBack = shiftLocalDateString(today, MAX_BREAK_DAYS);
  const canSave = backDate >= minBack && backDate <= maxBack && !saving;
  const firstName = (clientName || 'Client').trim().split(/\s+/)[0];

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError('');
    try {
      await onSave({ backDate, note: note.trim() });
      onClose();
    } catch (e) {
      setError(e.message || 'Could not save. Try again.');
      setSaving(false);
    }
  };

  return createPortal(
    <div className="cb-backdrop" onClick={onClose}>
      <div className="cb-sheet" role="dialog" aria-modal="true" aria-labelledby="cbs-title" onClick={e => e.stopPropagation()}>
        <div className="cb-grip" aria-hidden="true" />
        <h3 id="cbs-title" className="cb-title">{firstName} restarts on</h3>
        <p className="cb-sub">No renewal reminders till then. The card comes back 3 days before.</p>

        <div className="cb-chips">
          {LENGTHS.map(({ days, label }) => {
            const date = shiftLocalDateString(today, days);
            return (
              <button
                key={days}
                type="button"
                className={`cb-chip${!picking && backDate === date ? ' on' : ''}`}
                onClick={() => { setPicking(false); setBackDate(date); }}
              >{label}</button>
            );
          })}
          <button type="button" className={`cb-chip${picking ? ' on' : ''}`} onClick={() => setPicking(true)}>Pick date</button>
        </div>
        {picking && (
          <label className="cb-date">
            <span>Restarts on</span>
            <input
              type="date"
              value={backDate}
              min={minBack}
              max={maxBack}
              onChange={e => e.target.value && setBackDate(e.target.value)}
            />
          </label>
        )}
        <div className="cb-until">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
          Restarts on <b>{formatBreakDate(backDate)}</b>
        </div>

        <label className="cb-label" htmlFor="cbs-note">Note (optional)</label>
        <textarea
          id="cbs-note"
          className="cb-note"
          rows={2}
          maxLength={NOTE_MAX}
          value={note}
          placeholder="Travelling home for the month"
          onChange={e => setNote(e.target.value)}
        />

        {error && <div className="cb-error" role="alert">{error}</div>}

        <button type="button" className="cb-save" disabled={!canSave} onClick={save}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>,
    document.body
  );
}
