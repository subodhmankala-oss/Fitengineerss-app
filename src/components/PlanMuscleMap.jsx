import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import MuscleHeatMap from './MuscleAnalytics/MuscleHeatMap';
import MuscleDetailModal from './MuscleAnalytics/MuscleDetailModal';
import PickedBar from './MuscleAnalytics/PickedBar';
import databaseService from '../services/databaseService';
import { getHeatMapTier } from '../utils/muscleAnalytics';
import { subscribeCatalogMuscles } from '../utils/muscleGroups';
import { getWeekMuscleView } from '../utils/weekMuscleView';
import { getWeakMuscles, planFromPicks, plannedSetsFor } from '../utils/weakMusclePlan';
import './PlanMuscleMap.css';

// Coach → client → Plan tab (2026-12-25): this week's whole heat map on top
// of the plans. It picks exactly like the Body tab: tap a muscle, its sheet
// opens, tick exercises there, and the picked bar puts them in a new plan
// (the normal plan editor, nothing saved yet).

const FOLD_KEY = 'coachPlanMapFolded';
const TARGET_LABEL = 'a new plan';
const LEGEND = [['#64748b', 'Not trained'], ['#3b82f6', 'Low'], ['#10b981', 'On target'], ['#f97316', 'High']];

const CheckIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
);

export default function PlanMuscleMap({ savedLogs, liveRows, today, level, loading = false, wide = false, onMakePlan }) {
  const [folded, setFolded] = useState(() => {
    try { return localStorage.getItem(FOLD_KEY) === '1'; } catch { return false; }
  });
  const toggleFold = () => setFolded(f => {
    try { localStorage.setItem(FOLD_KEY, f ? '0' : '1'); } catch { /* private mode: just not remembered */ }
    return !f;
  });
  const [open, setOpen] = useState(null); // { muscle, region } — the sheet
  const [picked, setPicked] = useState([]);
  const [muscleOf, setMuscleOf] = useState({}); // exercise → muscle ticked under
  const [making, setMaking] = useState(false);

  // Exercises only the admin catalog knows map to a muscle once it loads.
  const [catalogVersion, setCatalogVersion] = useState(0);
  useEffect(() => {
    const unsub = subscribeCatalogMuscles(() => setCatalogVersion(v => v + 1));
    databaseService.getExerciseLibrary().catch(() => {});
    return unsub;
  }, []);

  const view = useMemo(() => {
    void catalogVersion;
    return getWeekMuscleView(savedLogs, liveRows, today, level);
  }, [savedLogs, liveRows, today, level, catalogVersion]);
  const weak = useMemo(() => getWeakMuscles(view.statsAll), [view]);

  const add = (name) => {
    setPicked(p => (p.some(n => n.toLowerCase() === name.toLowerCase()) ? p : [...p, name]));
    setMuscleOf(m => ({ ...m, [name.toLowerCase()]: open.muscle }));
  };
  const remove = (name) => setPicked(p => p.filter(n => n.toLowerCase() !== name.toLowerCase()));
  const countFor = (muscle) => picked.filter(n => muscleOf[n.toLowerCase()] === muscle).length;

  const make = async () => {
    if (making) return;
    setMaking(true);
    try {
      await onMakePlan(planFromPicks(view, picked, muscleOf));
    } finally {
      setMaking(false);
    }
  };

  const summary = loading ? 'Loading…' : weak.length === 0 ? 'All on target' : `${weak.length} need work`;

  return (
    <section className={`plan-map${wide ? ' is-wide' : ''}`} aria-label="Muscle heat map">
      <button type="button" className="plan-map-head" aria-expanded={!folded} onClick={toggleFold}>
        <strong>Muscle heat map</strong>
        <span className="plan-map-sum">{summary}</span>
        <svg className={`plan-map-arrow${folded ? '' : ' is-open'}`} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>

      {!folded && (
        <div className={`plan-map-body${loading ? ' is-loading' : ''}`}>
          <p className="plan-map-hint">This week. Tap a muscle to choose its exercises.</p>
          <div className="plan-map-cols">
            <div className="plan-map-figures">
              <MuscleHeatMap bothSides muscleStats={view.statsAll} regionSplit={view.regionSplit} onSelectMuscle={(muscle, region = null) => setOpen({ muscle, region })} />
            </div>
            <div className="plan-map-side">
              <div className="plan-map-legend">
                {LEGEND.map(([color, label]) => <span key={label}><i style={{ background: color }} />{label}</span>)}
              </div>
              <div className="plan-map-chips">
                {weak.map(stat => {
                  const count = countFor(stat.muscle);
                  return (
                    <button key={stat.muscle} type="button" className={`plan-map-chip${count ? ' is-on' : ''}`} onClick={() => setOpen({ muscle: stat.muscle, region: null })}>
                      {count ? <CheckIcon /> : <i style={{ background: getHeatMapTier(stat).color }} />}
                      {stat.muscle} <small>{count ? `${count} picked` : `${stat.sets}/${stat.target}`}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* The Body tab's own sheet and picked bar, in the app frame like there. */}
      {createPortal(
        <>
          {picked.length > 0 && (
            <div className="plan-map-picked">
              <PickedBar variant="page" names={picked} muscleOf={muscleOf} onAdd={make} onRemove={remove} targetLabel={TARGET_LABEL} />
            </div>
          )}
          {open && (
            <MuscleDetailModal
              level={level} muscle={open.muscle} focusRegion={open.region} logs={view.all}
              weekStart={view.start} weekEnd={view.end} onClose={() => setOpen(null)}
              onAddExercise={add} onRemoveExercise={remove} addedNames={picked} addedCount={picked.length}
              onGoToWorkout={make} addTargetLabel={TARGET_LABEL} pickedNames={picked} pickedMuscleOf={muscleOf}
            />
          )}
        </>,
        document.querySelector('.app-container') || document.body
      )}
    </section>
  );
}

/** Editor strip: what the plan adds to each picked muscle, live as it's edited. */
export function PlanMuscleSummary({ muscles, exercises }) {
  return (
    <div className="plan-map-goal">
      <span className="plan-map-goal-title">Sets this week after this plan</span>
      <div className="plan-map-chips">
        {muscles.map(({ muscle, sets, target }) => (
          <span key={muscle} className="plan-map-chip is-on">
            {muscle} <small>{sets} → {Math.round((sets + plannedSetsFor(exercises, muscle)) * 100) / 100} of {target}</small>
          </span>
        ))}
      </div>
    </div>
  );
}
