import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import WorkoutHeartCards from './WorkoutHeartCards';

afterEach(cleanup);

const heart = {
  started_at: '2026-12-18T10:00:00Z',
  ended_at: '2026-12-18T10:52:00Z',
  set_times: [{ name: 'Bench Press', times: [Date.parse('2026-12-18T10:10:00Z'), Date.parse('2026-12-18T10:13:00Z')] }],
  hr: {
    hrMax: 190, avg: 126, peak: 160,
    line: [[60, 100], [600, 140], [1200, 150], [1800, 120], [3000, 110]],
    exercises: [{ name: 'Bench Press', sets: 2, avg: 150, peak: 160, drop: 24, restSec: 90, verdict: 'good' }],
  },
};

describe('WorkoutHeartCards', () => {
  it('shows effort by muscle and heart rate by exercise with the recovery verdict', () => {
    render(<WorkoutHeartCards heart={heart} />);
    expect(screen.getByLabelText('Effort by muscle')).toBeTruthy();
    expect(screen.getByText('Chest')).toBeTruthy();
    expect(screen.getByLabelText('Heart rate by exercise')).toBeTruthy();
    expect(screen.getByText('Bench Press')).toBeTruthy();
    expect(screen.getByText('Rest just right')).toBeTruthy();
    expect(screen.getByText('down 24 bpm in 90 s')).toBeTruthy();
    expect(screen.getByText('avg 126 · peak 160 bpm')).toBeTruthy();
  });
  it('shows nothing without a heart-rate summary', () => {
    const { container } = render(<WorkoutHeartCards heart={{ ...heart, hr: null }} />);
    expect(container.firstChild).toBeNull();
  });
  it('leaves out the muscle card when no exercise has a heart rate', () => {
    render(<WorkoutHeartCards heart={{ ...heart, hr: { ...heart.hr, exercises: [{ name: 'Bench Press', sets: 2, avg: null, peak: null, drop: null, restSec: null, verdict: null }] } }} />);
    expect(screen.queryByLabelText('Effort by muscle')).toBeNull();
    expect(screen.getByLabelText('Heart rate by exercise')).toBeTruthy();
  });
});
