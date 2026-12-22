import React, { useMemo, useState } from 'react';
import StatsStrip from '../StatsStrip';
import MuscleThumbnail from './MuscleThumbnail';
import PickedBar from './PickedBar';
import MuscleRegionBreakdown from './MuscleRegionBreakdown';
import { getRegionBreakdownForMuscle } from '../../utils/muscleRegions';
import { shiftLocalDateString, getLocalDateString } from '../../utils/dateUtils';
import {
  getWeeklyMuscleStats, getExerciseBreakdownForMuscle, getBestLiftForMuscle,
  getPersonalRecordsForMuscle, getWeeklySetsTrendForMuscle, getMuscleGrowthScore,
  getMuscleRecovery, getHeatMapTier, RECOMMENDED_EXERCISES
} from '../../utils/muscleAnalytics';

// Compact hand-rolled SVG bar chart — matches the app's existing convention
// of inline SVG charts (see WorkoutProgressDashboard's weekly/monthly charts)
// rather than pulling in a charting library for one small sparkline.
const TrendSparkline = ({ weeks }) => {
  const width = 280, height = 70, barGap = 6;
  const barWidth = (width - barGap * (weeks.length - 1)) / weeks.length;
  const maxSets = Math.max(1, ...weeks.map(w => w.sets));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="detail-trend-svg" role="img" aria-label="Weekly sets trend, last 6 weeks">
      {weeks.map((w, i) => {
        const barHeight = Math.max(2, (w.sets / maxSets) * (height - 16));
        const x = i * (barWidth + barGap);
        const y = height - barHeight;
        const isLatest = i === weeks.length - 1;
        return (
          <g key={w.weekStart}>
            <rect x={x} y={y} width={barWidth} height={barHeight} rx={3} fill={isLatest ? 'var(--accent-text)' : 'rgba(148,163,184,0.35)'} />
            <text x={x + barWidth / 2} y={height - barHeight - 4} textAnchor="middle" className="detail-trend-label">{w.sets}</text>
          </g>
        );
      })}
    </svg>
  );
};

/**
 * Section 9 — Muscle Detail Screen. Implemented as a bottom-sheet overlay
 * (not a new route/screen) — this app has no URL router, only tab state, so
 * a modal keeps the interaction native to how every other detail view here
 * already works (ExercisePickerModal, Form Guide sheet, payment modal).
 * Opened by tapping a Section 1 card or a Section 2 heat map region.
 */
