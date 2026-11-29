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
    onStartPlan: vi.fn(), onStartEmpty: vi.fn(), onSearchExercise: vi.fn(),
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

  const tapMuscle = (muscle) => {
    fireEvent.click(document.querySelector(`.lig-tap-body [data-muscle="${muscle}"]`));
    act(() => { vi.advanceTimersByTime(300); });
  };
  const queued = () => [...document.querySelectorAll('.lig-queue-chip')].map(el => el.textContent);

  it('Empty: Triceps → one tap on Long Head adds its exercise; the ring starts with it', () => {
    vi.useFakeTimers();
    const p = setup();
    fireEvent.click(screen.getByRole('tab', { name: /Empty/ }));
    tapMuscle('Triceps');
    const longHead = screen.getByRole('button', { name: /\(Triceps Long Head\)$/ });
    const name = longHead.getAttribute('aria-label').match(/^Add (.+) \(/)[1];
    fireEvent.click(longHead);
    expect(queued()).toEqual([name]);
    // The tile now offers the next one, never the same twice.
    expect(screen.getByRole('button', { name: /\(Triceps Long Head\)$/ }).getAttribute('aria-label')).not.toContain(`Add ${name} `);

    fireEvent.click(screen.getByRole('button', { name: 'Hold to start · 1 exercise' }));
    expect(p.onStartEmpty).toHaveBeenCalledWith([name]);
  });

  it('Empty: a muscle with no parts (Tibialis) is added on the first tap; ✕ removes', () => {
    vi.useFakeTimers();
    const p = setup();
    fireEvent.click(screen.getByRole('tab', { name: /Empty/ }));
    tapMuscle('Tibialis');
    expect(queued()).toHaveLength(1);
    tapMuscle('Triceps');
    fireEvent.click(screen.getByRole('button', { name: /\(Triceps Long Head\)$/ }));
    expect(queued()).toHaveLength(2);
    const second = queued()[1];
    fireEvent.click(screen.getByRole('button', { name: `Remove ${second}` }));
    expect(queued()).toHaveLength(1);
    // No "Recent" row any more.
    expect(screen.queryByText('Recent')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Search more exercises' }));
    expect(p.onSearchExercise).toHaveBeenCalledWith(queued());
  });

  it('Empty: "Behind this week" chips add the gap exercise in one tap', () => {
    const p = setup({ savedLogs: [] });
    fireEvent.click(screen.getByRole('tab', { name: /Empty/ }));
    const chip = document.querySelector('.lig-chip.is-gap');
    expect(chip).toBeTruthy();
    const name = chip.querySelector('b').textContent;
    fireEvent.click(chip);
    expect(queued()).toEqual([name]);
    fireEvent.click(screen.getByRole('button', { name: 'Hold to start · 1 exercise' }));
    expect(p.onStartEmpty).toHaveBeenCalledWith([name]);
  });

  it('Empty: with nothing added, the ring starts an empty workout', () => {
    const p = setup();
    fireEvent.click(screen.getByRole('tab', { name: /Empty/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Hold to start empty' }));
    expect(p.onStartEmpty).toHaveBeenCalledWith([]);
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
