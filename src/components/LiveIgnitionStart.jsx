import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HeatBodyFigure, FullBodyThumbnail, RegionThumbnail } from './MuscleAnalytics/MuscleThumbnail';
import { partsOfMuscle, quickExercisesFor, getMuscleGaps, getRegionBreakdownForMuscle } from '../utils/muscleRegions';
import { getWeekMuscleView } from '../utils/weekMuscleView';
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
// Normal look (client logger, Focus off): the app's own brand blue.
const LIT_NORMAL = '#4364bd';
const FOCUS_ICON = <path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5M12 9.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5Z" />;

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

// Phones: the ring is pinned in one spot just above the floating tabs, the
// same on every tab, so it never moves under the thumb. Portalled like the
// tab island (a transformed ancestor would otherwise anchor position:fixed).
const PHONE_QUERY = '(max-width: 899px)';
function useIsPhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.(PHONE_QUERY).matches));
  useEffect(() => {
    const query = window.matchMedia?.(PHONE_QUERY);
    if (!query) return undefined;
    const on = () => setPhone(query.matches);
    query.addEventListener?.('change', on);
    return () => query.removeEventListener?.('change', on);
  }, []);
  return phone;
}

function Foot({ children, pinned = true, look = 'focus' }) {
  const phone = useIsPhone();
  if (!phone || !pinned) return <div className="lig-foot">{children}</div>;
  return createPortal(
    <div className={`lig-foot is-pinned is-${look}`}>{children}</div>,
    document.querySelector('.app-container') || document.body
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
  recentExercises = [], savedLogs = [], level = null,
  onStartPlan, onStartEmpty, onSearchExercise,
  // Client logger: 'normal' = the app's own colours; 'focus' = this dark
  // black-and-blue look (the coach's, always). onLookChange shows the Focus
  // button that flips between them.
  look = 'focus', onLookChange = null,
  // Client logger: no Coach plan tab when the coach has sent nothing.
  hideEmptyPlanTab = false,
  // Client logger: their own saved templates can be deleted from the list.
  canDeleteTemplate = null, onDeleteTemplate = null,
  ariaLabel = null,
}) {
  const lit = look === 'normal' ? LIT_NORMAL : LIT;
  const tabs = hideEmptyPlanTab && coachPlans.length === 0 ? TABS.filter(t => t.key !== 'plan') : TABS;
  const [tab, setTab] = useState(coachPlans.length > 0 ? 'plan' : 'templates');
  const [coachIdx, setCoachIdx] = useState(0);
  const suggested = coachPlans[Math.min(coachIdx, coachPlans.length - 1)] || null;
  // Swipe the body sideways to flip to the next / previous coach plan.
  const swipe = useRef(null);
  const flip = (dir) => setCoachIdx(i => Math.max(0, Math.min(coachPlans.length - 1, i + dir)));
  const [query, setQuery] = useState('');
  // Empty tab, one-tap adding: tapping a part (or a muscle with no parts)
  // drops its best exercise into `queue`; the ring starts with all of them.
  const [openMuscle, setOpenMuscle] = useState(null);
  const [queue, setQueue] = useState([]);
  const [justAdded, setJustAdded] = useState(null);
  const recentNames = recentExercises.filter(n => !isWarmupExercise(n));
  const nextFor = (muscle, part) => quickExercisesFor(muscle, part, recentNames).find(n => !queue.includes(n)) || null;
  const addToQueue = (name) => {
    if (!name || queue.includes(name)) return;
    setQueue(q => [...q, name]);
    setJustAdded(name);
  };
  // This week's picture for the Empty body: each muscle (and part) in its
  // heat-map colour, and what's furthest behind as one-tap chips.
  const week = useMemo(() => getWeekMuscleView(savedLogs, [], date, level), [savedLogs, date, level]);
  const gaps = useMemo(() => getMuscleGaps(savedLogs, date, level), [savedLogs, date, level]);
  const partStats = (muscle) => {
    if (!week) return {};
    const rows = week.all.filter(l => l.log_date >= week.start && l.log_date <= week.end);
    return Object.fromEntries(getRegionBreakdownForMuscle(rows, muscle, week.start, week.end, { level }).map(r => [r.id, r]));
  };
  const tapMuscle = (muscle) => {
    if (partsOfMuscle(muscle).length === 0) { addToQueue(nextFor(muscle, null)); setOpenMuscle(null); }
    else setOpenMuscle(muscle);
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
    <section className={`lig is-${look}`} aria-label={ariaLabel || `Start ${clientName}'s workout`}>
      <div className="lig-seg" role="tablist" aria-label="How to start">
        {tabs.map(t => (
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

      <div className="lig-daterow">
        <label className="lig-date" title="Change session date">
          {dateLabel}
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
          <input type="date" value={date} onChange={e => e.target.value && onDateChange(e.target.value)} aria-label="Session date" />
        </label>
        {onLookChange && (
          <button
            type="button"
            className={`lig-focus-btn ${look === 'focus' ? 'is-on' : ''}`}
            aria-pressed={look === 'focus'}
            title={look === 'focus' ? 'Back to normal colours' : 'Focus: dark screen'}
            onClick={() => onLookChange(look === 'focus' ? 'normal' : 'focus')}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{FOCUS_ICON}</svg>
            Focus
          </button>
        )}
      </div>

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
            <HeatBodyFigure view="front" height={220} colorFor={m => (heroLit.has(m) ? lit : null)} />
            <HeatBodyFigure view="back" height={220} colorFor={m => (heroLit.has(m) ? lit : null)} />
          </div>
          <div className="lig-stats">
            <div className="lig-stat"><b>{hero.count}</b><span>exercises</span></div>
            <div className="lig-stat"><b>{hero.meta.estMinutes}<small>m</small></b><span>to finish</span></div>
            <div className="lig-stat is-kcal"><b>{hero.kcal > 0 ? `~${hero.kcal}` : '–'}</b><span>kcal</span></div>
          </div>
          <Foot pinned={false} look={look}><HoldRing label="Hold to start" onStart={() => onStartPlan(suggested.plan)} /></Foot>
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
                        <FullBodyThumbnail trainedMuscles={meta.muscles} view={meta.view} size={38} colorFor={() => lit} />
                      </span>
                      <span className="lig-row-text">
                        <span className="lig-row-name">{it.name}</span>
                        <span className="lig-row-meta">{[musclesLine(meta), `${count} ex`, `${meta.estMinutes}m`].filter(Boolean).join(' · ')}</span>
                      </span>
                      {on && canDeleteTemplate?.(it.id) && onDeleteTemplate && (
                        <span
                          role="button" tabIndex={0} className="lig-row-del"
                          aria-label={`Delete ${it.name}`} title="Delete template"
                          onClick={e => { e.stopPropagation(); onDeleteTemplate(it.id); }}
                          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onDeleteTemplate(it.id); } }}
                        >
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
                        </span>
                      )}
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
            <Foot look={look}><HoldRing label={`Hold to start ${picked.planName}`} onStart={() => onStartPlan(picked)} /></Foot>
          )}
        </>
      )}

      {tab === 'empty' && (
        <>
          <div className="lig-title">
            <div className="lig-name">Empty workout</div>
            <div className="lig-muscles">Add exercises as you go</div>
          </div>
          <div className="lig-bodies is-tappable">
            {['front', 'back'].map(view => (
              <div key={view} className="lig-tap-body">
                <BodyDiagram
                  view={view}
                  activeMuscle={openMuscle}
                  statByMuscle={week?.byAll || {}}
                  regionSplit={week?.regionSplit || null}
                  labelFor={m => `${m}: ${week?.byAll?.[m] ? `${Math.round(week.byAll[m].sets)} sets this week` : 'add an exercise'}`}
                  onSelectMuscle={tapMuscle}
                />
              </div>
            ))}
          </div>
          <div className="lig-legend" aria-hidden="true">
            <span><i style={{ background: '#64748b' }} />Not trained</span>
            <span><i style={{ background: '#3b82f6' }} />Low</span>
            <span><i style={{ background: '#10b981' }} />Optimal</span>
            <span><i style={{ background: '#f97316' }} />High</span>
          </div>
          {openMuscle ? (
            <div className="lig-parts" aria-label={`${openMuscle} parts`}>
              <div className="lig-parts-head">{openMuscle} · tap a part to add it</div>
              <div className="lig-parts-row">
                {(() => {
                  const stats = partStats(openMuscle);
                  const ratio = id => (stats[id]?.band ? stats[id].sets / stats[id].band.min : 1);
                  return [...partsOfMuscle(openMuscle)].sort((a, b) => ratio(a) - ratio(b)).map(part => ({ part, stat: stats[part] }));
                })().map(({ part, stat }) => {
                  const next = nextFor(openMuscle, part);
                  return (
                    <button
                      key={part} type="button" className="lig-part" disabled={!next}
                      aria-label={next ? `Add ${next} (${part})` : `${part}: nothing left to add`}
                      onClick={() => addToQueue(next)}
                    >
                      <RegionThumbnail region={part} color={lit} size={52} />
                      <span className="lig-part-name">{part.startsWith(`${openMuscle} `) ? part.slice(openMuscle.length + 1) : part}</span>
                      {stat?.band && (
                        <span className="lig-part-sets" style={{ color: stat.tier?.color || '#94a3b8' }}>
                          {Math.round(stat.sets)} / {stat.band.min} sets
                        </span>
                      )}
                      <span className="lig-part-ex">{next ? `+ ${next}` : 'All added'}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="lig-tap-hint">Tap a muscle, then a part: its exercise is added</div>
          )}
          {gaps.some(g => !queue.includes(g.suggestion)) && (
            <div className="lig-behind">
              <div className="lig-recent-label">Behind this week · tap to add</div>
              <div className="lig-chips is-one-line">
                {gaps.filter(g => !queue.includes(g.suggestion)).map(g => (
                  <button key={g.label} type="button" className="lig-chip is-gap" onClick={() => addToQueue(g.suggestion)}>
                    <span className="lig-gap-dot" style={{ background: g.sets === 0 ? '#64748b' : '#3b82f6' }} aria-hidden="true" />
                    <span className="lig-gap-text"><b>{g.suggestion}</b><small>{g.label} · {Math.round(g.sets)}/{g.min}</small></span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {queue.length > 0 && (
            <div className="lig-queue" aria-label="Added exercises">
              {queue.map(name => (
                <span key={name} className={`lig-queue-chip ${name === justAdded ? 'is-new' : ''}`}>
                  {name}
                  <button type="button" aria-label={`Remove ${name}`} onClick={() => setQueue(q => q.filter(n => n !== name))}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                  </button>
                </span>
              ))}
            </div>
          )}
          <button type="button" className="lig-add-btn" onClick={() => onSearchExercise(queue)}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            {queue.length > 0 ? 'Search more exercises' : 'Add exercise'}
          </button>
          {/* Not pinned here: it would sit over the tappable body. */}
          <Foot pinned={false} look={look}>
            <HoldRing
              label={queue.length > 0 ? `Hold to start · ${queue.length} exercise${queue.length === 1 ? '' : 's'}` : 'Hold to start empty'}
              onStart={() => onStartEmpty(queue)}
            />
          </Foot>
        </>
      )}
    </section>
  );
}
