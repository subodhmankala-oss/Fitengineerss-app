import React from 'react';

/**
 * The picked bar (2026-12-22): exercises ticked on muscle sheets, across
 * muscles, waiting to go into the workout. Picking from several muscles
 * was always possible (the queue outlives the sheet) but nothing said so,
 * and the sheet's big "Add 1 exercise" button pushed people out after one
 * muscle.
 *
 * variant "sheet": a footer on the muscle sheet — "N picked", the per-muscle
 *   count, then "+ Another muscle" (closes the sheet, back to the body) and
 *   "Add N →".
 * variant "page": floats above the bottom tabs on the body map — the same
 *   head, the picked exercises as removable chips, and one wide Add button.
 *
 * muscleOf: exercise name → the muscle it was picked from (unknown ones just
 * don't show in the "Chest 1 · Back 2" line).
 *
 * live (the coach's Body tab): a coach's tick goes into the client's Live Log
 * straight away, so nothing is waiting to be added — the bar says "N in Live
 * Log" and its button only opens the Live Log ("Open Live Log (N) →"); ✕
 * takes one back out of it.
 */
const pickedSummary = (names, muscleOf = {}) => {
  const counts = new Map();
  names.forEach(n => {
    const m = muscleOf[n.toLowerCase()];
    if (m) counts.set(m, (counts.get(m) || 0) + 1);
  });
  return [...counts].map(([m, c]) => `${m} ${c}`).join(' · ');
};

const PickedBar = ({ names, muscleOf = {}, variant = 'sheet', onAnotherMuscle = null, onAdd, onRemove = null, targetLabel = null, live = false }) => {
  const n = names.length;
  if (!n) return null;
  const summary = pickedSummary(names, muscleOf) || (n === 1 ? names[0] : '');
  const target = targetLabel || 'my workout';

  return (
    <div className={`picked-bar picked-bar--${variant}${live ? ' picked-bar--live' : ''}`} role="region" aria-label={live ? 'Added to the Live Log' : 'Picked exercises'}>
      <div className="picked-bar-head">
        <span className="picked-bar-count">{live ? `${n} in Live Log` : `${n} picked`}</span>
        {summary && <span className="picked-bar-summary">{summary}</span>}
      </div>
      {variant === 'page' && (
        <div className="picked-bar-chips">
          {names.map(name => (
            <span key={name} className="picked-bar-chip">
              {name}
              {onRemove && (
                <button type="button" aria-label={`Remove ${name}`} onClick={() => onRemove(name)}>
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      <div className="picked-bar-actions">
        {variant === 'sheet' && onAnotherMuscle && (
          <button type="button" className="picked-bar-btn picked-bar-btn--ghost" onClick={onAnotherMuscle}>+ Another muscle</button>
        )}
        <button type="button" className="picked-bar-btn picked-bar-btn--go" onClick={onAdd}>
          {live
            ? (variant === 'sheet' ? 'Open Live Log →' : `Open Live Log (${n}) →`)
            : (variant === 'sheet' ? `Add ${n} →` : `Add ${n} exercise${n === 1 ? '' : 's'} to ${target} →`)}
        </button>
      </div>
    </div>
  );
};

export default PickedBar;
