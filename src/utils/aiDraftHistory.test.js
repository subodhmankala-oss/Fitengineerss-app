import { describe, it, expect } from 'vitest';
import { buildDraftHistory, sanitizeHistory, historyPromptLines, doneThisWeekDays, remainingDays, weekStart } from './aiDraftHistory.js';

const set = (reps, weight = 20) => ({ reps, weight });
const session = (date, planName, names) => ({ date, planName, exercises: names.map(n => ({ name: n, sets: [set(10), set(10), set(0, 0)] })) });
// 2026-12-03 is a Thursday; its week starts Monday 2026-11-30.
const LOGS = [
  session('2026-12-02', 'Push A', ['Bench Press (Barbell)', 'Lateral Raise']),
  session('2026-12-01', 'Legs', ['Leg Press']),
  session('2026-11-25', 'Pull A', ['Barbell Row']),
  session('2026-11-10', 'Old', ['Squat'])
];

describe('aiDraftHistory', () => {
  it('weekStart is Monday', () => {
    expect(weekStart('2026-12-03')).toBe('2026-11-30');
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
    expect(weekStart('2026-11-30')).toBe('2026-11-30');
  });

  it('keeps the last 14 days, counts only done sets, and lists coach plans never logged', () => {
    const h = buildDraftHistory({ logs: LOGS, plans: [{ planName: 'Push A' }, { planName: 'Upper B' }], today: '2026-12-03' });
    expect(h.recent.map(s => s.date)).toEqual(['2026-12-02', '2026-12-01', '2026-11-25']);
    expect(h.recent[0].exercises[0]).toEqual({ name: 'Bench Press (Barbell)', sets: 2 });
    expect(h.doneThisWeek).toBe(2);
    expect(h.todoPlans).toEqual(['Upper B']);
  });

  it('sanitizes the request and keeps "only the days left"', () => {
    const h = buildDraftHistory({ logs: LOGS, plans: [], today: '2026-12-03' });
    const clean = sanitizeHistory({ ...h, remainingOnly: { planned: 4 }, recent: [...h.recent, { date: 'bad', name: 'x', exercises: [{ name: 'y', sets: 3 }] }] });
    expect(clean.recent).toHaveLength(3);
    expect(clean.remainingOnly).toEqual({ planned: 4 });
    expect(sanitizeHistory({ today: 'nope' })).toBeNull();
    expect(sanitizeHistory({ today: '2026-12-03', recent: [] })).toBeNull();
  });

  it('writes prompt lines with sessions, muscle sets and the days-left rule', () => {
    const h = sanitizeHistory({ ...buildDraftHistory({ logs: LOGS, plans: [{ planName: 'Upper B' }], today: '2026-12-03' }), remainingOnly: { planned: 4 } });
    const text = historyPromptLines(h).join('\n');
    expect(text).toMatch(/Wed 2 Dec – Push A: Bench Press \(Barbell\) ×2, Lateral Raise ×2/);
    expect(text).toMatch(/Working sets per muscle in the last 7 days: .*Chest/);
    expect(text).toMatch(/Workouts done this week \(since Monday\): 2/);
    expect(text).toMatch(/not done yet: Upper B/);
    expect(text).toMatch(/has done 2, so build the remaining 2/);
    expect(historyPromptLines(null)).toEqual([]);
  });

  it('remaining days never drop below 1; done days feed the week\'s set caps', () => {
    expect(remainingDays(4, 2)).toBe(2);
    expect(remainingDays(3, 5)).toBe(1);
    const h = sanitizeHistory({ ...buildDraftHistory({ logs: LOGS, plans: [], today: '2026-12-03' }) });
    expect(doneThisWeekDays(h).map(d => d.dayLabel)).toEqual(['Push A', 'Legs']);
  });
});
