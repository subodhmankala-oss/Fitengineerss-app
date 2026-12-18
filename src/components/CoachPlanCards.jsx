import { useEffect, useRef, useState } from 'react';
import { PlayIcon, PencilIcon, BinIcon, ShareIcon } from './TimerIcons';
import { planSizeLine, doneLine, setsLabel } from '../utils/coachPlanSplit';
import './CoachPlanCards.css';

// Coach → client → Plan tab. Plans the client hasn't done yet are "To do"
// cards; done plans fold to one line that opens that session in History.
// The action pill stays hidden until asked for: tap a To do card (or its
// ···) or a done row's ··· and it unfolds inside the card (no floating
// dropdown). Delete is press-and-hold.

const GREEN = '34, 160, 90';
const HOLD_MS = 1000;

const iconTile = (rgb, size) => ({
  width: size, height: size, borderRadius: '11px', flexShrink: 0,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  background: `rgba(${rgb}, 0.1)`, color: `rgb(${rgb})`,
});

const BarbellIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M2 12h1M6 8v8M9 6v12M9 12h6M15 6v12M18 8v8M21 12h1" />
  </svg>
);
const CheckIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12l5 5L20 7" />
  </svg>
);
const CopyIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </svg>
);
const DotsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
  </svg>
);
const CloseIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

const menuBtn = {
  background: 'none', border: 'none', color: 'var(--text-muted)', padding: '4px',
  cursor: 'pointer', display: 'flex', borderRadius: '8px', flexShrink: 0,
};

// Dark docked pill: Log live, Edit, Duplicate, Share | Delete. Each icon
// names itself only while pressed/hovered (CSS ::after on data-label). The
// bin stays the same element through the hold so the finger never "leaves"
// it: the other buttons swap for the "Keep holding" text around it.
export function PlanActionPill({ onLogLive, onEdit, onCopy, onShare, onShareLink = null, onDelete, stretch = false }) {
  const [hold, setHold] = useState('idle'); // idle | holding | hint
  const startedAt = useRef(0);
  const hintTimer = useRef(null);
  useEffect(() => () => clearTimeout(hintTimer.current), []);

  const stop = (e) => e.stopPropagation();
  const beginHold = (e) => {
    e.stopPropagation();
    if (e.button !== undefined && e.button !== 0) return;
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* not capturable */ }
    clearTimeout(hintTimer.current);
    startedAt.current = Date.now();
    setHold('holding');
  };
  const endHold = (e) => {
    e?.stopPropagation?.();
    if (hold !== 'holding') return;
    // A quick tap teaches the gesture instead of doing nothing silently.
    if (Date.now() - startedAt.current < 350) {
      setHold('hint');
      hintTimer.current = setTimeout(() => setHold('idle'), 1600);
    } else {
      setHold('idle');
    }
  };
  const holdDone = () => {
    if (hold !== 'holding') return;
    setHold('idle');
    onDelete();
  };
  // Keyboard users can't hold: Enter/Space on the bin falls back to a confirm.
  const keyDelete = (e) => {
    e.stopPropagation();
    if (e.detail === 0 && confirm('Delete this workout plan?')) onDelete();
  };

  const danger = hold !== 'idle';
  return (
    <div className={`cpp-pill${danger ? ' is-danger' : ''}`} onClick={stop} onKeyDown={stop}>
      {danger ? (
        <span className="cpp-hold-text" aria-live="polite">
          {hold === 'holding' ? 'Keep holding to delete' : 'Hold the bin to delete'}
        </span>
      ) : (
        <>
          <button type="button" className={`cpp-live${stretch ? ' is-stretch' : ''}`} onClick={onLogLive}>
            <PlayIcon size={13} />Log live
          </button>
          <button type="button" className="cpp-btn" data-label="Edit" style={{ '--cpp-c': '#FAC775', '--cpp-bg': '#FAEEDA', '--cpp-fg': '#633806' }} onClick={onEdit} aria-label="Edit plan">
            <PencilIcon size={17} />
          </button>
          <button type="button" className="cpp-btn" data-label="Duplicate" style={{ '--cpp-c': '#5DCAA5', '--cpp-bg': '#E1F5EE', '--cpp-fg': '#085041' }} onClick={onCopy} aria-label="Duplicate plan">
            <CopyIcon />
          </button>
          <button type="button" className="cpp-btn" data-label="Share" style={{ '--cpp-c': '#85B7EB', '--cpp-bg': '#E6F1FB', '--cpp-fg': '#0C447C' }} onClick={onShare} aria-label="Share plan with other clients">
            <ShareIcon size={17} />
          </button>
          {onShareLink && (
            <button type="button" className="cpp-btn" data-label="Link" style={{ '--cpp-c': '#C4A8F0', '--cpp-bg': '#EEE6FB', '--cpp-fg': '#4A2A86' }} onClick={onShareLink} aria-label="Share a link to the finished workout">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 15l6-6M11 6l.5-.5a5 5 0 0 1 7 7L18 13M13 18l-.5.5a5 5 0 0 1-7-7L6 11" /></svg>
            </button>
          )}
          <span className="cpp-divider" aria-hidden="true" />
        </>
      )}
      <button
        type="button"
        className={`cpp-bin${hold === 'holding' ? ' is-holding' : ''}`}
        aria-label="Delete plan (press and hold)"
        onPointerDown={beginHold}
        onPointerUp={endHold}
        onPointerCancel={endHold}
        onContextMenu={(e) => e.preventDefault()}
        onClick={keyDelete}
      >
        {hold === 'holding' && (
          <svg className="cpp-ring" viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="15" className="cpp-ring-track" />
            <circle cx="18" cy="18" r="15" className="cpp-ring-fill" style={{ animationDuration: `${HOLD_MS}ms` }} onAnimationEnd={holdDone} />
          </svg>
        )}
        <span className="cpp-bin-icon"><BinIcon size={17} /></span>
      </button>
    </div>
  );
}

