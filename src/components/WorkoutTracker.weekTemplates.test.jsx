// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

// Same isolated data layer as WorkoutTracker.oneTap.test.jsx.
vi.mock('../services/databaseService', () => {
  const svc = {
    getDefaultWorkoutTemplates: vi.fn().mockResolvedValue([]),
    getGenericWorkoutsByLevel: vi.fn().mockResolvedValue([]),
    getWorkoutPlansForUser: vi.fn().mockResolvedValue([]),
    getOwnCoachConnection: vi.fn().mockResolvedValue({ connected: false }),
    resolveUserId: vi.fn().mockResolvedValue('u1'),
    getWorkoutLogsForUser: vi.fn().mockResolvedValue([]),
    getExerciseLibrary: vi.fn().mockResolvedValue([]),
    saveWorkoutSession: vi.fn().mockResolvedValue(undefined),
    saveWorkoutPlan: vi.fn().mockResolvedValue(undefined),
    getWorkoutDraft: vi.fn().mockResolvedValue(null),
    saveWorkoutDraft: vi.fn().mockResolvedValue(undefined),
    deleteWorkoutDraft: vi.fn().mockResolvedValue(undefined),
    BUILTIN_TEMPLATES: []
  };
  return { __esModule: true, default: svc, isTrainer: () => false };
});

vi.mock('../utils/alarmSound', () => ({ playAlarmBeeps: vi.fn(), unlockAudio: vi.fn() }));

import databaseService from '../services/databaseService';
import WorkoutTracker from './WorkoutTracker';

const renderWorkoutTracker = () => render(<WorkoutTracker />);

const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

describe('WorkoutTracker routine picker templates', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('userName', 'TestClient');
    localStorage.setItem('userId', 'u1');
    localStorage.setItem('workoutTrackerLastTab_u1', 'log');
    vi.clearAllMocks();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('always pins Push / Pull / Leg Day, and starts one with its exercises', async () => {
    renderWorkoutTracker();
    expect(await screen.findByText('Push Day')).toBeTruthy();
    expect(screen.getByText('Pull Day')).toBeTruthy();
    expect(screen.getByText('Leg Day')).toBeTruthy();
    expect(screen.getByText('Push / Pull / Legs')).toBeTruthy();

    fireEvent.click(screen.getByText('Push Day').closest('button'));
    fireEvent.click(screen.getByRole('button', { name: 'Hold to start Push Day' }));
    expect(await screen.findByTestId('workout-head')).toBeTruthy();
    expect(screen.getAllByText('Bench Press (Barbell)').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Triceps Pushdown').length).toBeGreaterThan(0);
  });

  it('offers Push / Pull / Legs and this week in the name sheet', async () => {
    databaseService.getWorkoutLogsForUser.mockResolvedValue([
      { log_date: daysAgo(1), plan_name: 'Arms Blast', exercise_name: 'Bicep Curl (Dumbbell)', set_number: 1, reps: 12, weight_kg: 10 },
      { log_date: daysAgo(30), plan_name: 'Leg Day', exercise_name: 'Leg Press', set_number: 1, reps: 10, weight_kg: 80 }
    ]);
    renderWorkoutTracker();
    await screen.findByText('Arms Blast');
    fireEvent.click(screen.getByRole('tab', { name: 'Empty' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hold to start empty' }));
    expect(await screen.findByTestId('workout-head')).toBeTruthy();

    fireEvent.click(screen.getByTitle('Name and plans'));
    const sheet = screen.getByRole('dialog', { name: 'Workout name and plans' });
    const groups = [...sheet.querySelectorAll('h4')].map(h => h.textContent);
    expect(groups.slice(0, 2)).toEqual(['Push / Pull / Legs', 'This week']);

    fireEvent.click([...sheet.querySelectorAll('.wh-row')].find(b => b.textContent === 'Leg Day'));
    expect((await screen.findAllByText('Leg Press')).length).toBeGreaterThan(0);
    // kg pre-filled from the client's last Leg Press, not left blank.
    expect(screen.getAllByRole('button', { name: '80' }).length).toBeGreaterThan(0);
  });

  it('lists this week\'s workouts but not older ones', async () => {
    databaseService.getWorkoutLogsForUser.mockResolvedValue([
      { log_date: daysAgo(2), plan_name: 'Arms Blast', exercise_name: 'Bicep Curl (Dumbbell)', set_number: 1, reps: 12, weight_kg: 10 },
      { log_date: daysAgo(10), plan_name: 'Old Session', exercise_name: 'Leg Press', set_number: 1, reps: 10, weight_kg: 80 }
    ]);
    renderWorkoutTracker();
    expect(await screen.findByText('Arms Blast')).toBeTruthy();
    // Older ones sit under Recent workouts, not This week.
    const week = [...document.querySelectorAll('.lig-group')].find(g => g.querySelector('.lig-group-label').textContent === 'This week');
    expect(week.textContent).toContain('Arms Blast');
    expect(week.textContent).not.toContain('Old Session');
  });
});
