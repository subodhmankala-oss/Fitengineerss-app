// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';

// Plan tab → Share: WhatsApp links to assigned plans.
// Same isolated data layer as TrainerDashboard.leftovers.test.jsx.
const CLIENT = { id: 'c1', userName: 'Asha', role: 'client', phone: '9812345670', coach_id: 'coach1' };
const OTHER = { id: 'c2', userName: 'Ravi', role: 'client', phone: '9812345671', coach_id: 'coach1' };
vi.mock('../utils/pushNotify', () => ({ notifyEvent: vi.fn() }));
vi.mock('../utils/whatsappNudge', async (orig) => ({ ...(await orig()), openWhatsapp: vi.fn() }));
vi.mock('../services/databaseService', () => {
  const known = {
    resolveUserId: vi.fn().mockResolvedValue('coach1'),
    getAllUsers: vi.fn(),
    getWorkoutDraft: vi.fn(),
    getWorkoutLogsForUser: vi.fn(),
    getWorkoutPlansForUser: vi.fn(),
    saveWorkoutDraft: vi.fn().mockResolvedValue(undefined),
    deleteWorkoutDraft: vi.fn().mockResolvedValue(undefined),
    saveWorkoutSession: vi.fn().mockResolvedValue(undefined),
    handOverLiveSession: vi.fn(),
    getLatestCoachNoteSentAt: vi.fn().mockResolvedValue(null),
    getCoachReminderAssets: vi.fn().mockResolvedValue(null),
    getPlatformStats: vi.fn().mockResolvedValue({ totalWorkoutsLoggedThisWeek: 0, totalActiveClients: 0 }),
    supabase: null
  };
  const svc = new Proxy(known, {
    get(target, prop) {
      if (!(prop in target)) target[prop] = vi.fn().mockResolvedValue([]);
      return target[prop];
    }
  });
  return { __esModule: true, default: svc, isSuperAdmin: () => false, isSupabaseConfigured: false };
});

import databaseService from '../services/databaseService';
import TrainerDashboard from './TrainerDashboard';
import { openWhatsapp } from '../utils/whatsappNudge';
import { CoachTourProvider } from '../context/CoachTourContext';

const renderPlans = () => render(
  <CoachTourProvider>
    <TrainerDashboard handleLogout={() => {}} deepLinkClient={{ id: CLIENT.id, tab: 'plans', nonce: 1 }} />
  </CoachTourProvider>
);

const ID1 = '11111111-2222-3333-4444-555555555555';
const ID2 = '22222222-2222-3333-4444-555555555555';
const PLAN = { id: ID1, planName: 'Leg Day', createdBy: 'coach', exercises: [{ name: 'Squat', sets: [{ reps: 10, weight: 20 }] }] };

describe('Coach shares an assigned plan', { timeout: 30000 }, () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('userId', 'coach1');
    localStorage.setItem('userRole', 'coach');
    localStorage.setItem('coachTourSeen', 'true');
    databaseService.getAllUsers.mockResolvedValue([CLIENT, OTHER]);
    databaseService.getWorkoutDraft.mockResolvedValue(null);
    databaseService.getWorkoutLogsForUser.mockResolvedValue([]);
    databaseService.getWorkoutPlansForUser.mockResolvedValue([PLAN]);
    databaseService.saveWorkoutPlan = vi.fn().mockResolvedValue({ ...PLAN, id: ID2 });
  });
  afterEach(() => { cleanup(); localStorage.clear(); });

  it('sends this client their link, and each other client the link to their own copy', async () => {
    renderPlans();
    fireEvent.click(await screen.findByRole('button', { name: 'Plan actions' }, { timeout: 15000 }));
    fireEvent.click(screen.getByRole('button', { name: 'Share plan' }));
    fireEvent.click(screen.getByText('Send to Asha on WhatsApp'));
    expect(openWhatsapp).toHaveBeenLastCalledWith('919812345670', expect.stringContaining(`openPlan=${ID1}`));

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByText('Share with 1 client'));
    fireEvent.click(await screen.findByText('Send to Ravi on WhatsApp'));
    expect(openWhatsapp).toHaveBeenLastCalledWith('919812345671', expect.stringContaining(`openPlan=${ID2}`));
    await waitFor(() => expect(screen.queryByRole('checkbox')).toBeNull());
  });
});