function ActionsToggle({ open, onToggle }) {
  return (
    <button
      type="button"
      aria-label={open ? 'Close plan actions' : 'Plan actions'}
      aria-expanded={open}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      style={{ ...menuBtn, color: open ? 'var(--accent-text)' : 'var(--text-muted)' }}
    >
      {open ? <CloseIcon /> : <DotsIcon />}
    </button>
  );
}

// Wide desktop: a plan as one column of the board — every exercise with its
// sets × reps, and the action pill always showing.
function PlanBoardCard({ plan, actions }) {
  const exercises = (plan.exercises || []).filter(ex => ex?.name);
  return (
    <div className="coach-plan-todo coach-plan-board">
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
        <div style={iconTile('var(--accent-rgb)', 38)}><span style={{ color: 'var(--accent-text)', display: 'flex' }}><BarbellIcon /></span></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong className="coach-plan-board-name" title={plan.planName}>{plan.planName}</strong>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{planSizeLine(plan)}</span>
        </div>
      </div>
      <ol className="coach-plan-board-list">
        {exercises.map((ex, i) => (
          <li key={`${ex.name}-${i}`}>
            <span className="coach-plan-board-ex">{ex.name}</span>
            <span className="coach-plan-board-sets">{setsLabel(ex)}</span>
          </li>
        ))}
      </ol>
      <PlanActionPill {...actions} stretch />
    </div>
  );
}

export function PlanTodoCard({ plan, menuOpen, dimmed, onToggleMenu, actions, board = false }) {
  const [showAll, setShowAll] = useState(false);
  if (board) return <PlanBoardCard plan={plan} actions={actions} />;
  const names = (plan.exercises || []).map(ex => ex.name).filter(Boolean);
  const shown = showAll ? names : names.slice(0, 4);
  const more = names.length - shown.length;
  return (
    <div
      className={`coach-plan-todo${menuOpen ? ' is-open' : ''}${dimmed ? ' cpp-dimmed' : ''}`}
      // While another card is open, a tap here only closes it (bubbles to the list).
      onClick={(e) => { if (!dimmed) { e.stopPropagation(); onToggleMenu(); } }}
    >
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
        <div style={iconTile('var(--accent-rgb)', 40)}><span style={{ color: 'var(--accent-text)', display: 'flex' }}><BarbellIcon /></span></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ display: 'block', fontSize: '0.9375rem', color: 'var(--text-main)' }}>{plan.planName}</strong>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{planSizeLine(plan)}</span>
        </div>
        <ActionsToggle open={menuOpen} onToggle={onToggleMenu} />
      </div>
      {names.length > 0 && (
        <p style={{ margin: '9px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
          {shown.join(', ')}
          {more > 0 && (
            <button type="button" onClick={(e) => { e.stopPropagation(); setShowAll(true); }} style={{ background: 'none', border: 'none', padding: '0 0 0 4px', color: 'var(--accent-text)', fontWeight: 600, fontSize: '0.75rem', cursor: 'pointer' }}>
              +{more}
            </button>
          )}
        </p>
      )}
      {menuOpen && <PlanActionPill {...actions} stretch />}
    </div>
  );
}

export function PlanDoneRow({ entry, menuOpen, dimmed, onToggleMenu, onOpen, actions }) {
  return (
    <div
      className={`coach-plan-done${menuOpen ? ' is-open' : ''}${dimmed ? ' cpp-dimmed' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => { if (!menuOpen && !dimmed) onOpen(); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && !menuOpen) onOpen(); }}
    >
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
        <div style={iconTile(GREEN, 34)}><CheckIcon /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ display: 'block', fontSize: '0.9375rem', color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.plan.planName}</strong>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{doneLine(entry)}</span>
        </div>
        <ActionsToggle open={menuOpen} onToggle={onToggleMenu} />
      </div>
      {menuOpen && <PlanActionPill {...actions} />}
    </div>
  );
}

export function PlanGroupLabel({ children }) {
  return (
    <div style={{ fontSize: '0.75rem', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted)', margin: '4px 2px 0' }}>
      {children}
    </div>
  );
}
