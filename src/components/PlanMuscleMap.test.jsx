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

  it('picks weak muscles and makes a plan for them', async () => {
    const onMakePlan = setup();
    expect(screen.queryByText('Make plan →')).toBeNull();
    fireEvent.click(chip('Hamstrings'));
    fireEvent.click(chip('Back'));
    expect(screen.getByText('2 muscles picked')).toBeTruthy();
    fireEvent.click(screen.getByText('Make plan →'));
    await waitFor(() => expect(onMakePlan).toHaveBeenCalledTimes(1));
    const plan = onMakePlan.mock.calls[0][0];
    expect(plan.planName).toBe('Hamstrings & Back');
    expect(plan.exercises.length).toBeGreaterThan(2);
    expect(plan.muscles[1]).toEqual({ muscle: 'Back', sets: 4, target: 16 });
  });

  it('unpicks on a second tap, and Clear drops them all', () => {
    setup();
    fireEvent.click(chip('Calves'));
    expect(chip('Calves').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(chip('Calves'));
    expect(screen.queryByText('Make plan →')).toBeNull();
    fireEvent.click(chip('Calves'));
    fireEvent.click(screen.getByText('Clear'));
    expect(screen.queryByText('Make plan →')).toBeNull();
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
