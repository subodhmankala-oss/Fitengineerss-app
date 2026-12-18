import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PlanDoneRow } from './CoachPlanCards';

afterEach(cleanup);

const entry = {
  plan: { id: 'p2', planName: 'Full Body – Day 2', exercises: [] },
  latest: { date: '2026-12-08', durationMinutes: 47, calories: 184 },
};
const actions = { onLogLive() {}, onEdit() {}, onCopy() {}, onShare() {}, onDelete() {} };

describe('PlanDoneRow ···', () => {
  it('opens the action pill and does not open the session', () => {
    const onToggleMenu = vi.fn();
    const onOpen = vi.fn();
    render(<PlanDoneRow entry={entry} menuOpen={false} dimmed={false} onToggleMenu={onToggleMenu} onOpen={onOpen} actions={actions} />);
    fireEvent.click(screen.getByRole('button', { name: 'Plan actions' }));
    expect(onToggleMenu).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('shows the pill when open', () => {
    render(<PlanDoneRow entry={entry} menuOpen dimmed={false} onToggleMenu={() => {}} onOpen={() => {}} actions={actions} />);
    expect(screen.getByRole('button', { name: 'Edit plan' })).toBeTruthy();
  });
});

// On iPhone the touch-only 44px tap-area ::after of a [role="button"] row was
// painted over the row's own ··· button and took its taps. Rows that hold
// their own controls must be left out of that rule.
describe('touch tap-area rule', () => {
  it('skips tappable rows that contain buttons', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const rule = css.split('\n').find(l => l.includes('[role="button"]') && l.includes('::after {'));
    expect(rule).toBeTruthy();
    expect(rule).toMatch(/:has\(button, \[role="button"\]/);
  });
});
