// The AI draft dialog's Recent training section: the client's recent
// sessions go to the server, and "Only the days left this week" asks for
// planned minus done days.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import AIWorkoutBuilderModal from './AIWorkoutBuilderModal';
import databaseService from '../services/databaseService';

vi.mock('../services/databaseService', () => ({
  default: {
    getClientTrainingProfile: vi.fn(() => Promise.resolve(null)),
    getLibraryLevelPref: vi.fn(() => Promise.resolve({ level: 'intermediate' })),
    saveClientTrainingProfile: vi.fn(() => Promise.resolve({ success: true }))
  }
}));

const CLIENT = { id: 'u1', name: 'Test', goal: 'Muscle Building' };
const CATALOG = [{ name: 'Leg Press', muscle: 'Quadriceps', category: 'Legs' }];
const HISTORY = {
  today: '2026-12-03',
  recent: [
    { date: '2026-12-02', name: 'Push A', exercises: [{ name: 'Bench Press (Barbell)', sets: 3 }] },
    { date: '2026-12-01', name: 'Legs', exercises: [{ name: 'Leg Press', sets: 3 }] }
  ],
  doneThisWeek: 2,
  todoPlans: []
};

let requests;
beforeEach(() => {
  requests = [];
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
    requests.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ draft: { programSummary: 'S', days: [] } }), { status: 200 });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('AI draft dialog — recent training', () => {
  it('shows the recent sessions and sends them', async () => {
    render(<AIWorkoutBuilderModal client={CLIENT} coachId={null} catalog={CATALOG} history={HISTORY} onClose={() => {}} onGenerated={vi.fn()} />);
    expect(screen.getByText(/2 workouts in the last 2 weeks · 2 this week/)).toBeTruthy();
    expect(screen.getByText('Push A')).toBeTruthy();
    await waitFor(() => expect(databaseService.getLibraryLevelPref).toHaveBeenCalled());
    fireEvent.change(screen.getByPlaceholderText(/Create a 5-day/), { target: { value: 'Full body' } });
    fireEvent.click(screen.getByText(/Generate Draft/));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0].history.recent).toHaveLength(2);
    expect(requests[0].history.remainingOnly).toBeNull();
  });

  it('"Only the days left this week" needs the days a week, then sends them', async () => {
    const onGenerated = vi.fn();
    render(<AIWorkoutBuilderModal client={CLIENT} coachId={null} catalog={CATALOG} history={HISTORY} onClose={() => {}} onGenerated={onGenerated} />);
    await waitFor(() => expect(databaseService.getLibraryLevelPref).toHaveBeenCalled());
    fireEvent.change(screen.getByPlaceholderText(/Create a 5-day/), { target: { value: 'Full body' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Only the days left this week/ }));
    fireEvent.click(screen.getByText(/Generate Draft/));
    expect(await screen.findByText(/Pick how many days a week they train/)).toBeTruthy();
    expect(requests).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '4' }));
    expect(screen.getByRole('checkbox', { name: /2 of 4 done → builds 2/ })).toBeTruthy();
    fireEvent.click(screen.getByText(/Generate Draft/));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0].history.remainingOnly).toEqual({ planned: 4 });
    expect(requests[0].options.trainingDays).toBe(4);
    await waitFor(() => expect(onGenerated).toHaveBeenCalled());
    expect(onGenerated.mock.calls[0][1].history.remainingOnly).toEqual({ planned: 4 });
  });
});
