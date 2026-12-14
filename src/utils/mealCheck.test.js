import { describe, it, expect } from 'vitest';
import {
  cleanAnalysis, mealTotals, nextPortion, portionLabel, mealLabelFor, proteinIsLow, cleanSendInput, isMealCheckLive,
  mealDayStart, suggestReplies, cleanMessage, macroFlags, stepCount, editableItems,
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

it('isMealCheckLive: only today, India time', () => {
  const now = Date.parse('2026-12-07T04:30:00Z'); // 10:00 AM IST
  expect(isMealCheckLive({ createdAt: '2026-12-06T18:31:00Z' }, now)).toBe(true); // 12:01 AM IST
  expect(isMealCheckLive({ createdAt: '2026-12-06T18:29:00Z' }, now)).toBe(false); // 11:59 PM yesterday
  expect(isMealCheckLive({}, now)).toBe(false);
});

it('mealDayStart is the last 12 AM in India', () => {
  expect(new Date(mealDayStart(Date.parse('2026-12-07T04:30:00Z'))).toISOString()).toBe('2026-12-06T18:30:00.000Z');
  expect(new Date(mealDayStart(Date.parse('2026-12-07T18:29:59Z'))).toISOString()).toBe('2026-12-06T18:30:00.000Z');
  expect(new Date(mealDayStart(Date.parse('2026-12-07T18:30:00Z'))).toISOString()).toBe('2026-12-07T18:30:00.000Z');
});

describe('suggestReplies', () => {
  it('low protein + high carbs', () => {
    const r = suggestReplies({ mealLabel: 'Lunch', totals: { kcal: 793, protein: 32, carbs: 119, fat: 20 } });
    expect(r).toEqual(['Add 2 eggs or curd to your lunch', 'Add paneer or dal next time', 'Cut rice to 1 cup']);
  });
  it('high fat', () => {
    expect(suggestReplies({ mealLabel: 'Dinner', totals: { kcal: 600, protein: 40, carbs: 40, fat: 30 } })).toEqual(['Less oil next time']);
  });
  it('balanced', () => {
    expect(suggestReplies({ mealLabel: 'Dinner', totals: { kcal: 500, protein: 35, carbs: 55, fat: 15 } })).toEqual(['Good plate, well balanced']);
  });
  it('no meal yet', () => {
    expect(suggestReplies(null)).toHaveLength(3);
  });
});

it('cleanMessage trims and caps', () => {
  expect(cleanMessage('  hi  ')).toBe('hi');
  expect(cleanMessage('x'.repeat(1200))).toHaveLength(1000);
});

describe('macroFlags', () => {
  it('flags low protein and high carbs on a rice-heavy lunch', () => {
    expect(macroFlags({ kcal: 793, protein: 32, carbs: 119, fat: 20 })).toEqual({ proteinLow: true, carbsHigh: true, fatHigh: false });
  });
  it('flags high fat and passes a balanced plate', () => {
    expect(macroFlags({ kcal: 600, protein: 40, carbs: 40, fat: 30 })).toEqual({ proteinLow: false, carbsHigh: false, fatHigh: true });
    expect(macroFlags({ kcal: 600, protein: 40, carbs: 70, fat: 17 })).toEqual({ proteinLow: false, carbsHigh: false, fatHigh: false });
  });
  it('returns null with no calories', () => {
    expect(macroFlags({ kcal: 0 })).toBeNull();
    expect(macroFlags(null)).toBeNull();
  });
});

describe('cleanSendInput estimate flag', () => {
  it('keeps est only when true and allows longer amounts', () => {
    const r = cleanSendInput({ items: [
      { name: 'Roti', amount: '2 rotis' },
      { name: 'Mystery bake', amount: '1 large piece with cream topping', est: true },
      { name: 'Odd', est: 'yes' },
    ], totals: { kcal: 500 } });
    expect(r.items[0]).toEqual({ name: 'Roti', amount: '2 rotis' });
    expect(r.items[1]).toEqual({ name: 'Mystery bake', amount: '1 large piece with cream topping', est: true });
    expect(r.items[2].est).toBeUndefined();
  });
});

describe('stepCount (− / + on a table food)', () => {
  it('whole units, ½ below 1', () => {
    expect(stepCount(2, 1)).toBe(3);
    expect(stepCount(5, 1)).toBe(6);
    expect(stepCount(12, 1)).toBe(12);
    expect(stepCount(1.5, 1)).toBe(2);
    expect(stepCount(0.5, 1)).toBe(1);
    expect(stepCount(2, -1)).toBe(1);
    expect(stepCount(1.5, -1)).toBe(1);
    expect(stepCount(1, -1)).toBe(0.5);
    expect(stepCount(0.5, -1)).toBe(0.5);
  });
});

describe('cleanSendInput keeps each food\'s numbers for later fixes', () => {
  it('key + count only for table foods, numbers only when all four are there', () => {
    const r = cleanSendInput({
      items: [
        { name: 'Omelette', key: 'omelette', count: 2, amount: '2 eggs', kcal: 100, protein: 12, carbs: 2, fat: 16 },
        { name: 'Mystery', key: 'nope', count: 3, amount: '1 piece', kcal: 250, protein: 5, carbs: 30, fat: 12, est: true },
        { name: 'Old', amount: '1 cup', kcal: 99 },
      ],
      totals: { kcal: 500, protein: 17, carbs: 32, fat: 28 },
    });
    expect(r.items[0]).toEqual({ name: 'Omelette', amount: '2 eggs', key: 'omelette', count: 2, kcal: 100, protein: 12, carbs: 2, fat: 16 });
    expect(r.items[1]).toEqual({ name: 'Mystery', amount: '1 piece', kcal: 250, protein: 5, carbs: 30, fat: 12, est: true });
    expect(r.items[2]).toEqual({ name: 'Old', amount: '1 cup' });
  });
});

describe('editableItems (a sent meal back into the fix form)', () => {
  it('table foods come back with their count', () => {
    const [it] = editableItems({ items: [{ name: 'Omelette', key: 'omelette', count: 2, amount: '2 eggs' }], totals: { kcal: 200, protein: 12, carbs: 2, fat: 16 } });
    expect(it).toMatchObject({ key: 'omelette', count: 2, protein: 12, name: 'Omelette' });
  });

  it('older meals (name + amount only): a table name gets its count from the amount', () => {
    const [it] = editableItems({ items: [{ name: 'Omelette', amount: '2 eggs' }], totals: { kcal: 200, protein: 12, carbs: 2, fat: 16 }, oil: 'normal' });
    expect(it).toMatchObject({ key: 'omelette', count: 2, protein: 12 });
  });

  it('unknown foods share what is left of the meal\'s numbers', () => {
    const items = editableItems({
      items: [{ name: 'Mystery bake', amount: '2 pieces' }, { name: 'Odd curry', amount: '1 katori' }],
      totals: { kcal: 300, protein: 10, carbs: 40, fat: 10 }, oil: 'normal',
    });
    expect(items.every(i => i.est)).toBe(true);
    expect(items[0]).toMatchObject({ protein: 5, carbs: 20, fat: 5, amount: '2 pieces' });
    expect(mealTotals(items)).toMatchObject({ protein: 10, carbs: 40, fat: 10 });
  });

  it('takes the oil back out so re-saving doesn\'t add it twice', () => {
    const meal = { items: [{ name: 'Mystery', amount: '1' }], totals: { kcal: 0, protein: 0, carbs: 0, fat: 20 }, oil: 'lots' };
    const items = editableItems(meal);
    expect(items[0].fat).toBe(10);
    expect(mealTotals(items, {}, 'lots').fat).toBe(20);
  });
});