const MuscleDetailModal = ({ muscle, logs, onClose, focusRegion = null, weekStart: browsedStart = null, weekEnd: browsedEnd = null, onAddExercise = null, onRemoveExercise = null, addedNames = [], addedCount = null, onGoToWorkout = null, addTargetLabel = null, level = null, pickedNames = null, pickedMuscleOf = {}, pickedLive = false }) => {
  const now = useMemo(() => new Date(), []);
  // The week the analytics page is showing (so a part colored on the heat map
  // for Sept 7–13 opens with Sept 7–13's numbers), else the last 7 days.
  // `todayStr` is that week's last day; the trend and growth score end there
  // too. Recovery stays "right now".
  const todayStr = useMemo(() => browsedEnd || getLocalDateString(now), [browsedEnd, now]);
  const weekStart = useMemo(() => browsedStart || shiftLocalDateString(todayStr, -6), [browsedStart, todayStr]);
  const monthStart = useMemo(() => shiftLocalDateString(todayStr, -29), [todayStr]);
  // A past week reads "that week" instead of "this week".
  const pastWeek = Boolean(browsedEnd) && browsedEnd < getLocalDateString(now);
  const weekWord = pastWeek ? 'that week' : 'this week';
  const weekEndDate = useMemo(() => (browsedEnd ? new Date(`${browsedEnd}T12:00:00`) : now), [browsedEnd, now]);

  // getWeeklyMuscleStats is a generic range aggregator despite its name —
  // reused here with a 30-day window for "Monthly Sets" (see muscleAnalytics.js).
  const weeklyStat = useMemo(() => getWeeklyMuscleStats(logs, weekStart, todayStr, { includeUntrained: true, level }).find(m => m.muscle === muscle), [logs, weekStart, todayStr, muscle, level]);
  const monthlyStat = useMemo(() => getWeeklyMuscleStats(logs, monthStart, todayStr, { includeUntrained: true, level }).find(m => m.muscle === muscle), [logs, monthStart, todayStr, muscle, level]);
  const breakdown = useMemo(() => getExerciseBreakdownForMuscle(logs, muscle, weekStart, todayStr), [logs, muscle, weekStart, todayStr]);
  const bestLift = useMemo(() => getBestLiftForMuscle(logs, muscle), [logs, muscle]);
  const personalRecords = useMemo(() => getPersonalRecordsForMuscle(logs, muscle, 3), [logs, muscle]);
  const trend = useMemo(() => getWeeklySetsTrendForMuscle(logs, muscle, 6, weekEndDate), [logs, muscle, weekEndDate]);
  const growth = useMemo(() => getMuscleGrowthScore(logs, muscle, weekEndDate, level), [logs, muscle, weekEndDate, level]);
  const recovery = useMemo(() => getMuscleRecovery(logs, muscle, now), [logs, muscle, now]);
  const regions = useMemo(() => getRegionBreakdownForMuscle(logs, muscle, weekStart, todayStr, { level }), [logs, muscle, weekStart, todayStr, level]);

  // Closing is animated: the sheet slides back down and the backdrop fades
  // out BEFORE the parent unmounts this component (the parent just does
  // `{selectedMuscle && <MuscleDetailModal .../>}`, which would otherwise
  // remove it instantly with no exit transition). 260ms matches the CSS
  // close-animation duration below.
  const [isClosing, setIsClosing] = useState(false);
  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(onClose, 260);
  };

  if (!muscle || !weeklyStat) return null;
  const tier = getHeatMapTier(weeklyStat);

  // Remaining sets to reach the weekly target, split across up to 3 of the
  // muscle's recommended exercises (~3 sets each, remainder to the first ones).
  const setsLeft = Math.max(0, weeklyStat.target - weeklyStat.sets);
  const recExercises = RECOMMENDED_EXERCISES[muscle] || [];
  const planCount = Math.min(recExercises.length, Math.max(1, Math.ceil(setsLeft / 3)));
  const plan = setsLeft > 0
    ? recExercises.slice(0, planCount).map((name, i) => ({
        name,
        sets: Math.floor(setsLeft / planCount) + (i < setsLeft % planCount ? 1 : 0)
      }))
    : [];
  const added = new Set(addedNames.map(n => n.toLowerCase()));
  const recCount = addedCount ?? recExercises.filter(n => added.has(n.toLowerCase())).length;
  const recSummary = setsLeft > 0
    ? <><strong>{setsLeft} more set{setsLeft === 1 ? '' : 's'}</strong> to hit your weekly target of {weeklyStat.target} (ideal range {weeklyStat.min}–{weeklyStat.max}).</>
    : weeklyStat.sets > weeklyStat.max
      ? <>You're past the {weeklyStat.min}–{weeklyStat.max} set range ({weeklyStat.sets} sets) — ease off and let {muscle} recover.</>
      : <>Weekly target of {weeklyStat.target} sets reached ({weeklyStat.sets} done). Nice work.</>;

  // The picked bar (PickedBar) replaces the in-list Add buttons: it sits
  // under the scrolling body and offers "+ Another muscle" too.
  const showBar = Boolean(pickedNames && pickedNames.length > 0 && onGoToWorkout);

  return (
    <div className={`muscle-detail-backdrop ${isClosing ? 'closing' : ''}`} onClick={handleClose}>
      <div className={`muscle-detail-sheet ${isClosing ? 'closing' : ''}`} onClick={e => e.stopPropagation()}>
        <div className="muscle-detail-handle" />

        <div className="muscle-detail-header">
          <span className="muscle-detail-icon" style={{ '--status-color': tier.color }}>
            <MuscleThumbnail muscle={muscle} color="var(--status-color)" size={52} />
          </span>
          <div className="muscle-detail-title-group">
            <h3>{muscle}</h3>
            <span className="muscle-status-pill" style={{ color: tier.color }}>{tier.label} {weekWord}</span>
          </div>
          <button type="button" className="muscle-detail-close" onClick={handleClose} aria-label="Close">✕</button>
        </div>

        <div className="muscle-detail-body">
          {/* Same strip as the Muscles header and Daily/Monthly tabs. */}
          <StatsStrip items={[
            { icon: 'sets', label: 'sets/wk', value: weeklyStat.sets },
            { icon: 'month', label: 'sets/mo', value: monthlyStat ? monthlyStat.sets : weeklyStat.sets },
            { icon: 'volume', label: 'kg/wk', value: weeklyStat.volume },
            recovery
              ? { icon: 'recovery', label: 'recovery', value: recovery.percent, suffix: '%' }
              : { icon: 'recovery', label: 'recovery', text: 'N/A' },
          ]} />

          {recovery && (
            <p className="detail-meta-line">Last trained {recovery.hoursSince < 24 ? `${recovery.hoursSince}h ago` : `${Math.floor(recovery.hoursSince / 24)}d ago`} · {recovery.bucket.label}</p>
          )}

          {/* Muscles with parts: just the whole-muscle "sets still needed"
              line here — each part below has its own target and exercises,
              so a second whole-muscle exercise plan would only disagree. */}
          {regions.length > 0 && <p className="detail-rec-summary">{recSummary}</p>}

          <MuscleRegionBreakdown muscle={muscle} regions={regions} focusRegion={focusRegion} onAddExercise={onAddExercise} onRemoveExercise={onRemoveExercise} addedNames={addedNames} addedCount={addedCount} onGoToWorkout={showBar ? null : onGoToWorkout} addTargetLabel={addTargetLabel} />

          {/* No parts (Tibialis): recommended exercises + sets still needed */}
          {regions.length === 0 && (
          <div className="detail-section">
            <span className="detail-section-title">Recommended This Week</span>
            <p className="detail-rec-summary">{recSummary}</p>
            {recExercises.length > 0 && onAddExercise && (
              <p className="detail-region-line">Tap to add to {addTargetLabel || 'your workout'}.</p>
            )}
            {recExercises.length > 0 && (
              <div className="detail-rec-list">
                {(plan.length > 0 ? plan : recExercises.map(name => ({ name, sets: 0 }))).map(ex => {
                  if (!onAddExercise) {
                    return (
                      <div key={ex.name} className="detail-rec-row">
                        <span className="detail-exercise-name">{ex.name}</span>
                        {ex.sets > 0 && <span className="detail-exercise-sets">{ex.sets} sets</span>}
                      </div>
                    );
                  }
                  // Same add/un-add toggle as the part chips in MuscleRegionBreakdown.
                  const isAdded = added.has(ex.name.toLowerCase());
                  return (
                    <button
                      key={ex.name}
                      type="button"
                      className={`detail-rec-row detail-rec-row--tap${isAdded ? ' on' : ''}`}
                      aria-pressed={isAdded}
                      disabled={isAdded && !onRemoveExercise}
                      title={isAdded ? `Remove ${ex.name}` : `Add ${ex.name}`}
                      onClick={() => (isAdded ? onRemoveExercise?.(ex.name) : onAddExercise(ex.name))}
                    >
                      <span className="detail-exercise-name"><span className="detail-rec-mark">{isAdded ? '✓' : '+'}</span>{ex.name}</span>
                      {ex.sets > 0 && <span className="detail-exercise-sets">{ex.sets} sets</span>}
                    </button>
                  );
                })}
              </div>
            )}
            {recCount > 0 && onGoToWorkout && !showBar && (
              <button type="button" className="detail-region-go" onClick={onGoToWorkout}>
                {`Add ${recCount} exercise${recCount === 1 ? '' : 's'} to ${addTargetLabel || 'my workout'} →`}
              </button>
            )}
          </div>
          )}

          {/* Progress Trend */}
          <div className="detail-section">
            <span className="detail-section-title">Progress Trend (last 6 weeks)</span>
            <TrendSparkline weeks={trend} />
          </div>

          {/* Exercises + Exercise Contribution */}
          <div className="detail-section">
            <span className="detail-section-title">Exercises {pastWeek ? 'That Week' : 'This Week'}</span>
            {breakdown.length === 0 ? (
              <p className="detail-empty-line">No exercises logged for {muscle} {weekWord}.</p>
            ) : (
              <div className="detail-exercise-list">
                {breakdown.map(ex => (
                  <div key={ex.exerciseName} className="detail-exercise-row">
                    <div className="detail-exercise-row-top">
                      <span className="detail-exercise-name">{ex.exerciseName}</span>
                      <span className="detail-exercise-sets">{ex.sets} sets</span>
                    </div>
                    <div className="detail-contribution-track">
                      <div className="detail-contribution-fill" style={{ width: `${ex.contributionPercent}%` }} />
                    </div>
                    <span className="detail-contribution-label">{ex.contributionPercent}% of weekly volume · {ex.maxWeight}kg max</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Best Lift + Personal Records */}
          <div className="detail-section">
            <span className="detail-section-title">Best Lift (all-time)</span>
            {bestLift ? (
              <p className="detail-best-lift">{bestLift.exerciseName} — {bestLift.weight}kg × {bestLift.reps}</p>
            ) : (
              <p className="detail-empty-line">No lifts recorded yet.</p>
            )}

            {personalRecords.length > 0 && (
              <div className="detail-pr-list">
                {personalRecords.map(pr => (
                  <span key={pr.exerciseName} className="detail-pr-chip">{pr.exerciseName}: {pr.weight}kg × {pr.reps}</span>
                ))}
              </div>
            )}
          </div>

          {/* Estimated Growth Score */}
          <div className="detail-section">
            <span className="detail-section-title">Estimated Growth Score</span>
            <div className="detail-growth-score-row">
              <strong className="detail-growth-score-value">{growth.score}</strong>
              <span className="detail-growth-score-max">/100</span>
            </div>
            <p className="detail-growth-caption">
              Based on this week's volume adherence, training frequency, and week-over-week strength trend —
              not a measurement of actual muscle growth (this app doesn't track body composition).
            </p>
          </div>
        </div>
        {showBar && (
          <PickedBar variant="sheet" names={pickedNames} muscleOf={pickedMuscleOf} onAnotherMuscle={handleClose} onAdd={onGoToWorkout} targetLabel={addTargetLabel} live={pickedLive} />
        )}
      </div>
    </div>
  );
};

export default MuscleDetailModal;
