import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import LiveIgnitionStart, { HOLD_MS } from './LiveIgnitionStart';

const ARMS = { id: 'a', planName: 'Arm Day', exercises: [{ name: 'Barbell Curl', sets: [{ reps: 10, weight: 20 }] }] };
const PUSH = { id: 'p', planName: 'Push A', exercises: [{ name: 'Bench Press (Barbell)', sets: [{ reps: 8, weight: 60 }] }] };
const plans = { a: ARMS, p: PUSH };

const setup = (extra = {}) => {
  const props = {
    clientName: 'gk', date: '2026-11-29', onDateChange: vi.fn(),
    coachPlans: [{ plan: ARMS, note: 'Coach assigned' }],
    groups: [{ label: 'Saved plans', items: [{ id: 'a', name: 'Arm Day' }, { id: 'p', name: 'Push A' }] }],
    findPlan: id => plans[id], bodyWeightKg: 80,
    recentExercises: ['Squat', 'Lat Pulldown'],
    onStartPlan: vi.fn(), onStartEmpty: vi.fn(), onAddExercise: vi.fn(), onSearchExercise: vi.fn(), onPickMuscle: vi.fn(), onPickRegion: vi.fn(),
    ...extra,
  };
  render(<LiveIgnitionStart {...props} />);
  return props;
};

describe('LiveIgnitionStart', () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('starts the coach plan only after a full hold', () => {
    vi.useFakeTimers();
    const p = setup();
    const ring = screen.getByRole('button', { name: 'Hold to start' });

    fireEvent.pointerDown(ring, { button: 0 });
    act(() => { vi.advanceTimersByTime(HOLD_MS / 2); });
    fireEvent.pointerUp(ring);
    expect(p.onStartPlan).not.toHaveBeenCalled();
    expect(screen.getByText('Keep holding to start')).toBeTruthy();

    fireEvent.pointerDown(ring, { button: 0 });
    act(() => { vi.advanceTimersByTime(HOLD_MS); });
    expect(p.onStartPlan).toHaveBeenCalledWith(ARMS);
  });

  it('Templates: picks a row and starts that plan', () => {
    const p = setup();
    fireEvent.click(screen.getByRole('tab', { name: /Templates/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Push A/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Hold to start Push A' }));
    expect(p.onStartPlan).toHaveBeenCalledWith(PUSH);
  });

  it('Empty: recent chips add an exercise, the ring starts empty', () => {
    const p = setup();
    fireEvent.click(screen.getByRole('tab', { name: /Empty/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Squat' }));
    expect(p.onAddExercise).toHaveBeenCalledWith('Squat');
    fireEvent.click(screen.getByRole('button', { name: 'Hold to start empty' }));
    expect(p.onStartEmpty).toHaveBeenCalled();
  });

  const tapMuscle = (muscle) => {
    fireEvent.click(document.querySelector(`.lig-tap-body [data-muscle="${muscle}"]`));
    act(() => { vi.advanceTimersByTime(300); });
  };

  it('Empty: tapping Triceps offers its heads; a head opens its exercises', () => {
    vi.useFakeTimers();
    const p = setup();
    fireEvent.click(screen.getByRole('tab', { name: /Empty/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add exercise' }));
    expect(p.onSearchExercise).toHaveBeenCalled();

    tapMuscle('Triceps');
    expect(screen.getByText('Which part? Its exercises open next.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Long Head/ }));
    expect(p.onPickRegion).toHaveBeenCalledWith('Arms', 'Triceps Long Head');

    fireEvent.click(screen.getByRole('button', { name: /All Triceps exercises/ }));
    expect(p.onPickMuscle).toHaveBeenCalledWith('Triceps');
    fireEvent.click(screen.getByRole('button', { name: 'Back to the body' }));
    expect(document.querySelector('.lig-tap-body')).toBeTruthy();
  });

  it('Empty: a muscle with one part (Quads) goes straight to its exercises', () => {
    vi.useFakeTimers();
    const p = setup();
    fireEvent.click(screen.getByRole('tab', { name: /Empty/ }));
    tapMuscle('Quads');
    expect(p.onPickRegion).toHaveBeenCalledWith('Legs', 'Quads');
  });

  it('Coach plan: every coach plan has a chip, and the ring starts the picked one', () => {
    const p = setup({ coachPlans: [{ plan: ARMS, note: 'Coach assigned' }, { plan: PUSH, note: 'Done Nov 20' }] });
    expect(screen.getByText('Coach assigned · 1 of 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Push A' }));
    expect(screen.getByText('Done Nov 20 · 2 of 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hold to start' }));
    expect(p.onStartPlan).toHaveBeenCalledWith(PUSH);
  });

  it('opens on Templates when there is no coach plan', () => {
    setup({ coachPlans: [] });
    expect(screen.getByRole('tab', { name: /Templates/ }).getAttribute('aria-selected')).toBe('true');
  });
});
