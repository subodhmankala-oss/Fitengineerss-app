import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import CoachClientList from './CoachClientList';

// No vitest globals here, so unmount ourselves: otherwise React work left
// over after the last test runs once jsdom is gone ("window is not defined").
afterEach(cleanup);

const base = { email: 'x@example.com', last_login: null, coach_id: 'coach-1' };

function renderList(clients) {
  return render(
    <CoachClientList
      clients={clients}
      glances={{}}
      onOpen={() => {}}
      hasUnread={() => false}
      isNewConnection={() => false}
    />
  );
}

describe('CoachClientList goals', () => {
  it('shows both goals beside the name, main goal first, no pill', () => {
    const { container } = renderList([
      { ...base, id: 'c1', userName: 'Shubham Shetty', userGoal: 'Muscle Building', userSecondaryGoal: 'Fat Loss' },
    ]);
    const line = container.querySelector('.ccl-name-line');
    const goals = [...line.querySelectorAll('.ccl-goal')];
    expect(goals.map(g => g.textContent)).toEqual(['Muscle', 'Fat loss']);
    expect(goals.map(g => g.className)).toEqual(['ccl-goal muscle', 'ccl-goal fat']);
    expect(container.querySelector('.ccl-pill.goal')).toBeNull();
  });

  it('shows one goal when there is no second goal, and none when unset', () => {
    const { container } = renderList([
      { ...base, id: 'c1', userName: 'Rahul Kumar', userGoal: 'Gut Health', userSecondaryGoal: '' },
      { ...base, id: 'c2', userName: 'Anita Menon', userGoal: '' },
    ]);
    const lines = container.querySelectorAll('.ccl-name-line');
    expect([...lines[0].querySelectorAll('.ccl-goal')].map(g => g.textContent)).toEqual(['Gut fix']);
    expect(lines[1].querySelectorAll('.ccl-goal')).toHaveLength(0);
  });

  it('drops the "N this week" text but keeps the last-workout line for an empty week', () => {
    const g = (days, label) => ({ days, offDays: days.map(() => false), todayIndex: 2, weekCount: days.filter(Boolean).length, needsYou: false, label });
    const { container } = render(
      <CoachClientList
        clients={[
          { ...base, id: 'c1', userName: 'Priya Rao', userGoal: 'Fat Loss' },
          { ...base, id: 'c2', userName: 'Anita Menon', userGoal: '' },
        ]}
        glances={{
          c1: g([true, false, true, false, false, false, false], 'Trained today'),
          c2: g([false, false, false, false, false, false, false], 'Last workout 5 days ago'),
        }}
        onOpen={() => {}}
        hasUnread={() => false}
        isNewConnection={() => false}
      />
    );
    const rows = container.querySelectorAll('.ccl-row');
    expect(rows[0].querySelector('.ccl-sub-text')).toBeNull();
    expect(rows[0].textContent).not.toMatch(/this week/);
    expect(rows[1].querySelector('.ccl-sub-text').textContent).toBe('Last workout 5 days ago');
  });

  it('while workouts load: names and goals show, each row gets 7 pulsing day dots', () => {
    const { container } = render(
      <CoachClientList
        clients={[
          { ...base, id: 'c1', userName: 'Nagesh A', userGoal: 'Fat Loss' },
          { ...base, id: 'c2', userName: 'Vinitha Reddy', userGoal: 'Fat Loss' },
        ]}
        glances={null}
        onOpen={() => {}}
        hasUnread={() => false}
        isNewConnection={() => false}
      />
    );
    const loading = container.querySelectorAll('.ccl-week-loading');
    expect(loading).toHaveLength(2);
    expect(loading[0].querySelectorAll('.ccl-day')).toHaveLength(7);
    expect(loading[1].style.getPropertyValue('--row-delay')).toBe('0.12s');
    expect(container.textContent).toContain('Nagesh A');
    expect(container.textContent).not.toMatch(/days since last workout/);
  });

  it('does not repeat a goal picked twice', () => {
    const { container } = renderList([
      { ...base, id: 'c1', userName: 'Priya Rao', userGoal: 'Fat Loss', userSecondaryGoal: 'Fat Loss' },
    ]);
    expect(container.querySelectorAll('.ccl-goal')).toHaveLength(1);
  });
});

describe('CoachClientList live order', () => {
  const names = c => [...c.querySelectorAll('.ccl-name')].map(n => n.textContent);
  const clients = [
    { ...base, id: 'c1', userName: 'Nikhil' },
    { ...base, id: 'c2', userName: 'Yugandhar' },
    { ...base, id: 'c3', userName: 'Sowmya' },
    { ...base, id: 'c4', userName: 'Paused', paused_at: '2026-11-01' },
  ];
  const renderLive = liveIds => render(
    <CoachClientList clients={clients} glances={{}} liveIds={liveIds} onOpen={() => {}}
      hasUnread={() => false} isNewConnection={() => false} />
  );

  it('puts clients training now at the top, others keep their order', () => {
    const { container } = renderLive(new Set(['c3', 'c2']));
    expect(names(container)).toEqual(['Yugandhar', 'Sowmya', 'Nikhil', 'Paused']);
  });

  it('keeps the original order when nobody is training, and ignores paused clients', () => {
    const { container } = renderLive(new Set(['c4']));
    expect(names(container)).toEqual(['Nikhil', 'Yugandhar', 'Sowmya', 'Paused']);
  });
});

describe('CoachClientList training-now line', () => {
  const clients = [{ ...base, id: 'c1', userName: 'Pavani' }];
  const glances = { c1: { todayIndex: 1, days: [true, true, false, false, false, false, false], weekCount: 2, label: '' } };
  const renderRow = live => render(
    <CoachClientList clients={clients} glances={glances} liveIds={live} onOpen={() => {}}
      hasUnread={() => false} isNewConnection={() => false} />
  );

  it('names the workout and the sets done on a line of its own', () => {
    const { container } = renderRow(new Map([['c1', { planName: 'Strength & Conditioning v3', doneSets: 9 }]]));
    expect(container.querySelector('.ccl-sub-text.live').textContent).toBe('Training now');
    expect(container.querySelector('.ccl-live-line').textContent).toBe('Strength & Conditioning v3 · 9 sets done');
  });

  it('says just Training now when nothing is known yet', () => {
    const { container } = renderRow(new Map([['c1', { planName: null, doneSets: 0 }]]));
    expect(container.querySelector('.ccl-sub-text.live').textContent).toBe('Training now');
    expect(container.querySelector('.ccl-live-line')).toBeNull();
  });

  it('shows one set in the singular, and the count alone when the workout has no name', () => {
    const { container } = renderRow(new Map([['c1', { planName: null, doneSets: 1 }]]));
    expect(container.querySelector('.ccl-live-line').textContent).toBe('1 set done');
  });
});
