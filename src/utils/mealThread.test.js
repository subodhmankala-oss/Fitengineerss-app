import { describe, it, expect } from 'vitest';
import { buildMealThread, latestMeal } from './mealThread';

const NOW = Date.parse('2026-12-07T04:30:00Z'); // 10 AM IST
const meal = { id: 'm1', createdAt: '2026-12-07T03:00:00Z', totals: { kcal: 500 } };
const msgs = [
  { id: 'a', sender: 'client', body: 'hi', createdAt: '2026-12-07T03:05:00Z', readAt: '2026-12-07T03:06:00Z' },
  { id: 'b', sender: 'coach', body: 'Good plate', createdAt: '2026-12-07T03:10:00Z', readAt: null },
];

describe('buildMealThread', () => {
  it('client side: own meal + message on the right, coach left, in time order', () => {
    const t = buildMealThread({ meals: [meal], messages: msgs, side: 'client', now: NOW });
    expect(t.map(i => [i.type, i.mine])).toEqual([['meal', true], ['msg', true], ['msg', false]]);
    expect(t[1].read).toBe(true);
  });

  it('coach side flips who is "mine"', () => {
    const t = buildMealThread({ meals: [meal], messages: msgs, side: 'coach', now: NOW });
    expect(t.map(i => i.mine)).toEqual([false, false, true]);
  });

  it('kept team chat sits above a Today divider', () => {
    const t = buildMealThread({
      meals: [meal], side: 'client', now: NOW,
      teamBubbles: [{ key: 'x:t', from: 'team', text: 'Welcome', at: '2026-12-01T10:00:00Z' }],
    });
    expect(t.map(i => i.type)).toEqual(['msg', 'divider', 'meal']);
    expect(t[0].kept).toBe(true);
  });

  it('no divider when everything is today', () => {
    expect(buildMealThread({ meals: [meal], messages: msgs, now: NOW }).some(i => i.type === 'divider')).toBe(false);
  });
});

it('latestMeal', () => {
  expect(latestMeal([meal, { id: 'm2', createdAt: '2026-12-07T04:00:00Z' }]).id).toBe('m2');
  expect(latestMeal([])).toBeNull();
});

describe('chat cache', () => {
  it('is per signed-in account', async () => {
    const { getCachedChat, setCachedChat } = await import('./mealThread');
    localStorage.setItem('userId', 'coach-a');
    setCachedChat('inbox', [1]);
    expect(getCachedChat('inbox')).toEqual([1]);
    localStorage.setItem('userId', 'coach-b');
    expect(getCachedChat('inbox')).toBeNull();
    localStorage.removeItem('userId');
  });
});
