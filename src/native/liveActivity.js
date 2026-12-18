// Lock-screen / Dynamic Island rest timer on the iPhone (an iOS "Live
// Activity"). The card is drawn by ios/App/RestTimerWidget and driven by
// ios/App/App/LiveActivityPlugin.swift; the countdown itself ticks natively,
// so it keeps running with the phone locked. On the website and Android these
// calls do nothing.
//
// The card also has reps -/+, kg -/+ and Done buttons (iOS 17+) for the next
// set. A press changes the card natively at once and is queued; the logger
// applies the queue straight away if it is awake, or when the app comes back.
//
// Both loggers (client WorkoutTracker, coach Live Log) call useRestLiveActivity.
import { useEffect, useRef } from 'react';
import { registerPlugin } from '@capacitor/core';
import { isNativeApp, nativePlatform } from './platform.js';
import { isCardioExercise, isTimedExercise } from '../data/exerciseLibrary';
import { fillWeightBelow } from '../utils/fillWeightBelow.js';

const LiveActivity = registerPlugin('LiveActivity');

const supported = () => isNativeApp() && nativePlatform() === 'ios';

// "Next: set 2 of 3 (10 kg x 5-10 reps)" for the exercise just worked.
export function buildRestDetail(ex) {
  const sets = Array.isArray(ex?.sets) ? ex.sets : [];
  const working = sets.filter((s) => !s?.isWarmup);
  const list = working.length ? working : sets;
  if (!list.length) return '';
  const nextIdx = list.findIndex((s) => !s?.isCompleted);
  if (nextIdx === -1) return `All ${list.length} sets done`;
  const set = list[nextIdx];
  const kg = set.weight || set.weightFromPrev;
  const reps = set.reps || set.targetReps || set.repsFromPrev;
  const bits = [];
  if (kg && Number(kg) > 0) bits.push(`${kg} kg`);
  if (reps) bits.push(`${reps} reps`);
  const target = bits.length ? ` (${bits.join(' x ')})` : '';
  return `Next: set ${nextIdx + 1} of ${list.length}${target}`;
}

// The exercise whose set was ticked most recently (null before the first tick).
// The lock-screen card starts from that first tick, not only from a manual
// Start Rest, so the clock and "Next: set N" are there as soon as the client
// starts working.
export function lastTickedExercise(exercises) {
  let best = null;
  let bestAt = -1;
  for (const ex of Array.isArray(exercises) ? exercises : []) {
    for (const s of ex?.sets || []) {
      if (s?.isCompleted && !s?.isWarmup) {
        const at = Number(s.completedAt) || 0;
        if (at >= bestAt) { best = ex; bestAt = at; }
      }
    }
  }
  return best;
}

const MAX_SLOTS = 6;

const firstNumber = (v) => {
  const m = String(v ?? '').match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : 0;
};

const isBodyweightSet = (ex, set) => {
  if (set?.bodyweightMode !== undefined) return !!set.bodyweightMode;
  if (ex?.bodyweightMode !== undefined) return !!ex.bodyweightMode;
  return !(ex?.sets || []).some((s) => Number(s?.weight) > 0);
};

// The sets still to do, for the card's buttons: from the exercise just worked
// (startName) onward in list order, stopping at a timed or cardio exercise
// (those need their stopwatch, so the card has no Done for them).
// [{ exercise, setIndex, number, total, reps, kg }]  kg null = bodyweight.
export function lockScreenSlots(exercises, startName) {
  const list = Array.isArray(exercises) ? exercises : [];
  const start = list.findIndex((e) => e?.name === startName);
  if (start === -1) return [];
  const slots = [];
  for (let i = start; i < list.length && slots.length < MAX_SLOTS; i += 1) {
    const ex = list[i];
    if (!ex?.name || isCardioExercise(ex.name) || isTimedExercise(ex.name)) break;
    const sets = Array.isArray(ex.sets) ? ex.sets : [];
    const working = sets.filter((s) => !s?.isWarmup);
    sets.forEach((set, setIndex) => {
      if (set?.isWarmup || set?.isCompleted || slots.length >= MAX_SLOTS) return;
      const reps = Math.round(firstNumber(set.reps) || firstNumber(set.targetReps)) || 10;
      slots.push({
        exercise: ex.name,
        setIndex,
        number: working.indexOf(set) + 1,
        total: working.length,
        reps,
        kg: isBodyweightSet(ex, set) ? null : firstNumber(set.weight),
      });
    });
  }
  return slots;
}

const kgText = (kg) => String(Math.round(Number(kg) * 100) / 100);

