// The coach's "Send on WhatsApp" link to one assigned plan (?openPlan=<id>).
// It carries only the plan's id: the client signs in as usual and the plan is
// read from their own account, so nobody else can open it.
import { peekOpenDraft } from './openDraftHandoff';
import { wasWorkoutSaved } from './savedWorkoutGuard';

const PLAN_ID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isPlanId = (id) => PLAN_ID_RE.test(String(id || ''));

export const planLinkUrl = (planId, origin) => `${origin}/?openPlan=${encodeURIComponent(planId)}`;

export function planLinkMessage({ clientName, planName, url }) {
  const first = String(clientName || '').trim().split(/[\s@]+/)[0];
  const hi = first && first.toLowerCase() !== 'warrior' ? `Hi ${first}!` : 'Hi!';
  return `${hi} Your workout "${String(planName || '').trim()}" is ready. Tap to open it and press Start:\n${url}`;
}

// Kept for a week rather than for one page load: the link is often opened
// where the client isn't signed in yet, and signing in reloads the page.
const KEY = 'pendingPlanLink';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function rememberPlanLink(planId) {
  if (!isPlanId(planId)) return;
  try { localStorage.setItem(KEY, JSON.stringify({ planId, at: Date.now() })); } catch { /* storage blocked */ }
}

export function pendingPlanLink() {
  try {
    const { planId, at } = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (isPlanId(planId) && Date.now() - at < MAX_AGE_MS) return planId;
    localStorage.removeItem(KEY);
  } catch { /* unreadable or blocked: no link */ }
  return null;
}

export function clearPlanLink() {
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

const owner = () => localStorage.getItem('userId') || localStorage.getItem('userName') || 'Warrior';

// The name of the workout being logged right now ('' if unnamed), or null.
// WorkoutTracker keeps an open workout and ignores a queued plan.
export function openWorkoutName() {
  try {
    const raw = localStorage.getItem(`workoutDraft_${owner()}`);
    const draft = raw ? JSON.parse(raw) : peekOpenDraft(localStorage.getItem('userId'), localStorage.getItem('userName') || 'Warrior');
    if (!draft?.isLoggingWorkout || wasWorkoutSaved('self', draft.workoutTimerStartedAt)) return null;
    return draft.templateName || '';
  } catch { return null; }
}

// WorkoutTracker starts this plan the next time it mounts.
export function queuePlanStart(plan) {
  localStorage.setItem(`workoutTrackerLastTab_${owner()}`, 'log');
  localStorage.setItem(`workoutTrackerAutoStart_${owner()}`, JSON.stringify({ coachPlanId: plan.id, coachPlan: plan }));
}
