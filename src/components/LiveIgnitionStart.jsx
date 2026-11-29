import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HeatBodyFigure, FullBodyThumbnail, RegionThumbnail } from './MuscleAnalytics/MuscleThumbnail';
import { partsForMuscle, partShortName } from '../utils/muscleParts';
import { BodyDiagram } from './MuscleAnalytics/MuscleHeatMap';
import { getPlanCardMeta } from '../utils/planCardMeta';
import { estimateMissedSetsKcal } from '../utils/liveWorkoutTimer';
import { withoutWarmups } from '../utils/dailyWarmup';
import { isWarmupExercise } from '../data/exerciseLibrary';
import { getLocalDateString, parseLocalDateString } from '../utils/dateUtils';
import './MuscleAnalytics/WeeklyMuscleAnalytics.css';
import './LiveIgnitionStart.css';

// How long the ring must be held before the workout starts.
export const HOLD_MS = 650;
const LIT = '#7d9dff';
// Every muscle faintly tinted on the Empty body, so it reads as tappable.
const TAP_TINT = 'rgba(125, 157, 255, 0.32)';

const planStats = (plan, bodyWeightKg) => {
  const exercises = withoutWarmups(plan?.exercises || []);
  const meta = getPlanCardMeta({ exercises, planName: plan?.planName });
  let kcal = 0;
  try { kcal = Math.round(estimateMissedSetsKcal(exercises, bodyWeightKg) / 10) * 10; } catch { kcal = 0; }
  return { meta, count: exercises.length, kcal };
};

// "Chest · Shoulders" — the plan's two main muscles.
const musclesLine = (meta) => meta.muscles.slice(0, 3).join(' · ');

/**
 * Hold-to-start ring. A real press has to be held for HOLD_MS (the ring fills,
 * the phone buzzes, then onStart). Keyboard Enter/Space — a click with
 * detail 0 — starts straight away, so it works without a pointer.
 */
function HoldRing({ label, onStart }) {
  const [holding, setHolding] = useState(false);
  const [nudge, setNudge] = useState(false);
  const timer = useRef(null);
  const fired = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  const fire = () => {
    fired.current = true;
    setHolding(false);
    try { navigator.vibrate?.(30); } catch { /* not supported */ }
    onStart();
  };
  const down = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    fired.current = false;
    setNudge(false);
    setHolding(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(fire, HOLD_MS);
  };
  const up = () => {
    if (!holding) return;
    clearTimeout(timer.current);
    setHolding(false);
    if (!fired.current) setNudge(true);
  };

  return (
    <div className="lig-hold">
      <button
        type="button"
        className={`lig-ring ${holding ? 'is-holding' : ''}`}
        aria-label={label}
        onPointerDown={down}
        onPointerUp={up}
        onPointerLeave={up}
        onPointerCancel={up}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => { if (e.detail === 0) onStart(); }}
      >
        <svg className="lig-ring-track" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="46" className="lig-ring-bg" />
          <circle cx="50" cy="50" r="46" className="lig-ring-fill" pathLength="100" />
        </svg>
        <span className="lig-ring-core">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5L8 5.5Z" /></svg>
        </span>
      </button>
      <div className="lig-hold-label" aria-hidden="true">{nudge ? 'Keep holding to start' : label}</div>
    </div>
  );
}

