import { useState } from 'react';
import { PlayIcon, PencilIcon } from './TimerIcons';
import { planSizeLine, doneLine } from '../utils/coachPlanSplit';

// Coach → client → Plan tab. Plans the client hasn't done yet stay open as
// "To do" cards with Log live / Edit / Copy right on them; done plans fold
// to one line that opens that session in History.

const GREEN = '34, 160, 90';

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
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </svg>
);
const DotsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
  </svg>
);

const pillBtn = {
  display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '7px 12px',
  borderRadius: '999px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
  background: 'rgba(var(--fg-rgb), 0.04)', border: '1px solid var(--border-color)', color: 'var(--text-main)',
};
const accentPill = {
  ...pillBtn,
  background: 'rgba(var(--accent-rgb), 0.1)', border: '1px solid rgba(var(--accent-rgb), 0.4)', color: 'var(--accent-text)',
};
const menuBtn = {
  background: 'none', border: 'none', color: 'var(--text-muted)', padding: '4px',
  cursor: 'pointer', display: 'flex', borderRadius: '8px',
};

function MenuButton({ open, onToggle, menu }) {
  return (
    <div style={{ position: 'relative', flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-label="Plan options" aria-expanded={open} onClick={onToggle} style={menuBtn}>
        <DotsIcon />
      </button>
      {open && menu}
    </div>
  );
}

export function PlanTodoCard({ plan, menuOpen, onToggleMenu, menu, onLogLive, onEdit, onCopy }) {
  const [showAll, setShowAll] = useState(false);
  const names = (plan.exercises || []).map(ex => ex.name).filter(Boolean);
  const shown = showAll ? names : names.slice(0, 4);
  const more = names.length - shown.length;
  return (
    <div className="coach-plan-todo" style={{ background: 'var(--bg-card)', border: '1px solid rgba(var(--accent-rgb), 0.4)', borderRadius: '16px', padding: '12px' }}>
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
        <div style={iconTile('var(--accent-rgb)', 40)}><span style={{ color: 'var(--accent-text)', display: 'flex' }}><BarbellIcon /></span></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ display: 'block', fontSize: '0.92rem', color: 'var(--text-main)' }}>{plan.planName}</strong>
          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{planSizeLine(plan)}</span>
        </div>
        <MenuButton open={menuOpen} onToggle={onToggleMenu} menu={menu} />
      </div>
      {names.length > 0 && (
        <p style={{ margin: '9px 0 10px', fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
          {shown.join(', ')}
          {more > 0 && (
            <button type="button" onClick={() => setShowAll(true)} style={{ background: 'none', border: 'none', padding: '0 0 0 4px', color: 'var(--accent-text)', fontWeight: 600, fontSize: '0.78rem', cursor: 'pointer' }}>
              +{more}
            </button>
          )}
        </p>
      )}
      <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap' }}>
        <button type="button" onClick={onLogLive} style={accentPill}><PlayIcon size={13} />Log live</button>
        <button type="button" onClick={onEdit} style={pillBtn}><PencilIcon size={13} />Edit</button>
        <button type="button" onClick={onCopy} style={{ ...pillBtn, padding: '7px 10px' }} aria-label="Copy plan" title="Copy plan"><CopyIcon /></button>
      </div>
    </div>
  );
}

export function PlanDoneRow({ entry, menuOpen, onToggleMenu, menu, onOpen }) {
  return (
    <div
      className="coach-plan-done"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}
      style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '16px', padding: '10px 8px 10px 12px', display: 'flex', gap: '10px', alignItems: 'center', cursor: 'pointer' }}
    >
      <div style={iconTile(GREEN, 34)}><CheckIcon /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <strong style={{ display: 'block', fontSize: '0.88rem', color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.plan.planName}</strong>
        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{doneLine(entry)}</span>
      </div>
      <MenuButton open={menuOpen} onToggle={onToggleMenu} menu={menu} />
    </div>
  );
}

export function PlanGroupLabel({ children }) {
  return (
    <div style={{ fontSize: '0.7rem', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted)', margin: '4px 2px 0' }}>
      {children}
    </div>
  );
}
