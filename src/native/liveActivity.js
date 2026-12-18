// Lock-screen / Dynamic Island rest timer on the iPhone (an iOS "Live
// Activity"). The card is drawn by ios/App/RestTimerWidget and driven by
// ios/App/App/LiveActivityPlugin.swift; the countdown itself ticks natively,
// so it keeps running with the phone locked. On the website and Android these
// calls do nothing.
//
// Both loggers (client WorkoutTracker, coach Live Log) call useRestLiveActivity.
import { useEffect, useRef } from 'react';
import { registerPlugin } from '@capacitor/core';
import { isNativeApp, nativePlatform } from './platform.js';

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
export function useRestLiveActivity({ active, restEndAt, exercise, title, clockStartedAt }) {
  const name = exercise?.name || '';
  const detail = buildRestDetail(exercise);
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
    });
  }, [active, restEndAt, name, detail, title, clockStartedAt]);

  // Closing the logger screen (or the app moving on) ends the card.
  useEffect(() => () => { endRestActivity(); }, []);
}
