import React, { useEffect, useRef, useState } from 'react';
import { RegionThumbnail } from './MuscleThumbnail';
import '../exerciseRecChips.css';
import { partStatus } from '../../utils/partStatus';

/**
 * "Inside Back" (or Glutes, Biceps… every muscle but Tibialis — see
 * muscleRegions.js) on the muscle detail screen: each region
 * of the muscle — Lats, Trapezius, Mid Back, Rotator Cuff, Lower Back — with
 * its own card: status colour and tag, set dots, and a swipeable row of
 * suggested exercises (hidden once the part is over its range). `focusRegion`
 * (the part of the body diagram that was tapped) is the one open card:
 * every part is listed, but only the open one shows its exercise pills and
 * its status colour; the others are folded grey rows (name, dots, tag) that
 * open when tapped, folding the last (2026-12-22 — every part's exercises
 * at once, with the tapped one only faintly ringed, read as "why all these
 * other exercises?"). Opened without a part (a Muscle Balance tile), every
 * part is open as before.
 *
 * onAddExercise (client's own view only): suggestions become tick-chips
 * that queue the exercise for their workout; onGoToWorkout then offers a
 * shortcut to the logger. The coach's view of a client passes them too,
 * adding to that client's Live Log, with addTargetLabel ("the Live Log")
 * naming where the exercise goes.
 *
 * addedNames is the parent's real list (the client's queue / the Live Log),
 * so a chip ticked on Back still shows ✓ after opening Chest, and tapping a
 * ✓ chip again un-ticks it through onRemoveExercise. addedCount overrides
 * the "N added" count (the client's whole queue, across every muscle).
 */
const MuscleRegionBreakdown = ({ muscle, regions, focusRegion = null, onAddExercise = null, onRemoveExercise = null, addedNames = [], addedCount = null, onGoToWorkout = null, addTargetLabel = null }) => {
  const added = new Set(addedNames.map(n => n.toLowerCase()));
  const focusRef = useRef(null);
  // The open part: the tapped one, then whichever folded row was tapped.
  // Reset when a different part is tapped on the body.
  const [picked, setPicked] = useState(focusRegion);
  const [pickedFrom, setPickedFrom] = useState(focusRegion);
  if (pickedFrom !== focusRegion) { setPickedFrom(focusRegion); setPicked(focusRegion); }
  const open = regions.some(r => r.id === picked) ? picked : null;

  useEffect(() => {
    if (!focusRegion) return undefined;
    // Wait for the sheet's slide-up so the scroll measures final layout.
    const t = setTimeout(() => focusRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 320);
    return () => clearTimeout(t);
  }, [focusRegion]);

  if (!regions.length) return null;

  const toggle = (name) => {
    if (!added.has(name.toLowerCase())) onAddExercise(name);
    else onRemoveExercise?.(name);
  };
  const sheetSuggestions = new Set(regions.flatMap(r => r.suggestions.map(n => n.toLowerCase())));
  const count = addedCount ?? [...sheetSuggestions].filter(n => added.has(n)).length;

  return (
    <div className="detail-section">
      <span className="detail-section-title">Inside {muscle}</span>
      <div className="detail-region-list">
        {regions.map((r, idx) => {
          const status = partStatus(r);
          const folded = Boolean(open) && r.id !== open;
          const color = folded ? '#94a3b8' : (status?.color ?? '#64748b');
          const hasSuggestions = r.suggestions.length > 0 && status && status.key !== 'over';
          const openIt = () => setPicked(r.id);
          return (
            <div
              key={r.id}
              ref={r.id === open ? focusRef : undefined}
              className={`detail-region-row${folded ? ' folded' : ''}`}
              style={{ '--status-color': color, '--row-delay': `${idx * 60}ms` }}
            >
              <div
                className="detail-region-head"
                {...(folded ? {
                  role: 'button', tabIndex: 0, 'aria-expanded': false, 'aria-label': `Show ${r.id} exercises`,
                  onClick: openIt,
                  onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openIt(); } },
                } : {})}
              >
                {r.id !== 'Other' && (
                  <span className="detail-region-icon">
                    <RegionThumbnail region={r.id} color={color} size={44} />
                  </span>
                )}
                <span className="detail-region-main">
                  <span className="detail-region-name">{r.id}</span>
                  {status ? (
                    <span className="detail-region-dots" role="img" aria-label={`${r.sets} of ${status.dots} sets`}>
                      {Array.from({ length: status.dots }, (_, i) => <i key={i} className={i < status.filled ? 'on' : ''} />)}
                      {status.extra > 0 && <b>+{status.extra}</b>}
                    </span>
                  ) : (
                    <span className="detail-region-sets">{r.sets} {r.sets === 1 ? 'set' : 'sets'}</span>
                  )}
                </span>
                {status && <span className="detail-region-tag">{status.tag}</span>}
                {open && <span className="detail-region-chev" aria-hidden="true" />}
              </div>
              {/* Same chips as the logger's exercise history sheet
                  (ExerciseHistoryModal's "Same muscle, try these"). Kept on
                  the page while folded so the row can slide open and shut
                  (grid rows 0fr <-> 1fr); inert + aria-hidden then. */}
              {hasSuggestions && (
                <div className="detail-region-chips-wrap" aria-hidden={folded || undefined} inert={folded || undefined}>
                  <div className="detail-region-chips-clip">
                    <div className="detail-region-chips">
                      {r.suggestions.map(name => {
                        if (!onAddExercise) return <span key={name} className="ex-history-rec-chip">{name}</span>;
                        const isAdded = added.has(name.toLowerCase());
                        return (
                          <button
                            key={name}
                            type="button"
                            className={`ex-history-rec-chip ex-history-rec-chip--tap ${isAdded ? 'detail-region-chip--on' : ''}`}
                            aria-pressed={isAdded}
                            disabled={isAdded && !onRemoveExercise}
                            title={isAdded ? `Remove ${name}` : `Add ${name}`}
                            onClick={() => toggle(name)}
                          >
                            {isAdded ? '✓' : '+'} {name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {count > 0 && onGoToWorkout && (
        <>
          <p className="detail-region-line" style={{ textAlign: 'center', marginTop: '10px' }}>
            <strong>{count} exercise{count === 1 ? '' : 's'} added in total.</strong> Check them under the heading, then add to {addTargetLabel || 'your workout'}.
          </p>
          <button type="button" className="detail-region-go" onClick={onGoToWorkout}>
            {`Add ${count} exercise${count === 1 ? '' : 's'} to ${addTargetLabel || 'my workout'} →`}
          </button>
        </>
      )}
    </div>
  );
};

export default MuscleRegionBreakdown;
