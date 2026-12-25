import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import MuscleHeatMap from './MuscleAnalytics/MuscleHeatMap';
import databaseService from '../services/databaseService';
import { getHeatMapTier } from '../utils/muscleAnalytics';
import { subscribeCatalogMuscles } from '../utils/muscleGroups';
import { getWeekMuscleView } from '../utils/weekMuscleView';
import { getWeakMuscles, isPickable, buildWeakMusclePlan, weakPlanName, plannedSetsFor } from '../utils/weakMusclePlan';
import './PlanMuscleMap.css';

// Coach → client → Plan tab (2026-12-25): this week's whole heat map on top
// of the plans. Tapping a grey (not trained) or blue (low) muscle picks it,
// "Make plan" hands ready-made exercises for the picks to the plan editor.

const FOLD_KEY = 'coachPlanMapFolded';
const PICKED = { key: 'picked', color: '#8b5cf6', label: 'Picked' };
const LEGEND = [['#64748b', 'Not trained'], ['#3b82f6', 'Low'], ['#10b981', 'On target'], ['#f97316', 'High']];

// While picking, muscles that can't be picked step back.
const muted = (tier) => ({ ...tier, color: `${tier.color}66` });

const CheckIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
);

export default function PlanMuscleMap({ clientName = '', savedLogs, liveRows, today, level, loading = false, recentNames = [], wide = false, onMakePlan }) {
  const [folded, setFolded] = useState(() => {
    try { return localStorage.getItem(FOLD_KEY) === '1'; } catch { return false; }
  });
  const toggleFold = () => setFolded(f => {
    try { localStorage.setItem(FOLD_KEY, f ? '0' : '1'); } catch { /* private mode: just not remembered */ }
    return !f;
  });
  const [picks, setPicks] = useState([]);
  const [note, setNote] = useState('');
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

  const toggle = (muscle) => {
    setNote('');
    setPicks(p => (p.includes(muscle) ? p.filter(m => m !== muscle) : [...p, muscle]));
  };
  const tapMap = (muscle, region) => {
    if (picks.includes(muscle) || isPickable(view, muscle, region)) toggle(muscle);
    else setNote(`${region || muscle} is already on target this week.`);
  };

  // Same map as the Body tab, with the picks painted over.
  const { mapStats, mapSplit } = useMemo(() => {
    if (picks.length === 0) return { mapStats: view.statsAll, mapSplit: view.regionSplit };
    const paint = (muscle, tier) => (picks.includes(muscle) ? PICKED
      : tier.key === 'not_trained' || tier.key === 'low' ? tier : muted(tier));
    return {
      mapStats: view.statsAll.map(s => ({ ...s, heatTier: paint(s.muscle, getHeatMapTier(s)) })),
      mapSplit: Object.fromEntries(Object.entries(view.regionSplit).map(([m, parts]) => [
        m, Object.fromEntries(Object.entries(parts).map(([id, tier]) => [id, paint(m, tier)])),
      ])),
    };
  }, [view, picks]);

  // Weak muscles, plus an on-target one picked for its weak part.
  const chips = [...weak.map(s => s.muscle), ...picks.filter(m => !weak.some(s => s.muscle === m))];

  const make = async () => {
    if (making) return;
    setMaking(true);
    try {
      const groups = buildWeakMusclePlan(view, picks, { recentNames, level });
      await onMakePlan({
        planName: weakPlanName(picks),
        exercises: groups.flatMap(g => g.exercises),
        muscles: picks.map(m => ({ muscle: m, sets: view.byAll[m].sets, target: view.byAll[m].target })),
      });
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
          <p className={`plan-map-hint${note ? ' is-note' : ''}`} aria-live="polite">
            {note || (weak.length === 0
              ? `${clientName || 'This client'} has hit every muscle this week.`
              : 'This week. Tap a grey or blue muscle to plan it.')}
          </p>
          <div className="plan-map-cols">
            <div className="plan-map-figures">
              <MuscleHeatMap bothSides muscleStats={mapStats} regionSplit={mapSplit} onSelectMuscle={tapMap} />
            </div>
            <div className="plan-map-side">
              <div className="plan-map-legend">
                {LEGEND.map(([color, label]) => <span key={label}><i style={{ background: color }} />{label}</span>)}
                {picks.length > 0 && <span><i style={{ background: PICKED.color }} />Picked</span>}
              </div>
              <div className="plan-map-chips">
                {chips.map(muscle => {
                  const on = picks.includes(muscle);
                  const stat = view.byAll[muscle];
                  return (
                    <button key={muscle} type="button" className={`plan-map-chip${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => toggle(muscle)}>
                      {on ? <CheckIcon /> : <i style={{ background: getHeatMapTier(stat).color }} />}
                      {muscle} <small>{stat.sets}/{stat.target}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floats where the bottom tabs were (they step aside, see the CSS). */}
      {picks.length > 0 && createPortal(
        <div className="plan-map-bar" role="region" aria-label="Picked muscles">
          <div className="plan-map-bar-text">
            <strong>{picks.length} muscle{picks.length === 1 ? '' : 's'} picked</strong>
            <span>{picks.join(' · ')}</span>
          </div>
          <button type="button" className="plan-map-clear" onClick={() => { setPicks([]); setNote(''); }}>Clear</button>
          <button type="button" className="plan-map-go" onClick={make} disabled={making}>{making ? 'Making…' : 'Make plan →'}</button>
        </div>,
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