const TABS = [
  { key: 'plan', label: 'Coach plan', icon: <path d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-3A3.5 3.5 0 0 0 6 17.5V19M11 10.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM16 11l1.5 1.5L21 9" /> },
  { key: 'templates', label: 'Templates', icon: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" /> },
  { key: 'empty', label: 'Empty', icon: <path d="M12 5v14M5 12h14" /> },
];

/**
 * Coach Live Log, before anything is loaded: a dark full card with a
 * Coach plan / Templates / Empty switch, the real body lit up for the chosen
 * plan, and a hold-to-start ring. Loading a plan starts the clock (see
 * loadLivePlan in TrainerDashboard).
 */
export default function LiveIgnitionStart({
  clientName, date, onDateChange,
  coachPlans = [], groups, findPlan, bodyWeightKg,
  recentExercises = [],
  onStartPlan, onStartEmpty, onAddExercise, onSearchExercise, onPickMuscle, onPickRegion,
}) {
  const [tab, setTab] = useState(coachPlans.length > 0 ? 'plan' : 'templates');
  const [coachIdx, setCoachIdx] = useState(0);
  const suggested = coachPlans[Math.min(coachIdx, coachPlans.length - 1)] || null;
  // Swipe the body sideways to flip to the next / previous coach plan.
  const swipe = useRef(null);
  const flip = (dir) => setCoachIdx(i => Math.max(0, Math.min(coachPlans.length - 1, i + dir)));
  const [query, setQuery] = useState('');
  // Empty tab: the muscle tapped on the body, while its parts are showing.
  const [drill, setDrill] = useState(null);
  const tapMuscle = (muscle) => {
    const found = partsForMuscle(muscle);
    if (!found) onPickMuscle(muscle);
    else if (found.regions.length === 1) onPickRegion(found.tag, found.regions[0].id);
    else setDrill({ muscle, ...found });
  };
  const allItems = useMemo(() => groups.flatMap(g => g.items), [groups]);
  const [pickedId, setPickedId] = useState(null);
  const picked = pickedId ? findPlan(pickedId) : (allItems[0] ? findPlan(allItems[0].id) : null);
  const pickedKey = pickedId || allItems[0]?.id || null;

  const hero = suggested ? planStats(suggested.plan, bodyWeightKg) : null;
  const heroLit = new Set(hero?.meta.muscles || []);

  const q = query.trim().toLowerCase();
  const visibleGroups = groups
    .map(g => ({ ...g, items: g.items.filter(it => !q || it.name.toLowerCase().includes(q)) }))
    .filter(g => g.items.length > 0);

  const dateLabel = `${date === getLocalDateString() ? 'Today · ' : ''}${parseLocalDateString(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`;

  return (
    <section className="lig" aria-label={`Start ${clientName}'s workout`}>
      <div className="lig-seg" role="tablist" aria-label="How to start">
        {TABS.map(t => (
          <button
            key={t.key} type="button" role="tab" aria-selected={tab === t.key}
            className={`lig-seg-btn ${tab === t.key ? 'is-on' : ''}`}
            onClick={() => setTab(t.key)}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{t.icon}</svg>
            {t.label}
          </button>
        ))}
      </div>

      <label className="lig-date" title="Change session date">
        {dateLabel}
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
        <input type="date" value={date} onChange={e => e.target.value && onDateChange(e.target.value)} aria-label="Session date" />
      </label>

      {tab === 'plan' && (suggested ? (
        <>
          {coachPlans.length > 1 && (
            <div className="lig-plan-strip" role="tablist" aria-label="Coach plans">
              {coachPlans.map((cp, i) => (
                <button
                  key={cp.plan.id} type="button" role="tab" aria-selected={i === coachIdx}
                  className={`lig-plan-chip ${i === coachIdx ? 'is-on' : ''}`}
                  onClick={() => setCoachIdx(i)}
                >
                  {cp.plan.planName}
                </button>
              ))}
            </div>
          )}
          <div className="lig-title">
            <div className="lig-kicker">{suggested.note}{coachPlans.length > 1 ? ` · ${coachIdx + 1} of ${coachPlans.length}` : ''}</div>
            <div className="lig-name">{suggested.plan.planName}</div>
            {hero.meta.muscles.length > 0 && <div className="lig-muscles">{musclesLine(hero.meta)}</div>}
          </div>
          <div
            className="lig-bodies"
            onPointerDown={e => { swipe.current = e.clientX; }}
            onPointerUp={e => {
              const dx = swipe.current == null ? 0 : e.clientX - swipe.current;
              swipe.current = null;
              if (Math.abs(dx) > 40) flip(dx < 0 ? 1 : -1);
            }}
            style={{ touchAction: 'pan-y' }}
          >
            <div className="lig-glow" aria-hidden="true" />
            <HeatBodyFigure view="front" height={220} colorFor={m => (heroLit.has(m) ? LIT : null)} />
            <HeatBodyFigure view="back" height={220} colorFor={m => (heroLit.has(m) ? LIT : null)} />
          </div>
          <div className="lig-stats">
            <div className="lig-stat"><b>{hero.count}</b><span>exercises</span></div>
            <div className="lig-stat"><b>{hero.meta.estMinutes}<small>m</small></b><span>to finish</span></div>
            <div className="lig-stat is-kcal"><b>{hero.kcal > 0 ? `~${hero.kcal}` : '–'}</b><span>kcal</span></div>
          </div>
          <div className="lig-foot"><HoldRing label="Hold to start" onStart={() => onStartPlan(suggested.plan)} /></div>
        </>
      ) : (
        <div className="lig-empty-note">
          No coach plan for {clientName} yet. Pick a template, or start empty.
        </div>
      ))}

      {tab === 'templates' && (
        <>
          <label className="lig-search">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" /></svg>
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={`Search ${allItems.length} templates`} aria-label="Search templates" />
          </label>
          <div className="lig-list">
            {visibleGroups.length === 0 && <div className="lig-empty-note">No template matches “{query}”.</div>}
            {visibleGroups.map(g => (
              <div key={g.label} className="lig-group">
                <div className="lig-group-label">{g.label}</div>
                {g.items.map(it => {
                  const plan = findPlan(it.id);
                  const { meta, count } = planStats(plan, bodyWeightKg);
                  const on = pickedKey === it.id;
                  return (
                    <button
                      key={it.id} type="button" aria-pressed={on}
                      className={`lig-row ${on ? 'is-on' : ''}`}
                      onClick={() => setPickedId(it.id)}
                    >
                      <span className="lig-row-thumb">
                        <FullBodyThumbnail trainedMuscles={meta.muscles} view={meta.view} size={38} colorFor={() => LIT} />
                      </span>
                      <span className="lig-row-text">
                        <span className="lig-row-name">{it.name}</span>
                        <span className="lig-row-meta">{[musclesLine(meta), `${count} ex`, `${meta.estMinutes}m`].filter(Boolean).join(' · ')}</span>
                      </span>
                      {on
                        ? <svg className="lig-row-check" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8.5 12 2.5 2.5 4.5-5" /></svg>
                        : it.meta && <span className="lig-row-when">{it.meta}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          {picked && (
            <div className="lig-foot is-sticky"><HoldRing label={`Hold to start ${picked.planName}`} onStart={() => onStartPlan(picked)} /></div>
          )}
        </>
      )}

      {tab === 'empty' && (
        <>
          <div className="lig-title">
            <div className="lig-name">Empty workout</div>
            <div className="lig-muscles">Add exercises as you go</div>
          </div>
          {drill ? (
            <div className="lig-drill">
              <div className="lig-drill-head">
                <button type="button" className="lig-drill-back" onClick={() => setDrill(null)} aria-label="Back to the body">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
                </button>
                <div>
                  <div className="lig-drill-title">{drill.muscle}</div>
                  <div className="lig-drill-sub">Which part? Its exercises open next.</div>
                </div>
              </div>
              <div className="lig-drill-grid">
                {drill.regions.map(r => (
                  <button key={r.id} type="button" className="lig-part" onClick={() => onPickRegion(drill.tag, r.id)}>
                    <RegionThumbnail region={r.id} color={LIT} size={64} />
                    <span className="lig-part-name">{partShortName(r.id, drill.muscle)}</span>
                    <span className="lig-part-hint">{r.hint.split(' — ')[1] || r.hint}</span>
                  </button>
                ))}
              </div>
              <button type="button" className="lig-drill-all" onClick={() => onPickMuscle(drill.muscle)}>
                All {drill.muscle} exercises
              </button>
            </div>
          ) : (
            <>
              <div className="lig-bodies is-tappable">
                {['front', 'back'].map(view => (
                  <div key={view} className="lig-tap-body">
                    <BodyDiagram
                      view={view}
                      colorFor={() => TAP_TINT}
                      labelFor={m => `Add a ${m} exercise`}
                      onSelectMuscle={tapMuscle}
                    />
                  </div>
                ))}
              </div>
              <div className="lig-tap-hint">Tap a muscle, then pick the part to train</div>
            </>
          )}
          <button type="button" className="lig-add-btn" onClick={onSearchExercise}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            Add exercise
          </button>
          {recentExercises.length > 0 && (
            <>
              <div className="lig-recent-label">Or a recent one</div>
              <div className="lig-chips">
                {recentExercises.filter(n => !isWarmupExercise(n)).slice(0, 6).map(name => (
                  <button key={name} type="button" className="lig-chip" onClick={() => onAddExercise(name)}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                    {name}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="lig-foot"><HoldRing label="Hold to start empty" onStart={onStartEmpty} /></div>
        </>
      )}
    </section>
  );
}
