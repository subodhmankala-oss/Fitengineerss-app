// Fixed numbers for common Indian home foods (2026-12-08). Users said scans
// looked random: the AI guessed calories for every item, so the same roti
// came out different each time. Now the AI only names the food (one of these
// keys) and how many units it sees; the numbers come from here, so the same
// food always gives the same numbers. Foods not in the list keep the AI's
// own estimate (marked est on the item).
//
// Per ONE unit, home cooking with a normal amount of oil. kcal is always
// worked out from the macros (4 / 4 / 9), so calories and macros agree.
// Values follow typical Indian food composition tables (IFCT-style
// household portions: 1 katori ≈ 150 g cooked).
const F = (key, name, one, many, p, c, f) => ({ key, name, unit: [one, many], p, c, f });

export const FOODS = [
  // Breads
  F('roti', 'Roti / chapati', 'roti', 'rotis', 3, 20, 2),
  F('paratha', 'Plain paratha', 'paratha', 'parathas', 4, 26, 9),
  F('stuffed_paratha', 'Aloo / stuffed paratha', 'paratha', 'parathas', 6, 40, 12),
  F('naan', 'Naan', 'naan', 'naans', 8, 45, 6),
  F('puri', 'Puri', 'puri', 'puris', 2, 12, 6),
  F('bread', 'Bread slice', 'slice', 'slices', 3, 13, 1),
  // Rice and one-pot
  F('rice', 'Steamed rice', 'katori', 'katoris', 4, 43, 0.5),
  F('jeera_rice', 'Jeera rice / pulao', 'katori', 'katoris', 4, 40, 6),
  F('biryani_chicken', 'Chicken biryani', 'plate', 'plates', 25, 60, 18),
  F('biryani_veg', 'Veg biryani', 'plate', 'plates', 8, 65, 14),
  F('khichdi', 'Khichdi', 'katori', 'katoris', 6, 30, 5),
  F('curd_rice', 'Curd rice', 'katori', 'katoris', 5, 30, 5),
  // Dals and gravies
  F('dal', 'Dal', 'katori', 'katoris', 9, 20, 5),
  F('dal_makhani', 'Dal makhani', 'katori', 'katoris', 9, 20, 14),
  F('sambar', 'Sambar', 'katori', 'katoris', 5, 14, 3),
  F('rajma', 'Rajma', 'katori', 'katoris', 9, 24, 6),
  F('chole', 'Chole / chana', 'katori', 'katoris', 10, 30, 8),
  F('paneer_curry', 'Paneer curry', 'katori', 'katoris', 14, 10, 22),
  F('soya_curry', 'Soya chunks curry', 'katori', 'katoris', 15, 12, 6),
  F('chicken_curry', 'Chicken curry', 'katori', 'katoris', 22, 6, 14),
  F('fish_curry', 'Fish curry', 'katori', 'katoris', 20, 5, 10),
  F('egg_curry', 'Egg curry (2 eggs)', 'katori', 'katoris', 13, 8, 16),
  // Sabzi
  F('veg_sabzi', 'Mixed veg sabzi', 'katori', 'katoris', 3, 12, 7),
  F('aloo_sabzi', 'Aloo sabzi', 'katori', 'katoris', 3, 25, 8),
  F('leafy_sabzi', 'Palak / leafy sabzi', 'katori', 'katoris', 4, 8, 6),
  F('salad', 'Salad (cucumber, carrot…)', 'bowl', 'bowls', 1, 8, 0),
  F('sprouts', 'Sprouts', 'katori', 'katoris', 7, 15, 1),
  // Protein
  F('egg', 'Boiled egg', 'egg', 'eggs', 6, 0.5, 5),
  F('omelette', 'Omelette', 'egg', 'eggs', 6, 1, 8),
  F('paneer', 'Paneer (plain / bhurji)', '100 g', '100 g ×', 18, 4, 21),
  F('chicken_grilled', 'Grilled / tandoori chicken', '100 g', '100 g ×', 28, 2, 6),
  F('whey', 'Whey protein', 'scoop', 'scoops', 24, 3, 1.5),
  // South Indian / breakfast
  F('idli', 'Idli', 'idli', 'idlis', 2, 8, 0),
  F('dosa', 'Plain dosa', 'dosa', 'dosas', 4, 28, 6),
  F('masala_dosa', 'Masala dosa', 'dosa', 'dosas', 6, 45, 12),
  F('upma', 'Upma', 'katori', 'katoris', 5, 30, 7),
  F('poha', 'Poha', 'katori', 'katoris', 4, 35, 6),
  F('oats', 'Oats with milk', 'bowl', 'bowls', 10, 35, 7),
  // Dairy and drinks
  F('curd', 'Curd / dahi', 'katori', 'katoris', 5, 7, 5),
  F('raita', 'Raita', 'katori', 'katoris', 4, 6, 3),
  F('milk', 'Milk', 'glass', 'glasses', 8, 12, 8),
  F('buttermilk', 'Buttermilk', 'glass', 'glasses', 3, 5, 2),
  F('tea', 'Tea with milk + sugar', 'cup', 'cups', 2, 11, 2),
  F('coffee', 'Coffee with milk + sugar', 'cup', 'cups', 3, 11, 3),
  // Fruit, nuts, snacks
  F('banana', 'Banana', 'banana', 'bananas', 1, 27, 0),
  F('apple', 'Apple', 'apple', 'apples', 0, 25, 0),
  F('dates', 'Dates', 'date', 'dates', 0, 6, 0),
  F('peanuts', 'Peanuts', 'handful', 'handfuls', 8, 5, 14),
  F('almonds', 'Almonds (10)', 'handful', 'handfuls', 3, 3, 6),
  F('samosa', 'Samosa', 'samosa', 'samosas', 4, 24, 14),
];

