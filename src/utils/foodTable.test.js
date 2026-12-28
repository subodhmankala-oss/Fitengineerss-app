import { describe, it, expect } from 'vitest';
import { FOODS, applyFoodTable, portionText, amountText, foodByKey, kcalOf, searchFoods, tableItem, normalizeCount } from './foodTable';

describe('foodTable', () => {
  it('every food has unique key and sane numbers', () => {
    expect(new Set(FOODS.map(f => f.key)).size).toBe(FOODS.length);
    for (const f of FOODS) {
      expect(kcalOf(f.p, f.c, f.f)).toBeGreaterThan(0);
      expect(kcalOf(f.p, f.c, f.f)).toBeLessThan(900);
    }
  });

  it('same food, same numbers every time', () => {
    const a = applyFoodTable([{ name: 'Chapati', key: 'roti', count: 2, kcal: 300 }]);
    const b = applyFoodTable([{ name: 'Roti', key: 'ROTI', count: 2, kcal: 180 }]);
    expect(a[0].kcal).toBe(b[0].kcal);
    expect(a[0]).toMatchObject({ kcal: 220, protein: 6, carbs: 40, fat: 4, amount: '2 rotis' });
  });

  it('rounds counts to halves', () => {
    const dal = applyFoodTable([{ name: 'Dal', key: 'dal', count: 1.4 }])[0];
    expect(dal).toMatchObject({ count: 1.5, amount: '1½ katoris' });
    expect(dal.check).toBeUndefined();
  });

  it('a count that cannot be right falls back to 1 and asks the client', () => {
    // Used to become 12 eggs without a word.
    expect(applyFoodTable([{ name: 'Egg', key: 'egg', count: 40 }])[0]).toMatchObject({ count: 1, check: true });
    expect(applyFoodTable([{ name: 'Rice', key: 'rice', count: 9 }])[0]).toMatchObject({ count: 1, check: true });
  });

  it('grams or ml from the AI are turned back into units', () => {
    // 150 g of rice used to become 12 katoris (~2,300 kcal).
    expect(applyFoodTable([{ name: 'Rice', key: 'rice', count: 150 }])[0]).toMatchObject({ count: 1, amount: '1 katori', check: true });
    // 150 g of paneer used to become 1.2 kg.
    expect(applyFoodTable([{ name: 'Paneer', key: 'paneer', count: 150 }])[0]).toMatchObject({ count: 1.5, amount: '150 g', check: true });
    expect(applyFoodTable([{ name: 'Milk', key: 'milk', count: 250 }])[0]).toMatchObject({ count: 1, check: true });
    // A gram-like number on a food counted in pieces is just a wrong count.
    expect(normalizeCount(foodByKey('roti'), 150)).toEqual({ count: 1, check: true });
  });

  it('normal counts pass through untouched', () => {
    expect(normalizeCount(foodByKey('roti'), 4)).toEqual({ count: 4, check: false });
    expect(normalizeCount(foodByKey('dal'), 2)).toEqual({ count: 2, check: false });
    expect(normalizeCount(foodByKey('idli'), 0)).toBeNull();
    expect(normalizeCount(null, 2)).toBeNull();
  });

  it('portion button shows the real amount for table foods', () => {
    const roti = applyFoodTable([{ name: 'Roti', key: 'roti', count: 2 }])[0];
    expect(portionText(roti, 2)).toBe('4 rotis');
    expect(portionText(roti, 0.5)).toBe('1 roti');
    expect(portionText({ name: 'Cake', amount: '1 slice' }, 2)).toBe('2×');
  });

  it('grams for 100 g foods', () => {
    expect(amountText(foodByKey('paneer'), 1.5)).toBe('150 g');
  });
});

describe('food picker', () => {
  it('finds foods by any typed words', () => {
    expect(searchFoods('poh').map(f => f.key)).toEqual(['poha']);
    expect(searchFoods('masala dosa').map(f => f.key)).toEqual(['masala_dosa']);
    expect(searchFoods('zzz')).toEqual([]);
    expect(searchFoods('').length).toBeGreaterThan(3);
  });
  it('a picked food gets table numbers', () => {
    expect(tableItem(foodByKey('egg'), 2)).toMatchObject({ name: 'Boiled egg', key: 'egg', count: 2, amount: '2 eggs', protein: 12 });
  });
  it('a count the client set is kept as is (no gram guessing, no check)', () => {
    const rice = tableItem(foodByKey('rice'), 8);
    expect(rice).toMatchObject({ count: 8, amount: '8 katoris' });
    expect(rice.check).toBeUndefined();
  });
});
