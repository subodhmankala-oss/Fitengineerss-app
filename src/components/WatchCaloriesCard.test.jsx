import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import WatchCaloriesCard from './WatchCaloriesCard';
import StepsDetail from './StepsDetail';

afterEach(cleanup);

describe('WatchCaloriesCard', () => {
  const base = { kcal: 348, durationSeconds: 3120, avgHr: 126, maxHr: 158 };
  it('says Measured by watch when every workout of the day was measured', () => {
    render(<WatchCaloriesCard {...base} watchSessions={1} sessions={1} />);
    expect(screen.getByText('Measured by watch')).toBeTruthy();
    expect(screen.getByText('348')).toBeTruthy();
    expect(screen.getByText('126 bpm')).toBeTruthy();
    expect(screen.getByText('158 bpm')).toBeTruthy();
  });
  it('says Mixed when only some were measured', () => {
    render(<WatchCaloriesCard {...base} watchSessions={1} sessions={2} />);
    expect(screen.getByText('Mixed')).toBeTruthy();
  });
  it('shows nothing when the watch did not measure the day', () => {
    const { container } = render(<WatchCaloriesCard {...base} avgHr={null} maxHr={null} watchSessions={0} sessions={1} />);
    expect(container.firstChild).toBeNull();
  });
});

describe('StepsDetail', () => {
  const days = [8000, 12000, 4000, 11000, 9000, 3000, 7200].map((steps, i) => ({ day: `2026-12-${12 + i}`, steps }));
  it('shows the best day, goal days and the chosen goal', () => {
    const { container } = render(<StepsDetail days={days} goal={10000} onGoal={() => {}} />);
    expect(container.querySelector('.sd-orange').textContent).toBe('12,000');
    expect(screen.getByText('2 of 7')).toBeTruthy();
    expect(screen.getByRole('button', { name: '10,000' }).className).toContain('on');
  });
});