const BY_KEY = new Map(FOODS.map(f => [f.key, f]));
export const foodByKey = (key) => BY_KEY.get(String(key || '').trim().toLowerCase()) || null;

export const kcalOf = (p, c, f) => Math.round(p * 4 + c * 4 + f * 9);

const round1 = (n) => Math.round(n * 10) / 10;
const fmtCount = (n) => {
  const r = Math.round(n * 2) / 2; // halves are enough for portions
  if (r === 0.5) return '½';
  return Number.isInteger(r) ? String(r) : `${Math.floor(r)}½`;
};

// "2 rotis", "1½ katoris", "1 egg". count is in units of the food.
export function amountText(food, count) {
  const c = Math.round(count * 2) / 2 || 0.5;
  if (food.unit[0] === '100 g') return `${Math.round(c * 100)} g`;
  return `${fmtCount(c)} ${c <= 1 ? food.unit[0] : food.unit[1]}`;
}

// The list the AI picks from — "key: unit" per line.
export const promptFoodList = () => FOODS.map(f => `${f.key} (${f.name}, per ${f.unit[0]})`).join('; ');

// Units served in a bowl or glass, where the AI sometimes answers in grams
// or ml ("150") instead of units ("1"). Pieces (roti, idli, egg…) are
// counted one by one, so a big number there is just a wrong count.
const GRAMS_PER_UNIT = { katori: 150, bowl: 250, plate: 350, glass: 250, cup: 150, '100 g': 100 };
const MAX_PIECES = 12; // rotis, idlis, eggs…
const MAX_SERVINGS = 6; // katoris, bowls, plates, glasses, 100 g, scoops, handfuls
const isServing = (food) => food.unit[0] in GRAMS_PER_UNIT || food.unit[0] === 'scoop' || food.unit[0] === 'handful';

// The AI's count → { count, check }. Before 2026-12-28 any count over 12 was
// quietly cut to 12, so "150" (grams of rice) became 12 katoris ≈ 2,300 kcal
// and "150" (grams of paneer) became 1.2 kg. Now a gram-like number is turned
// back into units, and any other count that can't be right falls back to one
// unit; both come back with check: true so the client is asked to confirm it.
// null when there is no usable count.
export function normalizeCount(food, raw) {
  const n = Number(raw);
  if (!food || !Number.isFinite(n) || n <= 0) return null;
  let count = n;
  let check = false;
  const grams = GRAMS_PER_UNIT[food.unit[0]];
  if (grams && n >= 30) { count = n / grams; check = true; }
  const max = isServing(food) ? MAX_SERVINGS : MAX_PIECES;
  if (count > max) { count = 1; check = true; }
  count = Math.min(Math.max(Math.round(count * 2) / 2, 0.5), MAX_PIECES);
  return { count, check };
}

// AI items { name, key?, count?, amount, kcal, protein, carbs, fat } →
// table numbers where the key is known. Known items get
// { key, count, unitOne, unitMany } so the portion button can say "4 rotis";
// the rest keep the AI's numbers and est: true.
export function applyFoodTable(items) {
  return items.map(it => {
    const food = foodByKey(it.key);
    const norm = normalizeCount(food, it.count);
    if (!norm) {
      const { key: _k, count: _c, check: _x, ...rest } = it;
      return { ...rest, est: true };
    }
    return { ...priced(food, norm.count, it.name), ...(norm.check ? { check: true } : {}) };
  });
}

// One table food at n units → a scan item with the table's numbers.
function priced(food, n, name) {
  const p = round1(food.p * n), c = round1(food.c * n), f = round1(food.f * n);
  return {
    name: name || food.name,
    key: food.key,
    count: n,
    amount: amountText(food, n),
    kcal: kcalOf(p, c, f),
    protein: Math.round(p),
    carbs: Math.round(c),
    fat: Math.round(f),
  };
}

// The portion button's words: for a table food the real amount ("4 rotis"),
// otherwise the multiplier ("2×").
export function portionText(item, m) {
  const food = foodByKey(item?.key);
  if (food && item.count) return amountText(food, item.count * m);
  return m === 0.5 ? '½×' : m === 1.5 ? '1½×' : `${m}×`;
}

// Shown before the client types anything in the food picker.
const COMMON = ['roti', 'rice', 'dal', 'veg_sabzi', 'curd', 'egg', 'paneer_curry', 'chicken_curry'];

// Food picker search: name or key contains every typed word.
export function searchFoods(query, limit = 6) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return COMMON.map(foodByKey).filter(Boolean).slice(0, limit);
  return FOODS.filter(f => {
    const hay = `${f.name} ${f.key.replace(/_/g, ' ')}`.toLowerCase();
    return words.every(w => hay.includes(w));
  }).slice(0, limit);
}

// A food the client picked by hand → a scan item with table numbers.
// The client chose this count themselves (+ / −, a fix, an edit), so it is
// trusted as is: no gram guessing, just halves between ½ and 12.
export function tableItem(food, count = 1) {
  const n = Math.min(Math.max(Math.round((Number(count) || 1) * 2) / 2, 0.5), MAX_PIECES);
  return priced(food, n, food.name);
}
