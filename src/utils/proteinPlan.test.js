import { describe, it, expect } from 'vitest';
import { proteinPlan, proteinTarget, proteinBySlot, foodsForSlot, planTitle, planView } from './proteinPlan';

const store = (o) => ({ getItem: (k) => (k in o ? String(o[k]) : null) });

describe('proteinTarget', () => {
  it('profile target, else 1.6 g/kg, else 90', () => {
    expect(proteinTarget(store({ userProteinTarget: 120 }))).toBe(120);
    expect(proteinTarget(store({ userWeight: 60 }))).toBe(96);
    expect(proteinTarget(store({}))).toBe(90);
    expect(proteinTarget(store({ userProteinTarget: 'NaN', userWeight: 70 }))).toBe(112);
  });
});

describe('proteinPlan', () => {
  const meals = [{ label: 'Breakfast', protein: 20 }, { label: 'Lunch', protein: 32 }, { label: 'Snack', protein: 6 }];

  it('fills the gap starting with the emptiest meal', () => {
    const p = proteinPlan({ meals, target: 95 });
    expect(p).toMatchObject({ eaten: 58, gap: 37, onTrack: false, weakest: 'Dinner' });
    expect(p.foods.map(f => f.slot)).toEqual(['Breakfast', 'Lunch', 'Dinner']);
    expect(p.adds).toBeGreaterThanOrEqual(37);
  });

  it('veg only never suggests eggs, chicken or fish', () => {
    const p = proteinPlan({ meals, target: 140, veg: true });
    expect(p.foods.every(f => f.food.veg)).toBe(true);
  });

  it('swap cycles to the next food for that slot', () => {
    const a = proteinPlan({ meals, target: 95 }).foods.find(f => f.slot === 'Dinner').food.key;
    const b = proteinPlan({ meals, target: 95, swaps: { Dinner: 1 } }).foods.find(f => f.slot === 'Dinner').food.key;
    expect(a).not.toBe(b);
  });

  it('on track: no foods', () => {
    const p = proteinPlan({ meals: [{ label: 'Lunch', protein: 92 }], target: 95 });
    expect(p.onTrack).toBe(true);
    expect(p.foods).toEqual([]);
  });

  it('no meals yet: whole target is the gap', () => {
    expect(proteinPlan({ meals: [], target: 90 }).gap).toBe(90);
  });
});

it('proteinBySlot puts unknown labels in Snack', () => {
  expect(proteinBySlot([{ label: 'Meal', protein: 10 }, { label: 'Lunch', protein: 5 }])).toEqual({ Breakfast: 0, Lunch: 5, Snack: 10, Dinner: 0 });
});

it('every slot has veg options', () => {
  for (const s of ['Breakfast', 'Lunch', 'Dinner']) expect(foodsForSlot(s, true).length).toBeGreaterThan(1);
});

it('title switches to tomorrow at 7 PM', () => {
  expect(planTitle(new Date(2026, 11, 7, 18, 59))).toBe('Close your protein gap');
  expect(planTitle(new Date(2026, 11, 7, 19, 0))).toBe('Tomorrow: fix your protein');
});

it('planView: ticks add protein but keep the food on the list', () => {
  const day = { meals: [{ label: 'Lunch', protein: 30 }], ticks: {}, swaps: {}, veg: true };
  const before = planView(day, 90);
  const first = before.plan.foods[0];
  const after = planView({ ...day, ticks: { [before.tickKey(first)]: true } }, 90);
  expect(after.eaten).toBe(30 + first.food.protein);
  expect(after.plan.foods.map(f => f.food.key)).toEqual(before.plan.foods.map(f => f.food.key));
});
