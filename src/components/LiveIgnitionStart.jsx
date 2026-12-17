import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HeatBodyFigure, FullBodyThumbnail, RegionThumbnail } from './MuscleAnalytics/MuscleThumbnail';
import { partsOfMuscle, quickExercisesFor, allExercisesForPart, getMuscleGaps, getRegionBreakdownForMuscle } from '../utils/muscleRegions';
import { getWeekMuscleView } from '../utils/weekMuscleView';
import { BodyDiagram } from './MuscleAnalytics/MuscleHeatMap';
import { getPlanCardMeta } from '../utils/planCardMeta';
import { estimateMissedSetsKcal } from '../utils/liveWorkoutTimer';
import { withoutWarmups } from '../utils/dailyWarmup';
import { isWarmupExercise } from '../data/exerciseLibrary';
import { getLocalDateString, parseLocalDateString } from '../utils/dateUtils';
import { exerciseLine, lastKgByExercise } from '../utils/planTrack';
import './MuscleAnalytics/WeeklyMuscleAnalytics.css';
import './LiveIgnitionStart.css';

// How long the ring must be held before the workout starts.
export const HOLD_MS = 650;
const LIT = '#7d9dff';
// Normal look (client logger, Focus off): the app's own brand blue.
const LIT_NORMAL = '#4364bd';
const BODY_ICON = <path d="M12 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM7 10l5-1 5 1M12 9v6M9 21l3-6 3 6" />;
const LIST_ICON = <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />;
// Coach plan tab: bodies or the exercise list, remembered per device.
const PLAN_VIEW_KEY = 'ligPlanView';
const readPlanView = () => { try { return localStorage.getItem(PLAN_VIEW_KEY) === 'list' ? 'list' : 'body'; } catch { return 'body'; } };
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

// Templates list, eye button: what a workout holds. A recent workout (built
// from history, createdBy 'recent') shows what was really done; a template
// shows its plan with the last kg lifted.
const workingSets = (ex) => (ex?.sets || []).filter(s => !s?.isWarmup && s?.setType !== 'warmup');
const doneLine = (ex) => {
  const sets = workingSets(ex);
  if (sets.some(s => s?.distanceKm != null)) {
    const km = sets.reduce((t, s) => t + (Number(s.distanceKm) || 0), 0);
    return km > 0 ? `${Math.round(km * 10) / 10} km` : `${sets.length} set${sets.length === 1 ? '' : 's'}`;
  }
  const reps = sets.map(s => Number(s?.reps)).filter(n => Number.isFinite(n) && n > 0);
  const kg = Math.max(0, ...sets.map(s => Number(s?.weight) || 0));
  const times = sets.map(s => s?.time).filter(Boolean);
  return [
    `${sets.length} set${sets.length === 1 ? '' : 's'}`,
    reps.length ? (new Set(reps).size === 1 ? `${reps[0]} reps` : reps.join(', ')) : times.join(', '),
    kg > 0 ? `${kg} kg` : '',
  ].filter(Boolean).join(' · ');
};
const fmtLength = (sec) => {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} m` : ''}`;
};
const fmtLongDate = (dateStr) => {
  const d = parseLocalDateString(dateStr);
  return d ? d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
};
const fmtTonnes = (kg) => (kg >= 1000 ? `${Math.round(kg / 100) / 10}t` : `${Math.round(kg)} kg`);

/**
 * Hold-to-start ring. A real press has to be held for HOLD_MS (the ring fills,
 * the phone buzzes, then onStart). Keyboard Enter/Space — a click with
 * detail 0 — starts straight away, so it works without a pointer.
 */
