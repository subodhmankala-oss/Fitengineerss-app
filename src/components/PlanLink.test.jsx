import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const { getPlans, openWhatsapp } = vi.hoisted(() => ({ getPlans: vi.fn(), openWhatsapp: vi.fn() }));
vi.mock('../services/databaseService', () => ({ default: { getWorkoutPlansForUser: getPlans } }));
vi.mock('../utils/whatsappNudge', async (orig) => ({ ...(await orig()), openWhatsapp }));

import PlanLinkSheet from './PlanLinkSheet';
import PlanLinkButtons from './PlanLinkButtons';
import { clearPlanLink, pendingPlanLink, rememberPlanLink } from '../utils/planLink';
import { parseDeepLink, tabForDeepLink } from '../utils/deepLink';

const ID = '11111111-2222-3333-4444-555555555555';
const PLAN = { id: ID, planName: 'Push Day', createdBy: 'coach', exercises: [{ name: 'Bench Press', sets: [{ reps: 10 }, { reps: 10 }] }] };

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('userId', 'u1');
  getPlans.mockReset().mockResolvedValue([PLAN]);
  openWhatsapp.mockReset();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const show = () => {
  const on = { onStart: vi.fn(), onOpenWorkout: vi.fn(), onClose: vi.fn() };
  render(<PlanLinkSheet planId={ID} {...on} />);
  return on;
};

describe('coach side', () => {
  it('sends the client a link that the app understands', () => {
    render(<PlanLinkButtons client={{ userName: 'Asha Rao', phone: '9812345670' }} planId={ID} planName="Push Day" />);
    fireEvent.click(screen.getByText('Send to Asha Rao on WhatsApp'));
    const [phone, text] = openWhatsapp.mock.calls[0];
    expect(phone).toBe('919812345670');
    expect(text).toContain('Hi Asha! Your workout "Push Day"');
    const link = parseDeepLink(new URL(text.split('\n')[1]).search);
    expect(link).toEqual({ openPlan: ID });
    expect(tabForDeepLink(link)).toBe('workouts');
  });

  it('offers no link for a plan that never reached the server', () => {
    render(<PlanLinkButtons client={{ userName: 'Asha' }} planId="plan-123" planName="Push Day" />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('remembered link', () => {
  it('survives signing in, for a week', () => {
    vi.useFakeTimers();
    rememberPlanLink('nonsense');
    expect(pendingPlanLink()).toBeNull();
    rememberPlanLink(ID);
    expect(pendingPlanLink()).toBe(ID);
    vi.advanceTimersByTime(8 * 86400000);
    expect(pendingPlanLink()).toBeNull();
    rememberPlanLink(ID);
    clearPlanLink();
    expect(pendingPlanLink()).toBeNull();
  });
});

describe('client side', () => {
  it('shows the workout and starts it', async () => {
    const on = show();
    expect(await screen.findByText('Push Day')).toBeTruthy();
    expect(screen.getByText('2 × 10')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    expect(on.onStart).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem('workoutTrackerAutoStart_u1'))).toEqual({ coachPlanId: ID, coachPlan: PLAN });
  });

  it('never replaces a workout already in progress', async () => {
    localStorage.setItem('workoutDraft_u1', JSON.stringify({ isLoggingWorkout: true, templateName: 'Leg Day' }));
    const on = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Go to my workout' }));
    expect(on.onOpenWorkout).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Start workout' })).toBeNull();
    expect(localStorage.getItem('workoutTrackerAutoStart_u1')).toBeNull();
  });

  it('says so when the plan is not on this account, and can retry', async () => {
    getPlans.mockResolvedValueOnce([]);
    show();
    expect(await screen.findByText('Workout not found')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Push Day')).toBeTruthy();
  });
});
