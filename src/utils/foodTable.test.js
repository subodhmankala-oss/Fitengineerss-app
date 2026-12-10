import { describe, it, expect } from 'vitest';
import { FOODS, applyFoodTable, portionText, amountText, foodByKey, kcalOf, searchFoods, tableItem } from './foodTable';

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

  it('rounds counts to halves and caps them', () => {
    expect(applyFoodTable([{ name: 'Dal', key: 'dal', count: 1.4 }])[0]).toMatchObject({ count: 1.5, amount: '1½ katoris' });
    expect(applyFoodTable([{ name: 'Egg', key: 'egg', count: 40 }])[0].count).toBe(12);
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
});
