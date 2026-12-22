// @vitest-environment jsdom
import React, { useState } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import MuscleRegionBreakdown from './MuscleRegionBreakdown';
import { partStatus } from '../../utils/partStatus';
import { queueWorkoutAdd, unqueueWorkoutAdd, getPendingWorkoutAdds } from '../../utils/pendingWorkoutAdds';

const regions = [
  { id: 'Lats', sets: 0, band: { min: 4, max: 8 }, hint: '', exercises: [], suggestions: ['Lat Pulldown', 'Pull Up'], tier: null },
  { id: 'Mid Back', sets: 0, band: { min: 4, max: 8 }, hint: '', exercises: [], suggestions: ['Seated Cable Row'], tier: null },
];

// Same wiring as WorkoutProgressDashboard: the queue is the source of truth.
function Harness() {
  const [queued, setQueued] = useState(() => getPendingWorkoutAdds());
  return (
    <MuscleRegionBreakdown
      muscle="Back"
      regions={regions}
      focusRegion="Lats"
      onAddExercise={n => { queueWorkoutAdd(n); setQueued(getPendingWorkoutAdds()); }}
      onRemoveExercise={n => { unqueueWorkoutAdd(n); setQueued(getPendingWorkoutAdds()); }}
      addedNames={queued}
      addedCount={queued.length}
      onGoToWorkout={() => {}}
    />
  );
}

describe('Muscle part "Try these" chips', () => {
  afterEach(() => { cleanup(); localStorage.clear(); });

  it('tick several, and tap a ticked one again to untick it', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /Lat Pulldown/ }));
    fireEvent.click(screen.getByRole('button', { name: /Pull Up/ }));
    expect(getPendingWorkoutAdds()).toEqual(['Lat Pulldown', 'Pull Up']);
    expect(screen.getByText('Add 2 exercises to my workout →')).toBeTruthy();

    const ticked = screen.getByRole('button', { name: /Lat Pulldown/ });
    expect(ticked.getAttribute('aria-pressed')).toBe('true');
    expect(ticked.disabled).toBe(false);
    fireEvent.click(ticked);
    expect(getPendingWorkoutAdds()).toEqual(['Pull Up']);
    expect(screen.getByRole('button', { name: /Lat Pulldown/ }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Add 1 exercise to my workout →')).toBeTruthy();
  });

  it('remembers ticks made on another muscle', () => {
    queueWorkoutAdd('Pull Up');
    queueWorkoutAdd('Incline Bench Press');
    render(<Harness />);
    expect(screen.getByRole('button', { name: /Pull Up/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Add 2 exercises to my workout →')).toBeTruthy();
  });
});

describe('Muscle part status', () => {
  afterEach(() => { cleanup(); });
  const band = { min: 4, max: 7 };

  it('says under, done or over in one short tag', () => {
    expect(partStatus({ sets: 2, band })).toMatchObject({ key: 'under', tag: '2 to go', filled: 2, dots: 4 });
    expect(partStatus({ sets: 3.5, band })).toMatchObject({ tag: '1 to go', filled: 3 });
    expect(partStatus({ sets: 6, band })).toMatchObject({ key: 'done', filled: 4, extra: 0 });
    expect(partStatus({ sets: 8, band })).toMatchObject({ key: 'over', tag: 'Rest it', extra: 4 });
    expect(partStatus({ sets: 3, band: null })).toBeNull();
  });

  it('offers no more exercises for a part that needs rest', () => {
    const part = { id: 'Lats', sets: 9, band, hint: '', exercises: [], suggestions: ['Pull Up'], tier: null };
    render(<MuscleRegionBreakdown muscle="Back" regions={[part]} onAddExercise={() => {}} />);
    expect(screen.getByText('Rest it')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Pull Up/ })).toBeNull();
  });
});

describe('Tapped part is the one open card', () => {
  afterEach(() => { cleanup(); });

  it('lists every part, but only the tapped one shows exercises; tapping a folded one opens it', () => {
    render(<MuscleRegionBreakdown muscle="Back" regions={regions} focusRegion="Lats" onAddExercise={() => {}} />);
    expect(screen.getByText('Inside Back')).toBeTruthy();
    expect(screen.getByText('Mid Back')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Lat Pulldown/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Seated Cable Row/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show Mid Back exercises' }));
    expect(screen.getByRole('button', { name: /Seated Cable Row/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Lat Pulldown/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Show Lats exercises' })).toBeTruthy();
  });

  it('opens every part when opened without one', () => {
    render(<MuscleRegionBreakdown muscle="Back" regions={regions} onAddExercise={() => {}} />);
    expect(screen.getByRole('button', { name: /Lat Pulldown/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Seated Cable Row/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Show / })).toBeNull();
  });
});