function HoldRing({ label, onStart, again = false }) {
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
        className={`lig-ring ${holding ? 'is-holding' : ''} ${again ? 'is-again' : ''}`}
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
          {again
            ? <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12V9a3 3 0 0 1 3-3h13l-3-3M20 12v3a3 3 0 0 1-3 3H4l3 3" /></svg>
            : <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5L8 5.5Z" /></svg>}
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
  // coachPlans: [{ plan, note, label?, status?: 'done'|'new', short?, lastStats? }]
  // in track order (see utils/planTrack); startIdx = the "up next" one.
  coachPlans = [], startIdx = 0, groups, findPlan, bodyWeightKg,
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
  // Coach, wide desktop: Coach plan as three parts — the days | body, stats
  // and the ring | every exercise with last kg. Templates / Empty stay as
  // they are, centred.
  wide = false,
}) {
  const lit = look === 'normal' ? LIT_NORMAL : LIT;
  const tabs = hideEmptyPlanTab && coachPlans.length === 0 ? TABS.filter(t => t.key !== 'plan') : TABS;
  const [tab, setTab] = useState(coachPlans.length > 0 ? 'plan' : 'templates');
  const [coachIdx, setCoachIdx] = useState(startIdx);
  // Plans arrive after the first render: when the list changes, go back to
  // the up-next step.
  const planSig = coachPlans.map(c => c.plan.id).join('|');
  const [seenSig, setSeenSig] = useState(planSig);
  if (planSig !== seenSig) { setSeenSig(planSig); setCoachIdx(startIdx); }
  const [planView, setPlanView] = useState(readPlanView);
  const changePlanView = (v) => { setPlanView(v); try { localStorage.setItem(PLAN_VIEW_KEY, v); } catch { /* private mode */ } };
  const suggested = coachPlans[Math.min(coachIdx, coachPlans.length - 1)] || null;
  // Swipe the body sideways to flip to the next / previous coach plan.
  const swipe = useRef(null);
  const flip = (dir) => setCoachIdx(i => Math.max(0, Math.min(coachPlans.length - 1, i + dir)));
  const [query, setQuery] = useState('');
  // Empty tab, one-tap adding: tapping a part (or a muscle with no parts)
  // drops its best exercise into `queue`; the ring starts with all of them.
  const [openMuscle, setOpenMuscle] = useState(null);
  const [queue, setQueue] = useState([]);
  // A part's "More" sheet: { muscle, part } while open.
  const [moreFor, setMoreFor] = useState(null);
  const [moreQuery, setMoreQuery] = useState('');
  // Templates list: the plan id whose overview sheet is open.
  const [overviewId, setOverviewId] = useState(null);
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
  const heroExercises = withoutWarmups(suggested?.plan?.exercises || []);
  const lastKg = useMemo(() => lastKgByExercise(savedLogs), [savedLogs]);
  // Tapping a done day = doing it again: green ring, "do again" kicker.
  const isRedo = suggested?.status === 'done';
  const total = coachPlans.length;
  const kicker = !suggested ? '' : (() => {
    const isNext = coachIdx === startIdx && total > 1;
    const dayOf = /^Day \d+$/.test(suggested.label || '') ? `${suggested.label} of ${total}` : null;
    if (suggested.status === 'done') return `${suggested.note}${isNext ? ' · up next' : ' · do again'}`;
    if (suggested.status === 'new') return isNext ? `${dayOf || 'Not done yet'} · up next` : (dayOf ? `${dayOf} · not done yet` : 'Not done yet');
    return suggested.note;
  })();

  const renderTrack = () => (
    <div className="lig-track" role="tablist" aria-label="Coach plans">
      {coachPlans.map((cp, i) => {
        const done = cp.status === 'done';
        const next = i === startIdx;
        const sub = next ? (done ? `Up next · ${cp.short || 'done'}` : 'Up next · new') : done ? (cp.short || cp.note) : (cp.status === 'new' ? 'Not done yet' : cp.note);
        return (
          <button
            key={cp.plan.id} type="button" role="tab" aria-selected={i === coachIdx}
            aria-label={`${cp.label || cp.plan.planName}, ${sub}`}
            className={`lig-step ${done ? 'is-done' : ''} ${next ? 'is-next' : ''} ${i === coachIdx ? 'is-on' : ''}`}
            onClick={() => setCoachIdx(i)}
          >
            {i > 0 && <span className={`lig-step-line ${done ? 'is-done' : ''}`} aria-hidden="true" />}
            <span className="lig-step-dot" aria-hidden="true">
              {done
                ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                : i + 1}
            </span>
            <span className="lig-step-name">{cp.label || cp.plan.planName}</span>
            <span className="lig-step-sub">{sub}</span>
          </button>
        );
      })}
    </div>
  );
  const renderExercises = () => (heroExercises.length > 0 ? heroExercises.map((ex, i) => {
    const line = exerciseLine(ex, lastKg);
    return (
      <div className="lig-ex" key={`${ex.name}-${i}`}>
        <span className="lig-ex-n">{i + 1}</span>
        <span className="lig-ex-name">{ex.name}</span>
        <span className="lig-ex-sets"><b>{line.main}</b>{line.kg != null ? ` · ${line.kg} kg` : ''}</span>
      </div>
    );
  }) : <div className="lig-ex-empty">No exercises in this plan yet.</div>);

  const q = query.trim().toLowerCase();
  const visibleGroups = groups
    .map(g => ({ ...g, items: g.items.filter(it => !q || it.name.toLowerCase().includes(q)) }))
    .filter(g => g.items.length > 0);

  const dateLabel = `${date === getLocalDateString() ? 'Today · ' : ''}${parseLocalDateString(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`;

  return (
    <section className={`lig is-${look}${wide ? ' is-wide' : ''}${wide && tab !== 'plan' ? ' is-centred' : ''}`} aria-label={ariaLabel || `Start ${clientName}'s workout`}>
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

      {tab === 'plan' && wide && suggested && (
        <div className="lig-wide">
          <div className="lig-wide-days">
            <div className="lig-wide-label">Program</div>
            {renderTrack()}
          </div>
          <div className="lig-wide-centre">
            <div className="lig-title">
              <div className={`lig-kicker ${isRedo ? 'is-again' : ''}`}>{kicker}</div>
              <div className="lig-name">{suggested.plan.planName}</div>
              {hero.meta.muscles.length > 0 && <div className="lig-muscles">{musclesLine(hero.meta)}</div>}
              {isRedo && suggested.lastStats && <div className="lig-last">Last time {suggested.lastStats}</div>}
            </div>
            <div className="lig-bodies">
              <div className="lig-glow" aria-hidden="true" />
              <HeatBodyFigure view="front" height={230} colorFor={m => (heroLit.has(m) ? lit : null)} />
              <HeatBodyFigure view="back" height={230} colorFor={m => (heroLit.has(m) ? lit : null)} />
            </div>
            <div className="lig-stats">
              <div className="lig-stat"><b>{hero.count}</b><span>exercises</span></div>
              <div className="lig-stat"><b>{hero.meta.estMinutes}<small>m</small></b><span>to finish</span></div>
              <div className="lig-stat is-kcal"><b>{hero.kcal > 0 ? `~${hero.kcal}` : '–'}</b><span>kcal</span></div>
            </div>
            <Foot pinned={false} look={look}>
              <HoldRing
                again={isRedo}
                label={isRedo ? `Hold to do ${suggested.label || suggested.plan.planName} again` : 'Hold to start'}
                onStart={() => onStartPlan(suggested.plan)}
              />
            </Foot>
          </div>
          <div className="lig-wide-exercises">
            <div className="lig-wide-label">Exercises · last time</div>
            <div className="lig-exlist">{renderExercises()}</div>
          </div>
        </div>
      )}

      {tab === 'plan' && !(wide && suggested) && (suggested ? (
        <>
          {coachPlans.length > 1 && renderTrack()}
          <div className="lig-title">
            <div className={`lig-kicker ${isRedo ? 'is-again' : ''}`}>{kicker}</div>
            <div className="lig-name">{suggested.plan.planName}</div>
            {hero.meta.muscles.length > 0 && <div className="lig-muscles">{musclesLine(hero.meta)}</div>}
            {isRedo && suggested.lastStats && (
              <div className="lig-last">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M12 8v4l3 2" /></svg>
                Last time {suggested.lastStats}
              </div>
            )}
          </div>
          <div className="lig-view" role="tablist" aria-label="Show">
            {[['body', 'Body', BODY_ICON], ['list', 'Exercises', LIST_ICON]].map(([key, label, icon]) => (
              <button
                key={key} type="button" role="tab" aria-selected={planView === key}
                className={`lig-view-btn ${planView === key ? 'is-on' : ''}`}
                onClick={() => changePlanView(key)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
                {label}
              </button>
            ))}
          </div>
          <div
            className={planView === 'list' ? 'lig-exlist' : 'lig-bodies'}
            onPointerDown={e => { swipe.current = { x: e.clientX, y: e.clientY }; }}
            onPointerUp={e => {
              const s = swipe.current;
              swipe.current = null;
              if (!s) return;
              const dx = e.clientX - s.x;
              if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - s.y)) flip(dx < 0 ? 1 : -1);
            }}
            style={{ touchAction: 'pan-y' }}
          >
            {planView === 'list' ? (
              renderExercises()
            ) : (
              <>
                <div className="lig-glow" aria-hidden="true" />
                <HeatBodyFigure view="front" height={220} colorFor={m => (heroLit.has(m) ? lit : null)} />
                <HeatBodyFigure view="back" height={220} colorFor={m => (heroLit.has(m) ? lit : null)} />
              </>
            )}
          </div>
          <div className="lig-stats">
            <div className="lig-stat"><b>{hero.count}</b><span>exercises</span></div>
            <div className="lig-stat"><b>{hero.meta.estMinutes}<small>m</small></b><span>to finish</span></div>
            <div className="lig-stat is-kcal"><b>{hero.kcal > 0 ? `~${hero.kcal}` : '–'}</b><span>kcal</span></div>
          </div>
          <Foot pinned={false} look={look}>
            <HoldRing
              again={isRedo}
              label={isRedo ? `Hold to do ${suggested.label || suggested.plan.planName} again` : 'Hold to start'}
              onStart={() => onStartPlan(suggested.plan)}
            />
          </Foot>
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
                      <span
                        role="button" tabIndex={0} className="lig-row-eye"
                        aria-label={`See ${it.name}`} title="See exercises"
                        onClick={e => { e.stopPropagation(); setOverviewId(it.id); }}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setOverviewId(it.id); } }}
                      >
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></svg>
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
          {overviewId && (() => {
            const plan = findPlan(overviewId);
            if (!plan) return null;
            const done = plan.createdBy === 'recent' && Boolean(plan.date);
            const exercises = withoutWarmups(plan.exercises || []);
            const { meta, kcal } = planStats(plan, bodyWeightKg);
            const lit = new Set(meta.muscles);
            const sets = exercises.reduce((t, ex) => t + workingSets(ex).length, 0);
            const lifted = exercises.reduce((t, ex) => t + workingSets(ex).reduce((u, st) => u + (Number(st?.weight) || 0) * (Number(st?.reps) || 0), 0), 0);
            const realKcal = done && plan.caloriesBurned > 0 ? Math.round(plan.caloriesBurned) : null;
            const sub = done
              ? ['You did this on ' + fmtLongDate(plan.date), plan.durationSeconds > 0 ? fmtLength(plan.durationSeconds) : ''].filter(Boolean).join(' · ')
              : ['Plan', musclesLine(meta), `about ${meta.estMinutes} min`].filter(Boolean).join(' · ');
            const stats = [
              [exercises.length, 'exercises'],
              [sets, 'sets'],
              done ? [lifted > 0 ? fmtTonnes(lifted) : '–', 'lifted'] : [`${meta.estMinutes}m`, 'to finish'],
              [realKcal != null ? realKcal : (kcal > 0 ? `~${kcal}` : '–'), 'kcal'],
            ];
            const close = () => setOverviewId(null);
            return createPortal(
              <div className="lig-more-bg" onClick={close}>
                <div className="lig-more lig-over" role="dialog" aria-label={`${plan.planName} overview`} onClick={e => e.stopPropagation()}>
                  <div className="lig-more-grab" aria-hidden="true" />
                  <div className="lig-more-head">
                    <div>
                      <h3>{plan.planName}</h3>
                      <p>{sub}</p>
                    </div>
                    <button type="button" className="lig-more-close" aria-label="Close" onClick={close}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                    </button>
                  </div>
                  <div className="lig-more-list">
                    <div className="lig-over-stats">
                      {stats.map(([v, l]) => <div key={l}><b>{v}</b><small>{l}</small></div>)}
                    </div>
                    {lit.size > 0 && (
                      <div className="lig-over-bodies" aria-hidden="true">
                        <HeatBodyFigure view="front" height={150} colorFor={m => (lit.has(m) ? LIT_NORMAL : null)} />
                        <HeatBodyFigure view="back" height={150} colorFor={m => (lit.has(m) ? LIT_NORMAL : null)} />
                      </div>
                    )}
                    <div className="lig-over-label">{done ? 'What you did' : 'The plan'}</div>
                    {exercises.length === 0 && <div className="lig-more-empty">No exercises saved in this workout.</div>}
                    {exercises.map((ex, i) => {
                      const line = done ? null : exerciseLine(ex, lastKg);
                      return (
                        <div className="lig-over-row" key={`${ex.name}-${i}`}>
                          <span className="lig-over-n">{i + 1}</span>
                          <span className="lig-over-name">{ex.name}</span>
                          <span className="lig-over-sets">{done ? doneLine(ex) : `${line.main}${line.kg != null ? ` · last ${line.kg} kg` : ''}`}</span>
                        </div>
                      );
                    })}
                  </div>
                  <button type="button" className="lig-more-done" onClick={() => { setPickedId(overviewId); close(); }}>
                    {done ? 'Use this workout' : 'Use this plan'}
                  </button>
                </div>
              </div>,
              document.body
            );
          })()}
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
                    <div key={part} className={`lig-part${next ? '' : ' is-done'}`}>
                    <button
                      type="button" className="lig-part-main" disabled={!next}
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
                    <button type="button" className="lig-part-more" aria-label={`More ${part} exercises`} onClick={() => { setMoreQuery(''); setMoreFor({ muscle: openMuscle, part }); }}>
                      More
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                    </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="lig-tap-hint">Tap a muscle, then a part: its exercise is added</div>
          )}
          {moreFor && createPortal(
            <div className="lig-more-bg" onClick={() => setMoreFor(null)}>
              <div className="lig-more" role="dialog" aria-label={`${moreFor.part} exercises`} onClick={e => e.stopPropagation()}>
                <div className="lig-more-grab" aria-hidden="true" />
                <div className="lig-more-head">
                  <div>
                    <h3>{moreFor.part} exercises</h3>
                    <p>Tap + to add. Added ones go in your workout list.</p>
                  </div>
                  <button type="button" className="lig-more-close" aria-label="Close" onClick={() => setMoreFor(null)}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                  </button>
                </div>
                <input className="lig-more-search" type="search" value={moreQuery} onChange={e => setMoreQuery(e.target.value)} placeholder={`Search ${moreFor.part.toLowerCase()} exercises`} />
                <div className="lig-more-list">
                  {(() => {
                    const all = allExercisesForPart(moreFor.muscle, moreFor.part, recentNames);
                    const suggested = quickExercisesFor(moreFor.muscle, moreFor.part, recentNames)[0];
                    const q = moreQuery.trim().toLowerCase();
                    const shown = q ? all.filter(n => n.toLowerCase().includes(q)) : all;
                    if (shown.length === 0) return <div className="lig-more-empty">No {moreFor.part.toLowerCase()} exercise matches “{moreQuery.trim()}”.</div>;
                    return shown.map(name => {
                      const added = queue.includes(name);
                      return (
                        <button key={name} type="button" className={`lig-more-row${added ? ' is-added' : ''}`} aria-pressed={added}
                          onClick={() => (added ? setQueue(qu => qu.filter(n => n !== name)) : addToQueue(name))}>
                          <span className="lig-more-name">
                            {name}
                            {name === suggested && <span className="lig-more-tag">Suggested</span>}
                            {recentNames.includes(name) && <small>Done before</small>}
                          </span>
                          <span className="lig-more-add" aria-hidden="true">
                            {added
                              ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                              : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>}
                          </span>
                        </button>
                      );
                    });
                  })()}
                </div>
                <button type="button" className="lig-more-done" onClick={() => setMoreFor(null)}>Done</button>
              </div>
            </div>,
            document.body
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
