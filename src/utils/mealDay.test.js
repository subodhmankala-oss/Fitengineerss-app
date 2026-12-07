import { describe, it, expect } from 'vitest';
import { readMealDay, addMealToDay, updateMealDay } from './mealDay';

const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };

describe('mealDay', () => {
  it('adds numbers only, and a new day starts empty', () => {
    const s = memStore();
    addMealToDay({ label: 'Lunch', totals: { kcal: 620.4, protein: 32, carbs: 78, fat: 18 } }, s, new Date(2026, 11, 7, 13));
    const day = JSON.parse(s.m.mealDay);
    expect(day.meals).toEqual([{ label: 'Lunch', kcal: 620, protein: 32, at: expect.any(String) }]);
    expect(readMealDay(s, day.date).meals).toHaveLength(1);
    expect(readMealDay(s, '2099-01-01').meals).toEqual([]);
  });

  it('keeps ticks / veg / swaps for the day', () => {
    const s = memStore();
    const today = readMealDay(s).date;
    updateMealDay(() => ({ veg: true, ticks: { eggs: true } }), s);
    expect(readMealDay(s, today)).toMatchObject({ veg: true, ticks: { eggs: true } });
  });

  it('survives junk in storage', () => {
    const s = memStore();
    s.setItem('mealDay', '{nope');
    expect(readMealDay(s).meals).toEqual([]);
  });
});
