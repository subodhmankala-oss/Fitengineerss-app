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

  it('Templates: the eye opens an overview — a recent workout shows what was done', () => {
    const RECENT = {
      id: 'r', planName: 'Sharing workout', date: '2026-11-23', createdBy: 'recent', durationSeconds: 6900, caloriesBurned: 540,
      exercises: [{ name: 'Bench Press (Barbell)', sets: [{ reps: 8, weight: 60 }, { reps: 8, weight: 60 }, { reps: 6, weight: 60 }] }],
    };
    const all = { ...plans, r: RECENT };
    const p = setup({
      groups: [{ label: 'Recent workouts', items: [{ id: 'r', name: 'Sharing workout', meta: '23 Nov' }] }],
      findPlan: id => all[id],
    });
    fireEvent.click(screen.getByRole('tab', { name: /Templates/ }));
    fireEvent.click(screen.getByRole('button', { name: 'See Sharing workout' }));
    const sheet = screen.getByRole('dialog', { name: 'Sharing workout overview' });
    expect(sheet.textContent).toContain('You did this on');
    expect(sheet.textContent).toContain('1 h 55 m');
    expect(sheet.textContent).toContain('3 sets · 8, 8, 6 · 60 kg');
    expect(sheet.textContent).toContain('540');
    fireEvent.click(screen.getByRole('button', { name: 'Use this workout' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hold to start Sharing workout' }));
    expect(p.onStartPlan).toHaveBeenCalledWith(RECENT);
  });

  it('Templates: the eye is its own button, not inside the row button, and does not pick the row', () => {
    setup();
    fireEvent.click(screen.getByRole('tab', { name: /Templates/ }));
    const eye = screen.getAllByRole('button', { name: /^See / })[1];
    expect(eye.closest('button.lig-row-main')).toBeNull();
    const row = eye.closest('.lig-row');
    expect(row.classList.contains('is-on')).toBe(false);
    fireEvent.click(eye);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(row.classList.contains('is-on')).toBe(false);
  });

  it('Templates: a template overview shows the plan', () => {
    setup();
    fireEvent.click(screen.getByRole('tab', { name: /Templates/ }));
    fireEvent.click(screen.getByRole('button', { name: 'See Push A' }));
    const sheet = screen.getByRole('dialog', { name: 'Push A overview' });
    expect(sheet.textContent).toContain('The plan');
    expect(sheet.textContent).toContain('1 × 8');
    expect(screen.getByRole('button', { name: 'Use this plan' })).toBeTruthy();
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

  it('Empty: a part\'s "More" sheet lists other exercises; + adds, ✓ removes, search filters', () => {
    vi.useFakeTimers();
    setup();
    fireEvent.click(screen.getByRole('tab', { name: /Empty/ }));
    tapMuscle('Triceps');
    fireEvent.click(screen.getByRole('button', { name: 'More Triceps Long Head exercises' }));
    const sheet = screen.getByRole('dialog', { name: 'Triceps Long Head exercises' });
    const rows = [...sheet.querySelectorAll('.lig-more-row')];
    expect(rows.length).toBeGreaterThan(3);
    const second = rows[1].querySelector('.lig-more-name').firstChild.textContent;
    fireEvent.click(rows[1]);
    expect(queued()).toEqual([second]);
    expect(rows[1].getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(rows[1]);
    expect(queued()).toEqual([]);

    fireEvent.change(sheet.querySelector('.lig-more-search'), { target: { value: 'zzzz' } });
    expect(sheet.textContent).toContain('No triceps long head exercise matches');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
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

  // Program track: Day 1 done, Day 2 new (up next).
  const DAY1 = { id: 'd1', planName: 'Full Body – Day 1', exercises: [{ name: 'Back Squat', sets: [{ reps: 8, weight: 40 }, { reps: 8, weight: 40 }] }] };
  const DAY2 = { id: 'd2', planName: 'Full Body – Day 2', exercises: [{ name: 'Bench Press (Barbell)', sets: [{ reps: 10, weight: 50 }] }] };
  const track = [
    { plan: DAY1, label: 'Day 1', status: 'done', note: 'Done Dec 1', short: 'Done Dec 1', lastStats: '52 min · 340 kcal' },
    { plan: DAY2, label: 'Day 2', status: 'new', note: 'Not done yet' },
  ];

  it('Coach plan track: opens on up next; tapping a done day offers to do it again', () => {
    const p = setup({ coachPlans: track, startIdx: 1 });
    expect(screen.getByRole('tab', { name: 'Day 2, Up next · new' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('Day 2 of 2 · up next')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hold to start' }));
    expect(p.onStartPlan).toHaveBeenCalledWith(DAY2);

    fireEvent.click(screen.getByRole('tab', { name: 'Day 1, Done Dec 1' }));
    expect(screen.getByText('Done Dec 1 · do again')).toBeTruthy();
    expect(screen.getByText(/Last time 52 min · 340 kcal/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hold to do Day 1 again' }));
    expect(p.onStartPlan).toHaveBeenLastCalledWith(DAY1);
  });

  it('Coach plan: Exercises switch lists the plan with sets × reps and last kg, and is remembered', () => {
    localStorage.removeItem('ligPlanView');
    setup({ coachPlans: track, startIdx: 0, savedLogs: [{ exercise_name: 'Back Squat', log_date: '2026-12-01', weight_kg: 60 }] });
    fireEvent.click(screen.getByRole('tab', { name: 'Exercises' }));
    expect(document.querySelector('.lig-ex').textContent).toBe('1Back Squat2 × 8 · 60 kg');
    expect(localStorage.getItem('ligPlanView')).toBe('list');
    cleanup();
    setup({ coachPlans: track, startIdx: 0 });
    expect(screen.getByRole('tab', { name: 'Exercises' }).getAttribute('aria-selected')).toBe('true');
    localStorage.removeItem('ligPlanView');
  });

  it('opens on Templates when there is no coach plan', () => {
    setup({ coachPlans: [] });
    expect(screen.getByRole('tab', { name: /Templates/ }).getAttribute('aria-selected')).toBe('true');
  });
});
