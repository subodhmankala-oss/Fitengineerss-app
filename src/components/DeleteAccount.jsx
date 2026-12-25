// "Delete account" for clients and coaches (Profile → Account). Google Play
// and the App Store require that anyone who can sign up can also delete their
// account from inside the app. The server side is api/_deleteAccount.js.
import { useState } from 'react';
import databaseService from '../services/databaseService';
import { publicOrigin } from '../native/platform';
import './DeleteAccount.css';

const WORD = 'DELETE';

export default function DeleteAccount({ role = 'client', handleLogout }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = typed.trim().toUpperCase() === WORD && !busy;

  const close = () => { if (busy) return; setOpen(false); setTyped(''); setError(''); };

  const confirm = async () => {
    if (!ready) return;
    setBusy(true); setError('');
    try {
      await databaseService.deleteMyAccount(WORD);
      alert('Your account and data have been deleted.');
      try { await handleLogout?.(); } finally { window.location.replace('/'); }
    } catch (e) {
      setError(e?.message || 'Could not delete your account. Try again.');
      setBusy(false);
    }
  };

  return (
    <>
      <div className="da-links">
        <a className="da-privacy" href={`${publicOrigin()}/privacy`} target="_blank" rel="noopener noreferrer">Privacy policy</a>
        <a className="da-privacy" href={`${publicOrigin()}/licenses`} target="_blank" rel="noopener noreferrer">Licenses</a>
        <button type="button" className="da-open" onClick={() => setOpen(true)}>Delete account</button>
      </div>

      {open && (
        <div className="da-overlay" role="dialog" aria-modal="true" aria-labelledby="da-title" onClick={close}>
          <div className="da-sheet" onClick={e => e.stopPropagation()}>
            <h3 id="da-title" className="da-title">Delete your account?</h3>
            <p className="da-text">
              {role === 'coach'
                ? 'This permanently deletes your coach account, your plans, templates, payments records and chats. Your clients keep their own accounts but will no longer be connected to you.'
                : 'This permanently deletes your account and everything in it: workouts, plans, body measurements, meal checks, photos and chats.'}
            </p>
            <p className="da-text da-text--strong">This can’t be undone.</p>
            <label className="da-label" htmlFor="da-input">Type <b>{WORD}</b> to confirm</label>
            <input
              id="da-input" className="da-input" value={typed} autoComplete="off" autoCapitalize="characters"
              onChange={e => setTyped(e.target.value)} disabled={busy} placeholder={WORD}
            />
            {error && <p className="da-error">{error}</p>}
            <div className="da-actions">
              <button type="button" className="da-cancel" onClick={close} disabled={busy}>Cancel</button>
              <button type="button" className="da-confirm" onClick={confirm} disabled={!ready}>
                {busy ? 'Deleting…' : 'Delete forever'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