// One lock-screen press applied to the logger's exercises:
// { type: 'edit' | 'done', exercise, setIndex, reps, kg?, at }.
// Writes the numbers the card showed into that set, like typing them, and
// 'done' ticks it (at the moment it was pressed). A set already ticked in the
// app is left alone. Returns the same array when nothing matches.
export function applyLockScreenAction(exercises, action) {
  if (!Array.isArray(exercises) || !action) return exercises;
  const exIdx = exercises.findIndex((e) => e?.name === action.exercise && e?.sets?.[action.setIndex]);
  if (exIdx === -1) return exercises;
  const ex = exercises[exIdx];
  const target = ex.sets[action.setIndex];
  if (target.isCompleted) return exercises;
  const hasKg = action.kg !== undefined && action.kg !== null;
  let sets = ex.sets.map((s, i) => {
    if (i !== action.setIndex) return s;
    const { prevPending: _p, weightAutofilled: _a, ...set } = s;
    const next = { ...set, reps: String(action.reps), repsFromPrev: false };
    if (hasKg) { next.weight = kgText(action.kg); next.weightFromPrev = false; }
    if (action.type === 'done') {
      next.isCompleted = true;
      next.completedAt = Number(action.at) || Date.now();
      next.weightFromPrev = false;
    }
    return next;
  });
  if (hasKg) sets = fillWeightBelow(sets, action.setIndex, sets[action.setIndex].weight);
  return exercises.map((e, i) => (i === exIdx ? { ...ex, sets } : e));
}

export async function syncRestActivity(payload) {
  if (!supported()) return;
  try { await LiveActivity.sync(payload); } catch { /* an old build without the plugin */ }
}

export async function endRestActivity() {
  if (!supported()) return;
  try { await LiveActivity.end(); } catch { /* nothing to end */ }
}

// active   - a workout is being logged (false ends the card)
// restEndAt - ms timestamp the running rest ends at, null when not resting
// exercise - the exercise card the rest was started from, else the one last
//            ticked ({ name, sets })
// title    - "Workout" for a client, "Live · <name>" for a coach
// clockStartedAt - ms timestamp the workout clock started, for the corner timer
// exercises - the logger's whole exercise list, for the card's set buttons
// onLockScreenAction - (action) => void, applies one press (see
//            applyLockScreenAction); 'done' also carries restEndsAt (ms)
export function useRestLiveActivity({ active, restEndAt, exercise, title, clockStartedAt, exercises, onLockScreenAction }) {
  const slots = lockScreenSlots(exercises, exercise?.name);
  const slotsKey = JSON.stringify(slots);
  // The card names the set its buttons act on, which is the next exercise
  // once the one just worked is finished.
  const shown = (slots[0] && (exercises || []).find((e) => e?.name === slots[0].exercise)) || exercise;
  const name = shown?.name || '';
  const detail = buildRestDetail(shown);
  // When the current rest began, kept so ticking a set mid-rest (which changes
  // the card's text) doesn't make the progress bar jump back to full.
  const restStartRef = useRef(null);

  useEffect(() => {
    if (!supported()) return;
    // Nothing to show until the first rest is started; ends when logging stops.
    if (!active || !name) {
      if (!active) endRestActivity();
      return;
    }
    const now = Date.now();
    const resting = !!restEndAt && restEndAt > now;
    if (!resting) restStartRef.current = null;
    else if (restStartRef.current === null) restStartRef.current = now;
    syncRestActivity({
      title,
      exercise: name,
      detail,
      workoutStartedAt: clockStartedAt || now,
      restStartedAt: restStartRef.current ?? now,
      restEndsAt: resting ? restEndAt : undefined,
      slots: JSON.parse(slotsKey),
    });
  }, [active, restEndAt, name, detail, title, clockStartedAt, slotsKey]);

  // Lock-screen presses: read the queue now, on every return to the app, and
  // when the plugin says a button was pressed. Applied once each (by id), then
  // acked so the native queue empties. Presses older than a Live Activity can
  // live (8 h) are dropped.
  const onActionRef = useRef(onLockScreenAction);
  useEffect(() => { onActionRef.current = onLockScreenAction; }, [onLockScreenAction]);
  useEffect(() => {
    if (!supported()) return undefined;
    let lastId = 0;
    const drain = () => {
      Promise.resolve(LiveActivity.getActions?.()).then((res) => {
        const actions = Array.isArray(res?.actions) ? res.actions : [];
        const fresh = actions
          .filter((a) => Number(a?.id) > lastId)
          .sort((a, b) => a.id - b.id);
        if (!fresh.length) return;
        lastId = fresh[fresh.length - 1].id;
        const oldest = Date.now() - 8 * 60 * 60 * 1000;
        fresh.forEach((a) => { if (Number(a.at) > oldest) onActionRef.current?.(a); });
        LiveActivity.ackActions({ upTo: lastId }).catch(() => {});
      }).catch(() => { /* an old build without the plugin */ });
    };
    drain();
    const onVisible = () => { if (document.visibilityState === 'visible') drain(); };
    document.addEventListener('visibilitychange', onVisible);
    let handle = null;
    let gone = false;
    Promise.resolve(LiveActivity.addListener?.('lockScreenAction', drain))
      .then((h) => { if (gone) h?.remove?.(); else handle = h; })
      .catch(() => {});
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', onVisible);
      handle?.remove?.();
    };
  }, []);

  // Closing the logger screen (or the app moving on) ends the card.
  useEffect(() => () => { endRestActivity(); }, []);
}
