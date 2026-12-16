import { useEffect, useState } from 'react';
import { getWhatsNewFor, markWhatsNewSeen } from '../data/whatsNewData';

// Shared "What's New" list body — used inside both ClientProfile's and
// CoachProfile's own sub-page shell (back header etc. stay with the caller
// so each keeps its own back-navigation), so the changelog itself is
// authored once in whatsNewData.js and never drifts between the two sides.
const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

// Show the newest PAGE_SIZE entries, then "Show more" reveals the next batch.
const PAGE_SIZE = 10;

export default function WhatsNewList({ audience }) {
  const entries = getWhatsNewFor(audience);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Actually viewing this list is what clears the "new" dot elsewhere (e.g.
  // the coach sidebar) — marks the instant the list mounts, not just when
  // its parent nav item was tapped, so scrolling in without reading nothing
  // still counts (same "seen" semantics as every other unread indicator in
  // the app, e.g. coach_notes' read_at).
  useEffect(() => {
    markWhatsNewSeen(audience);
  }, [audience]);
  if (entries.length === 0) {
    return (
      <div className="cp-form-card" style={{ padding: '18px 16px' }}>
        <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>Nothing new to show yet — check back soon.</div>
      </div>
    );
  }
  const remaining = entries.length - visibleCount;
  return (
    <div className="cp-form-card" style={{ padding: '4px 0' }}>
      {entries.slice(0, visibleCount).map((entry, idx) => (
        <div
          key={`${entry.date}-${entry.title}`}
          style={{ padding: '14px 16px', borderTop: idx > 0 ? '1px solid rgba(var(--fg-rgb), 0.06)' : 'none' }}
        >
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--accent-text)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {fmtDate(entry.date)}
          </div>
          <div style={{ fontSize: '0.9375rem', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>{entry.title}</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '3px', lineHeight: 1.5 }}>{entry.description}</div>
        </div>
      ))}
      {remaining > 0 && (
        <button
          type="button"
          onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
          style={{
            display: 'block', width: '100%', padding: '14px 16px', background: 'none', border: 'none',
            borderTop: '1px solid rgba(var(--fg-rgb), 0.06)', color: 'var(--accent-text)',
            fontSize: '0.8125rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
          }}
        >
          Show {Math.min(PAGE_SIZE, remaining)} more
        </button>
      )}
    </div>
  );
}
