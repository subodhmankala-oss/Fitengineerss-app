import React, { useState, useEffect, useRef } from 'react';
import { EXERCISE_LIBRARY, EXERCISE_CATEGORIES, PICKER_HIDDEN_NAMES } from '../data/exerciseLibrary';
import { getMuscleGroupsForExercise, exerciseTargetsMuscle, MUSCLE_BODY_VIEW } from '../utils/muscleGroups';
import { EXERCISE_SUBGROUPS, exerciseInSubgroup, subgroupSearchText, getExerciseSubgroups } from '../data/exerciseSubgroups';
import { BodyDiagram } from './MuscleAnalytics/MuscleHeatMap';
import './MuscleAnalytics/WeeklyMuscleAnalytics.css';
import MuscleThumbnail, { RegionThumbnail } from './MuscleAnalytics/MuscleThumbnail';
import databaseService from '../services/databaseService';
import CreateCustomExerciseModal from './CreateCustomExerciseModal';
import { isWarmupMove } from '../utils/warmupBlocks';
import { exerciseNameKey, libraryExerciseId } from '../utils/exerciseName';

// MuscleThumbnail mounts a real anatomical body SVG (vendored, quite
// detailed) plus a muscle-overlay SVG via dangerouslySetInnerHTML. That's
// cheap for one icon, but the picker lists ~200 exercises, and rendering
// ~200 of them synchronously on every modal open was the actual cause of
// the multi-second freeze when "Add Exercise" opened (not the network
// fetch — that's cached separately, see databaseService.getExerciseLibrary).
// This wrapper defers the expensive SVG mount until the row has actually
// scrolled near the visible area, so the initial paint only pays for the
// dozen or so rows on screen instead of the whole list.
function LazyMuscleIcon({ rootRef, muscle, region, color, size }) {
  const wrapperRef = useRef(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (inView) return undefined;
    const el = wrapperRef.current;
    if (!el) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(e => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { root: rootRef?.current || null, rootMargin: '300px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView, rootRef]);

  return (
    <div ref={wrapperRef} style={{ width: size, height: size }}>
      {inView && (region
        ? <RegionThumbnail region={region} color={color} size={size} />
        : <MuscleThumbnail muscle={muscle} color={color} size={size} />)}
    </div>
  );
}

// Shared Hevy-style "Add Exercise" modal used by both the client (WorkoutTracker)
// and the coach (TrainerDashboard). Stays open after each add so several
// exercises can be added in a row; tapping an added item removes it. Styling
// comes from WorkoutTracker.css, which both parents import.

// How long the slide-down-out animation runs (must match
// .exercise-modal-slide-out's animation-duration in WorkoutTracker.css) —
// the modal stays mounted for this long after `open` goes false so the
// close animation actually gets to play instead of the card just vanishing.
const CLOSE_ANIM_MS = 240;

export default function ExercisePickerModal({ open, onClose, addedNames = [], onAdd, onRemove, onShowFormGuide, creatorMode = 'client', coachId = null, clientUserId = null, clientName = '', initialMuscle = null, initialTag = null, initialSubgroup = null }) {
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState(initialTag || 'All');
  // Region inside the picked category (Upper Chest, Mid Back, Obliques…).
  // Filters by the sub-group alone, not the category too — Shrugs are tagged
  // Shoulders but belong under Back › Trapezius.
  const [subgroup, setSubgroup] = useState(initialSubgroup);
  // Tapping the already-active category chip again folds its region row away.
  const [regionsHidden, setRegionsHidden] = useState(false);
  // Body picker: tap a muscle on the diagram to list only exercises that
  // mainly train it. Separate from the category chips — picking one clears
  // the other, so the two never silently combine into an empty list.
  const [bodyMuscle, setBodyMuscle] = useState(initialMuscle);
  const [showBody, setShowBody] = useState(false);
  const [bodyView, setBodyView] = useState('front');
  const [exercises, setExercises] = useState([]);
  const [customExercises, setCustomExercises] = useState([]);
  // Code-defined exercises the admin deleted (see getHiddenExerciseNames).
  const [deletedNames, setDeletedNames] = useState(() => new Set());
  const [showCreateExercise, setShowCreateExercise] = useState(false);
  // Mirrors `open` but lags behind on close, so the slide-down animation has
  // something to animate before the modal actually leaves the DOM. `closing`
  // drives which animation class is applied.
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const listRef = useRef(null);
  const closeTimerRef = useRef(null);
  const searchInputRef = useRef(null);

  // Open/close state changes are applied during the render where `open`
  // flips (React's "adjust state when a prop changes" pattern), not in the
  // effect below: an effect only runs after that render has painted, so a
  // reopen briefly showed the previous search/filter (or the closing
  // animation, if reopened mid-close) for a frame.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setClosing(false);
      setMounted(true);
      // The modal never fully unmounts between closes while `open` is
      // false-but-still-animating, so query/tag would otherwise carry over
      // from the last time it was open — reset them fresh on every open.
      setQuery('');
      // Opened from a tapped muscle part (Live Log start screen, e.g. Arms →
      // Triceps Long Head): already filtered to it, its sibling parts as chips.
      setTag(initialTag || 'All');
      setSubgroup(initialSubgroup);
      setRegionsHidden(false);
      // Opened from a tapped muscle (Live Log start screen): already filtered to it.
      setBodyMuscle(initialMuscle);
      setShowBody(false);
    } else {
      setClosing(true);
    }
  }

  useEffect(() => {
    if (open) {
      clearTimeout(closeTimerRef.current);
      databaseService.getExerciseLibrary()
        .then(setExercises)
        .catch(err => console.error('Failed to fetch exercises in picker modal:', err));
      Promise.resolve(databaseService.getHiddenExerciseNames?.())
        .then(names => { if (names) setDeletedNames(names); })
        .catch(() => {});
      // Scoped to just this coach's own library (or this client's own, in
      // client mode) — see getCustomExercisesForViewer's comment on why an
      // unscoped call hands a super-admin coach every OTHER coach's and
      // client's custom exercises too, all mixed into their own picker.
      databaseService.getCustomExercisesForViewer(
        creatorMode === 'coach' ? { coachId } : { clientUserId }
      )
        .then(setCustomExercises)
        .catch(err => console.error('Failed to fetch custom exercises in picker modal:', err));
    } else {
      closeTimerRef.current = setTimeout(() => {
        setMounted(false);
        setClosing(false);
      }, CLOSE_ANIM_MS);
    }
    return () => clearTimeout(closeTimerRef.current);
  }, [open, creatorMode, coachId, clientUserId]);

  if (!mounted) return null;

  // Picking a muscle closes the diagram so the filtered list has the room;
  // the 🧍 chip keeps showing which muscle is active.
  const pickBodyMuscle = (m) => {
    setBodyMuscle(m);
    setTag('All');
    setSubgroup(null);
    setRegionsHidden(false);
    setShowBody(false);
    listRef.current?.scrollTo?.({ top: 0 });
  };

  // Merge, don't choose one-or-the-other: the DB-backed `exercises` table
  // used to fully replace EXERCISE_LIBRARY whenever it had any rows (which
  // is effectively always), so any exercise added only to the static
  // library — like a brand new one just shipped in code — silently never
  // appeared here, even though it existed and the client could search for
  // it by exact name and only get a "Create custom exercise" prompt. DB
  // entries win on a name collision (richer video/guide data), but a
  // static-only entry now always still shows up.
  const dbNames = new Set(exercises.map(e => (e.name || '').toLowerCase()));
  // customExercises (RLS-scoped to this viewer, see getCustomExercisesForViewer)
  // are folded in the same way a static-only library entry is: they only
  // fill a name that isn't already in the shared DB catalog, so a coach/
  // client's private exercise never shadows a real catalog entry.
  const customNames = new Set(customExercises.map(e => (e.name || '').toLowerCase()));
  // PICKER_HIDDEN_NAMES (Bench Press, Shoulders Press) are redundant with a
  // specific-equipment sibling that already covers the same movement (see
  // the export's own comment in exerciseLibrary.js) — filtered out of every
  // source (DB-backed, custom, and static) so a real DB row for one of them
  // can't slip back in, while the name itself stays fully intact for
  // anyone's already-logged history under it.
  const hiddenNames = new Set(PICKER_HIDDEN_NAMES.map(n => n.toLowerCase()));
  const activeLibrary = [
    ...exercises,
    ...customExercises.filter(e => !dbNames.has(e.name.toLowerCase())),
    ...EXERCISE_LIBRARY.filter(e => !dbNames.has(e.name.toLowerCase()) && !customNames.has(e.name.toLowerCase()) && !deletedNames.has(e.name.toLowerCase()))
  ].filter(e => !hiddenNames.has((e.name || '').toLowerCase()));
  const addedSet = new Set(addedNames.map(n => (n || '').toLowerCase()));
  const trimmed = query.trim();
  const q = trimmed.toLowerCase();
  // "face pulls" / "pull‑ups" is the library's Face Pull / Pull-up, not a new
  // exercise: it ranks as an exact match and hides the "Create" row.
  const qKey = exerciseNameKey(trimmed);

  // Rank each exercise against the query rather than just filtering, so an
  // exact/prefix match on the name (e.g. "Bench Press" for "bench") always
  // beats a mid-string hit, and a mid-string hit on the name always beats a
  // match that only came from category/primary_muscle (e.g. "chest" or
  // "biceps" pulling in every exercise in that muscle group). Rank 3 keeps
  // that muscle/category search working without letting it drown out actual
  // name matches.
  const rankExercise = (ex) => {
    if (!q) return 0;
    const nameLower = ex.name.toLowerCase();
    if (nameLower === q || (qKey && exerciseNameKey(ex.name) === qKey)) return 0;
    if (nameLower.startsWith(q)) return 1;
    if (nameLower.includes(q)) return 2;
    const category = (ex.category || '').toLowerCase();
    const muscle = (ex.primary_muscle || ex.primary || '').toLowerCase();
    if (category.includes(q) || muscle.includes(q) || subgroupSearchText(ex.name).includes(q)) return 3;
    return -1;
  };

  const filtered = activeLibrary
    .map(ex => ({ ex, rank: rankExercise(ex) }))
    .filter(({ ex, rank }) => {
      const matchesSearch = rank !== -1;
      // "Warm Up" also lists every warm-up block move (Jumping Jack, Glute
      // Bridge, Band Pull Apart …) on top of its own category, see isWarmupMove.
      const matchesCategory = subgroup
        ? exerciseInSubgroup(ex.name, subgroup)
        : (tag === 'All' || ex.category === tag || (tag === 'Warm Up' && isWarmupMove(ex.name)));
      return matchesSearch && matchesCategory && exerciseTargetsMuscle(ex, bodyMuscle);
    })
    .sort((a, b) => a.rank - b.rank || a.ex.name.localeCompare(b.ex.name))
    .map(({ ex }) => ex);
  const exactExists = activeLibrary.some(e => e.name.toLowerCase() === q || (qKey && exerciseNameKey(e.name) === qKey));
  const subgroups = !bodyMuscle && !regionsHidden && EXERCISE_SUBGROUPS[tag];
  const subgroupHint = subgroups && subgroups.find(sg => sg.id === subgroup)?.hint;

  return (
    <div className={`payment-gateway-backdrop exercise-modal-backdrop ${closing ? 'closing' : ''}`}>
      <div className={`payment-gateway-modal exercise-modal-card ${closing ? 'exercise-modal-slide-out' : 'exercise-modal-slide-in'}`}>
        <div className="exercise-modal-header">
          <button type="button" className="btn-close-modal" onClick={onClose}>✕</button>
          <div className="exercise-modal-title-group">
            <h3 className="exercise-modal-title">Add Exercise</h3>
            <span className="exercise-modal-count">
              {addedNames.length} exercise{addedNames.length !== 1 ? 's' : ''} added
            </span>
          </div>
          <button type="button" className="btn-exercise-modal-done" onClick={onClose}>Done</button>
        </div>

        <div className="payment-input-group exercise-search-box exercise-search-box-wrap">
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search by name, muscle, or category..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="exercise-search-input"
          />
          {query && (
            <button
              type="button"
              className="exercise-search-clear-btn"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                searchInputRef.current?.focus();
              }}
            >
              ✕
            </button>
          )}
        </div>

        <div className="exercise-filter-tags">
          <button
            type="button"
            className={`filter-tag-btn exercise-body-toggle ${showBody || bodyMuscle ? 'active' : ''}`}
            aria-expanded={showBody}
            onClick={() => setShowBody(v => !v)}
          >
            🧍 {bodyMuscle || 'Body'}
          </button>
          {bodyMuscle && (
            <button
              type="button"
              className="filter-tag-btn"
              aria-label={`Clear ${bodyMuscle} filter`}
              onClick={() => setBodyMuscle(null)}
            >
              ✕
            </button>
          )}
          {EXERCISE_CATEGORIES.map(t => (
            <button
              key={t}
              type="button"
              className={`filter-tag-btn ${tag === t && !bodyMuscle ? 'active' : ''}`}
              onClick={() => {
                // Same chip again → fold the regions away (and drop any
                // region filter, so the list never narrows invisibly).
                const sameChip = tag === t && !bodyMuscle && EXERCISE_SUBGROUPS[t];
                setRegionsHidden(sameChip ? !regionsHidden : false);
                setTag(t);
                setSubgroup(null);
                setBodyMuscle(null);
              }}
            >
              {t}
              {/* Caret marks the chips that open a row of regions. */}
              {EXERCISE_SUBGROUPS[t] && (
                <span className={`filter-tag-caret ${tag === t && !bodyMuscle && !regionsHidden ? 'open' : ''}`} aria-hidden="true">▾</span>
              )}
            </button>
          ))}
        </div>

        {tag === 'All' && !bodyMuscle && !trimmed && (
          <p className="exercise-subgroup-hint exercise-subgroup-tip">
            Tap a muscle with ▾ to narrow down — Upper Chest, Mid Back, Obliques, Biceps heads, Tibialis…
          </p>
        )}

        {subgroups && (
          <div className="exercise-subgroup-row">
            <div className="exercise-filter-tags exercise-subgroup-tags">
              <button
                type="button"
                className={`filter-tag-btn ${!subgroup ? 'active' : ''}`}
                onClick={() => setSubgroup(null)}
              >
                All {tag}
              </button>
              {subgroups.map(sg => (
                <button
                  key={sg.id}
                  type="button"
                  className={`filter-tag-btn ${subgroup === sg.id ? 'active' : ''}`}
                  onClick={() => { setSubgroup(sg.id); listRef.current?.scrollTo?.({ top: 0 }); }}
                >
                  {sg.id}
                </button>
              ))}
            </div>
            {subgroupHint && (
              <div className="exercise-subgroup-hint-row">
                <RegionThumbnail region={subgroup} color="#8b5cf6" size={44} />
                <p className="exercise-subgroup-hint">{subgroupHint}</p>
              </div>
            )}
          </div>
        )}

        {showBody && (
          <div className="exercise-body-picker">
            <div className="heatmap-view-toggle">
              <button type="button" className={bodyView === 'front' ? 'active' : ''} onClick={() => setBodyView('front')}>Front</button>
              <button type="button" className={bodyView === 'back' ? 'active' : ''} onClick={() => setBodyView('back')}>Back</button>
            </div>
            <div className="exercise-body-picker-main">
              <div className="exercise-body-picker-diagram">
                <BodyDiagram
                  view={bodyView}
                  activeMuscle={bodyMuscle}
                  colorFor={m => (m === bodyMuscle ? '#8b5cf6' : '#64748b')}
                  labelFor={m => `Show ${m} exercises`}
                  onSelectMuscle={pickBodyMuscle}
                />
              </div>
              {/* Same muscles as tap targets — the SVG shapes are small on a phone. */}
              <div className="exercise-body-picker-chips">
                {Object.entries(MUSCLE_BODY_VIEW).filter(([, v]) => v === bodyView).map(([m]) => (
                  <button
                    key={m}
                    type="button"
                    className={`filter-tag-btn ${bodyMuscle === m ? 'active' : ''}`}
                    onClick={() => pickBodyMuscle(m)}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="exercise-presets-list" ref={listRef}>
          {trimmed && !exactExists && (
            <div
              className="exercise-preset-item custom-exercise-add-row"
              style={{
                border: '1px dashed rgba(var(--accent-rgb), 0.4)',
                background: 'rgba(var(--accent-rgb), 0.03)',
                marginBottom: '8px',
                borderRadius: 'var(--radius-sm)',
                padding: '10px 12px'
              }}
            >
              <div className="preset-info">
                <strong style={{ color: 'var(--accent-text)' }}>Create "{trimmed}"</strong>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Custom Exercise</span>
              </div>
              <button
                type="button"
                className="btn-add-preset-action"
                onClick={() => setShowCreateExercise(true)}
              >
                ➕ Create
              </button>
            </div>
          )}

          {filtered.length === 0 && !trimmed ? (
            <div className="no-presets-found" style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <p style={{ fontSize: '0.9rem' }}>{bodyMuscle ? `No ${bodyMuscle} exercises found.` : subgroup ? `No ${subgroup} exercises found.` : 'No exercises in this category.'}</p>
            </div>
          ) : (
            filtered.map(ex => {
              const already = addedSet.has(ex.name.toLowerCase());
              const primaryMuscle = getMuscleGroupsForExercise(ex.name)[0];
              // Icon shows just the region: the picked sub-group, or the
              // exercise's only region (Seated Cable Row → Mid Back, Tibialis
              // Raise → front of the shin). Several regions → whole muscle.
              const exRegions = getExerciseSubgroups(ex.name);
              const iconRegion = subgroup || (exRegions.length === 1 ? exRegions[0] : null);
              // Keying by ex.name alone breaks the moment two rows in
              // activeLibrary share a name — e.g. a super-admin browsing a
              // coach's clients sees every custom_exercises row on the
              // platform (RLS: is_super_admin() bypasses the owner check),
              // so any two coaches/clients who each named something
              // "Interval running" collide. React can't tell those apart by
              // key, and reconciling a duplicate key across the frequent
              // re-renders this screen gets (several live-workout timers
              // tick every 100ms-1s on TrainerDashboard) leaves stray old
              // list-item DOM nodes behind instead of replacing them —
              // confirmed live: an account that had exactly 2 rows named
              // "Interval running" was rendering 13 of them after sitting
              // on the picker for a while. ex.id (real for every DB/custom
              // row) is actually unique; only the static EXERCISE_LIBRARY
              // entries fall back to name, and those are already deduped
              // by name before they reach `filtered`.
              return (
                <div key={ex.id ? `db-${ex.id}` : `lib-${ex.name}`} className="exercise-preset-item">
                  <button
                    type="button"
                    className="preset-icon-btn"
                    title={`How to perform ${ex.name}`}
                    style={{ '--status-color': '#60a5fa' }}
                    onClick={(e) => { e.stopPropagation(); onShowFormGuide?.(ex.name, libraryExerciseId(ex)); }}
                  >
                    {primaryMuscle || iconRegion ? (
                      <LazyMuscleIcon key={iconRegion || primaryMuscle} rootRef={listRef} muscle={primaryMuscle} region={iconRegion} color="#60a5fa" size={38} />
                    ) : (
                      <div className="preset-icon-monogram" aria-hidden="true">
                        {ex.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </button>
                  <div className="preset-info">
                    <strong>{ex.name}</strong>
                    <span>{ex.primary_muscle || ex.primary || ex.category}</span>
                  </div>
                  <button
                    type="button"
                    className={`btn-add-preset-action ${already ? 'added' : ''}`}
                    // The record's id goes with the name (null for the
                    // code-only library), so the plan/log entry is linked to
                    // it — see sql/supabase_exercise_id_linkage.sql.
                    onClick={() => (already ? onRemove(ex.name) : onAdd(ex.name, libraryExerciseId(ex)))}
                  >
                    {already ? '✓ Added' : (
                      <>
                        <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true" style={{ marginRight: 5, verticalAlign: '-1px' }}>
                          <path d="M6 1v10M1 6h10" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" />
                        </svg>
                        Add
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      <CreateCustomExerciseModal
        open={showCreateExercise}
        onClose={() => setShowCreateExercise(false)}
        initialName={trimmed}
        mode={creatorMode}
        coachId={coachId}
        clientUserId={clientUserId}
        clientName={clientName}
        onCreated={(created) => {
          const { name } = created;
          setShowCreateExercise(false);
          setQuery('');
          databaseService.getCustomExercisesForViewer(
            creatorMode === 'coach' ? { coachId } : { clientUserId }
          ).then(setCustomExercises).catch(() => {});
          onAdd(name, libraryExerciseId(created));
        }}
      />
    </div>
  );
}
