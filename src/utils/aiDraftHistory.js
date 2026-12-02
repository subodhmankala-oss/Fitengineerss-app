// The client's recent training, for the AI draft builder (2026-12-02).
//
// The coach screen builds a short summary from the client's logged sessions
// and coach plans (buildDraftHistory) and sends it with the draft request;
// the api/ function cleans it (sanitizeHistory) and turns it into prompt
// lines (historyPromptLines), so a new draft doesn't copy what the client
// just did, gives more work to muscles trained least lately, and — when the
// coach asks — builds only the days still left this week.
//
// Pure (no network, database or clock: `today` is passed in) and shared by
// the browser and the api/ function. No client name is ever in it.

import { weeklySetsByMuscle } from './programmingBriefDraft.js';

export const HISTORY_DAYS = 14;
const MAX_SESSIONS = 10;
const MAX_EXERCISES = 8;
const MAX_TODO = 7;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const toUtc = (d) => new Date(`${d}T00:00:00Z`);
const iso = (dt) => dt.toISOString().slice(0, 10);
export const addDays = (d, n) => iso(new Date(toUtc(d).getTime() + n * 86400000));
// Monday of `d`'s week.
export const weekStart = (d) => addDays(d, -((toUtc(d).getUTCDay() + 6) % 7));
const label = (d) => toUtc(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// A set that was actually done: not a warm-up, and reps, kg or time/distance
// filled in (empty sets don't count — same rule as the heat map).
const isWorkSet = (s) => s && !s.isWarmup && (Number(s.reps) > 0 || Number(s.weight) > 0 || s.time || s.distanceKm);

// logs: the coach screen's grouped sessions, newest first
//   ({ date, planName, exercises: [{ name, sets }] }).
// plans: the client's coach plans ({ planName }).
// today: the coach's local date, 'YYYY-MM-DD'.
export function buildDraftHistory({ logs = [], plans = [], today }) {
  if (!DATE_RE.test(String(today || ''))) return null;
  const since = addDays(today, -(HISTORY_DAYS - 1));
  const recent = (logs || [])
    .filter(s => s && DATE_RE.test(String(s.date)) && s.date >= since && s.date <= today)
    .map(s => ({
      date: s.date,
      name: String(s.planName || 'Workout').slice(0, 80),
      exercises: (s.exercises || [])
        .map(e => ({ name: String(e?.name || '').trim(), sets: (e?.sets || []).filter(isWorkSet).length }))
        .filter(e => e.name && e.sets > 0)
        .slice(0, MAX_EXERCISES)
    }))
    .filter(s => s.exercises.length)
    .slice(0, MAX_SESSIONS);
  const monday = weekStart(today);
  // Coach plans never logged (by plan name, like coachPlanSplit.js — not
  // imported: its imports have no .js extensions, which the api/ function
  // can't load).
  const nameKey = (n) => String(n || '').trim().toLowerCase();
  const loggedNames = new Set((logs || []).map(s => nameKey(s?.planName)));
  const todoPlans = (plans || [])
    .map(p => String(p?.planName || '').trim())
    .filter(n => n && !loggedNames.has(nameKey(n)))
    .slice(0, MAX_TODO);
  return {
    today,
    recent,
    doneThisWeek: recent.filter(s => s.date >= monday).length,
    todoPlans
  };
}

// The request's history, trusted for nothing: shapes, lengths and counts
// are re-checked. Returns null when there's nothing usable.
export function sanitizeHistory(raw) {
  if (!raw || typeof raw !== 'object' || !DATE_RE.test(String(raw.today || ''))) return null;
  const today = raw.today;
  const since = addDays(today, -(HISTORY_DAYS - 1));
  const recent = (Array.isArray(raw.recent) ? raw.recent : [])
    .filter(s => s && DATE_RE.test(String(s.date)) && s.date >= since && s.date <= today)
    .slice(0, MAX_SESSIONS)
    .map(s => ({
      date: s.date,
      name: String(s.name || 'Workout').trim().slice(0, 80) || 'Workout',
      exercises: (Array.isArray(s.exercises) ? s.exercises : [])
        .filter(e => e && typeof e.name === 'string' && e.name.trim())
        .slice(0, MAX_EXERCISES)
        .map(e => ({ name: e.name.trim().slice(0, 120), sets: Math.max(0, Math.min(20, Math.round(Number(e.sets)) || 0)) }))
    }))
    .filter(s => s.exercises.length);
  const monday = weekStart(today);
  const todoPlans = (Array.isArray(raw.todoPlans) ? raw.todoPlans : [])
    .filter(n => typeof n === 'string' && n.trim())
    .slice(0, MAX_TODO)
    .map(n => n.trim().slice(0, 80));
  const r = raw.remainingOnly;
  const planned = Math.round(Number(r?.planned));
  const remainingOnly = r && planned >= 1 && planned <= 7 ? { planned } : null;
  if (!recent.length && !todoPlans.length && !remainingOnly) return null;
  return { today, recent, doneThisWeek: recent.filter(s => s.date >= monday).length, todoPlans, remainingOnly };
}

// This week's done sessions as draft-shaped days, so the week's set caps
// count what the client already did.
export const doneThisWeekDays = (history) => (history?.recent || [])
  .filter(s => s.date >= weekStart(history.today))
  .map(s => ({ dayLabel: s.name, exercises: s.exercises.map(e => ({ name: e.name, type: 'strength', setCount: e.sets })) }));

// The days a "remaining only" request builds: planned minus done, at least 1.
export const remainingDays = (planned, done) => Math.max(1, Math.round(Number(planned) || 0) - (Number(done) || 0));

// The user-prompt section. [] when there's no history.
export function historyPromptLines(history, catalog = []) {
  if (!history) return [];
  const lines = ['', `=== Recent training (last ${HISTORY_DAYS} days, newest first; today is ${label(history.today)}) ===`];
  if (history.recent.length) {
    history.recent.forEach(s => lines.push(`${label(s.date)} – ${s.name}: ${s.exercises.map(e => `${e.name} ×${e.sets}`).join(', ')}`));
  } else {
    lines.push('(no workouts logged in this time)');
  }
  const week = history.recent
    .filter(s => s.date >= addDays(history.today, -6))
    .map(s => ({ exercises: s.exercises.map(e => ({ name: e.name, type: 'strength', setCount: e.sets })) }));
  const sets = [...weeklySetsByMuscle(week, catalog).entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([m, n]) => `${m} ${Math.round(n * 10) / 10}`);
  if (sets.length) lines.push(`Working sets per muscle in the last 7 days: ${sets.join(', ')}.`);
  lines.push(`Workouts done this week (since Monday): ${history.doneThisWeek}.`);
  if (history.todoPlans.length) lines.push(`Coach plans already assigned but not done yet: ${history.todoPlans.join(', ')}.`);
  lines.push('Use this history: do not copy a recent session or an assigned plan; vary the accessory exercises (keeping the main compound lifts is fine so they can progress); give more work to muscles trained least in the last 7 days.');
  if (history.remainingOnly) {
    const left = remainingDays(history.remainingOnly.planned, history.doneThisWeek);
    lines.push(`ONLY THE DAYS LEFT THIS WEEK: the client trains ${history.remainingOnly.planned} days a week and has done ${history.doneThisWeek}, so build the remaining ${left}. Together with this week's done workouts they must make one balanced week — train what this week has missed, and on the first new day avoid muscles trained in the last 48 hours.`);
  }
  return lines;
}
