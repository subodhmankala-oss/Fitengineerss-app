// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../services/databaseService', () => ({ __esModule: true, default: { getExerciseLibrary: vi.fn().mockResolvedValue([]) } }));
import PlanMuscleMap, { PlanMuscleSummary } from './PlanMuscleMap';

const TODAY = '2026-12-23';
const sets = (exercise_name, n) => Array.from({ length: n }, (_, i) => ({ log_date: TODAY, exercise_name, set_number: i + 1, reps: 10, weight_kg: 40 }));
const LOGS = [...sets('Bench Press', 14), ...sets('Lat Pulldown', 4)];
const setup = (onMakePlan = vi.fn().mockResolvedValue()) => {
  render(<PlanMuscleMap savedLogs={LOGS} liveRows={[]} today={TODAY} level="intermediate" onMakePlan={onMakePlan} />);
  return onMakePlan;
};
const chip = (name) => screen.getByRole('button', { name: new RegExp(`^${name} `) });

describe('PlanMuscleMap', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  const tick = () => {
    const [ex] = screen.getAllByTitle(/^Add /);
    const name = ex.title.slice(4);
    fireEvent.click(ex);
    return name;
  };

  it('opens the muscle sheet, ticks an exercise and puts just that in a plan', async () => {
    const onMakePlan = setup();
    expect(screen.queryByText('1 picked')).toBeNull();
    fireEvent.click(chip('Hamstrings'));
    expect(screen.getByRole('heading', { name: 'Hamstrings' })).toBeTruthy();
    const name = tick();
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 exercise to a new plan →' }));
    await waitFor(() => expect(onMakePlan).toHaveBeenCalledTimes(1));
    const plan = onMakePlan.mock.calls[0][0];
    expect(plan.planName).toBe('Hamstrings');
    expect(plan.exercises.map(e => e.name)).toEqual([name]);
  });

  it('un-ticking takes the exercise back out', () => {
    setup();
    fireEvent.click(chip('Calves'));
    const name = tick();
    fireEvent.click(screen.getByRole('button', { name: `Remove ${name}` }));
    expect(screen.queryByText(/to a new plan →/)).toBeNull();
  });

  it('remembers the fold', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Muscle heat map/ }));
    cleanup();
    setup();
    expect(screen.getByRole('button', { name: /Muscle heat map/ }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Not trained')).toBeNull();
  });

  it('editor strip follows the sets as they are edited', () => {
    render(<PlanMuscleSummary muscles={[{ muscle: 'Hamstrings', sets: 2, target: 16 }]} exercises={[{ name: 'Leg Curl (Lying)', sets: [{}, {}, {}] }]} />);
    expect(screen.getByText('2 → 5 of 16')).toBeTruthy();
  });
});
