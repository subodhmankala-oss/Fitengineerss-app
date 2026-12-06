import { describe, it, expect } from 'vitest';
import {
  cleanAnalysis, mealTotals, nextPortion, portionLabel, mealLabelFor, proteinIsLow, cleanSendInput, isMealCheckLive,
} from './mealCheck';

const items = [
  { name: 'Rice', amount: '1 cup', kcal: 200, protein: 4, carbs: 45, fat: 0 },
  { name: 'Chicken curry', amount: '150 g', kcal: 300, protein: 28, carbs: 6, fat: 18 },
];

describe('cleanAnalysis', () => {
  it('keeps food with numbers and drops junk', () => {
    const r = cleanAnalysis({ items: [...items, { name: '', kcal: 50 }, { name: 'Air', kcal: 0 }, { name: 'Huge', kcal: 99999, protein: -3 }], tip: '  Eat   more  greens ' });
    expect(r.items.map(i => i.name)).toEqual(['Rice', 'Chicken curry', 'Huge']);
    expect(r.items[2]).toMatchObject({ kcal: 3000, protein: 0 });
    expect(r.tip).toBe('Eat more greens');
  });
  it('null when nothing usable', () => {
    expect(cleanAnalysis({ items: [] })).toBeNull();
    expect(cleanAnalysis(null)).toBeNull();
  });
});

describe('mealTotals', () => {
  it('adds items, applies portions and oil', () => {
    expect(mealTotals(items)).toEqual({ kcal: 500, protein: 32, carbs: 51, fat: 18 });
    expect(mealTotals(items, { 0: 2 })).toEqual({ kcal: 700, protein: 36, carbs: 96, fat: 18 });
    expect(mealTotals(items, {}, 'lots')).toEqual({ kcal: 590, protein: 32, carbs: 51, fat: 28 });
    expect(mealTotals(items, {}, 'little')).toEqual({ kcal: 455, protein: 32, carbs: 51, fat: 13 });
  });
  it('never goes below zero fat', () => {
    expect(mealTotals([items[0]], {}, 'little').fat).toBe(0);
  });
});

it('portion chips cycle ½ → 1 → 1½ → 2', () => {
  expect([0.5, 1, 1.5, 2].map(nextPortion)).toEqual([1, 1.5, 2, 0.5]);
  expect(portionLabel(0.5)).toBe('½×');
  expect(portionLabel(1.5)).toBe('1½×');
});

it('meal label by hour', () => {
  const at = h => mealLabelFor(new Date(2026, 11, 6, h));
  expect([at(8), at(13), at(17), at(21), at(2)]).toEqual(['Breakfast', 'Lunch', 'Snack', 'Dinner', 'Dinner']);
});

it('protein is low under 20% of calories', () => {
  expect(proteinIsLow({ kcal: 620, protein: 25 })).toBe(true);
  expect(proteinIsLow({ kcal: 500, protein: 32 })).toBe(false);
});

it('cleanSendInput strips per-item numbers and anything else', () => {
  const r = cleanSendInput({ mealLabel: 'Lunch', oil: 'weird', items: [{ name: 'Rice', amount: '1 cup', kcal: 5 }], totals: { kcal: 500, protein: 32, carbs: 51, fat: 18 }, image: 'data:…' });
  expect(r).toEqual({ mealLabel: 'Lunch', items: [{ name: 'Rice', amount: '1 cup' }], totals: { kcal: 500, protein: 32, carbs: 51, fat: 18 }, oil: 'normal', tip: '' });
  expect(cleanSendInput({ items: [], totals: { kcal: 10 } })).toBeNull();
});

it('isMealCheckLive mirrors the cleanup job', () => {
  const now = Date.parse('2026-12-06T12:00:00Z');
  expect(isMealCheckLive({ createdAt: '2026-12-06T11:00:00Z' }, now)).toBe(true);
  expect(isMealCheckLive({ createdAt: '2026-12-05T11:00:00Z' }, now)).toBe(false);
  expect(isMealCheckLive({ createdAt: '2026-12-06T11:00:00Z', openedAt: '2026-12-06T10:30:00Z' }, now)).toBe(false);
  expect(isMealCheckLive({ createdAt: '2026-12-06T11:00:00Z', openedAt: '2026-12-06T11:30:00Z' }, now)).toBe(true);
  // Reviewed: lives 24 h from the review, whatever the opened time.
  expect(isMealCheckLive({ createdAt: '2026-12-05T13:00:00Z', openedAt: '2026-12-05T14:00:00Z', review: 'Good', reviewedAt: '2026-12-05T14:05:00Z' }, now)).toBe(true);
  expect(isMealCheckLive({ createdAt: '2026-12-05T09:00:00Z', review: 'Good', reviewedAt: '2026-12-05T11:00:00Z' }, now)).toBe(false);
});
