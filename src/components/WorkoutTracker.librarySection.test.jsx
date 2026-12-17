// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

// Same isolated data layer as WorkoutTracker.weekTemplates.test.jsx.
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

import WorkoutTracker from './WorkoutTracker';

const topTabNames = () => [...document.querySelectorAll('.workouts-segmented-tabs .tab-item-btn')].map(b => b.textContent.trim());

// Library is its own bottom tab in the client app (2026-12-04) and the
// Strength chart was removed (2026-12-17): the Workout tab is just the
// logger (no top tabs), the Library tab shows only the library.
describe('WorkoutTracker under the Workout / Library bottom tabs', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('userName', 'TestClient');
    localStorage.setItem('userId', 'u1');
    vi.clearAllMocks();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('Workout tab: no top tabs, and a remembered Library or Strength lands on Log Sets', async () => {
    localStorage.setItem('workoutTrackerLastTab_u1', 'templates');
    render(<WorkoutTracker section="workout" />);
    expect(screen.queryByTestId('tabs-tuck')).toBeNull();
    expect(await screen.findByText('Push Day')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Library' })).toBeNull();
  });

  it('Library tab: only the library, no top tabs', () => {
    localStorage.setItem('workoutTrackerLastTab_u1', 'analytics');
    render(<WorkoutTracker section="library" />);
    expect(screen.queryByTestId('tabs-tuck')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Library' })).toBeTruthy();
  });

  it('switching bottom tabs keeps the view; starting a workout from Library opens the Workout tab', async () => {
    localStorage.setItem('workoutTrackerLastTab_u1', 'log');
    const onOpenWorkout = vi.fn();
    const { rerender } = render(<WorkoutTracker section="workout" onOpenWorkout={onOpenWorkout} />);
    expect(await screen.findByText('Push Day')).toBeTruthy();

    rerender(<WorkoutTracker section="library" onOpenWorkout={onOpenWorkout} />);
    expect(screen.getByRole('heading', { name: 'Library' })).toBeTruthy();
    expect(onOpenWorkout).not.toHaveBeenCalled();

    rerender(<WorkoutTracker section="workout" onOpenWorkout={onOpenWorkout} />);
    expect(screen.getByText('Push Day')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Library' })).toBeNull();

    rerender(<WorkoutTracker section="library" onOpenWorkout={onOpenWorkout} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Start empty workout' }));
    expect(onOpenWorkout).toHaveBeenCalled();
  });

  it('without a section (standalone) Log Sets and Library stay; no Strength', () => {
    localStorage.setItem('workoutTrackerLastTab_u1', 'analytics');
    render(<WorkoutTracker />);
    expect(topTabNames()).toEqual(['Log Sets', 'Library']);
    expect(screen.queryByText('Strength Progression')).toBeNull();
  });
});
