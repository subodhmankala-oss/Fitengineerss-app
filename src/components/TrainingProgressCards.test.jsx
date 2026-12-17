// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { TrainingLevelCard, BestLiftCard } from './TrainingProgressCards';
import { computeSkillLevel, computeBestLifts, sessionsFromWorkoutLogs } from '../utils/trainingProgress';

const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString('en-CA');
};

// Sessions every 3 days, the last one `lastDaysAgo` days ago, as workout_logs rows.
const seedLogs = (lastDaysAgo) => Array.from({ length: 10 }, (_, i) => ({
  log_date: daysAgo(lastDaysAgo + (9 - i) * 3),
  exercise_name: 'Bench Press',
  reps: 8,
  weight_kg: 40 + i,
}));

const renderLevel = (logs) => render(<TrainingLevelCard skillLevel={computeSkillLevel(sessionsFromWorkoutLogs(logs), [])} />);

describe('Training Level bar — idle drop is visible', () => {
  afterEach(cleanup);

  it('two idle weeks: amber tag, lost stretch and −2 next to the score', () => {
    const { container } = renderLevel(seedLogs(15));
    expect(screen.getByLabelText('Down 2 points')).toBeTruthy();
    expect(container.querySelector('.skill-level-score-drop').textContent).toBe('−2');
    expect(container.querySelector('.skill-level-marker.is-dropping')).toBeTruthy();
    expect(screen.getAllByTestId('skill-level-lost').length).toBeGreaterThan(0);
  });

  it('trained this week: none of the drop cues', () => {
    const { container } = renderLevel(seedLogs(1));
    expect(container.querySelector('.skill-level-marker')).toBeTruthy();
    expect(screen.queryByLabelText(/^Down \d/)).toBeNull();
    expect(container.querySelector('.skill-level-score-drop')).toBeNull();
    expect(screen.queryAllByTestId('skill-level-lost')).toHaveLength(0);
    expect(container.querySelector('.skill-level-score').textContent).toMatch(/^\d+\/100$/);
  });

  it('no workouts yet: Beginner at the start', () => {
    const level = computeSkillLevel([], []);
    expect(level).toMatchObject({ score: 0, tierIndex: 0, withinTierPct: 0, decay: 0 });
  });
});

describe('Best Lift', () => {
  afterEach(cleanup);

  it('heaviest set per exercise, top record first, others listed', () => {
    const logs = [
      { log_date: '2026-12-01', exercise_name: 'Squat', weight_kg: 80 },
      { log_date: '2026-12-03', exercise_name: 'Squat', weight_kg: 100 },
      { log_date: '2026-12-03', exercise_name: 'Bench Press', weight_kg: 60 },
      { log_date: '2026-12-05', exercise_name: 'Plank', weight_kg: 0 },
    ];
    const lifts = computeBestLifts(sessionsFromWorkoutLogs(logs));
    expect(lifts.label).toBe('Squat 100kg');
    expect(lifts.dateLabel).toBe('Dec 3');
    expect(lifts.otherPRs).toEqual([{ name: 'Bench Press', weight: 60, date: '2026-12-03' }]);
    render(<BestLiftCard lifts={lifts} />);
    expect(screen.getByText('Squat 100kg')).toBeTruthy();
    expect(screen.getByText('60kg')).toBeTruthy();
  });
});
