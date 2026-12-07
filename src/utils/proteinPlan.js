// "Fix your protein": the day's protein gap and the foods that close it.
// Plain rules on a built-in list of everyday Indian foods, no AI call, so
// it is instant and free. Used by the meal chat strip (MealPlanStrip) and
// the Profile "Chats & meals" row.

// protein in grams for the amount shown. slots: where it fits best.
export const PROTEIN_FOODS = [
  { key: 'eggs', name: '2 boiled eggs', protein: 12, veg: false, slots: ['Breakfast'], icon: 'egg' },
  { key: 'paneer', name: 'Paneer 100 g', protein: 18, veg: true, slots: ['Lunch', 'Dinner'], icon: 'cheese' },
  { key: 'curd', name: '1 cup curd', protein: 10, veg: true, slots: ['Dinner', 'Lunch', 'Snack'], icon: 'cup' },
  { key: 'chicken', name: 'Chicken breast 100 g', protein: 31, veg: false, slots: ['Lunch', 'Dinner'], icon: 'meat' },
  { key: 'chilla', name: '2 moong dal chillas', protein: 14, veg: true, slots: ['Breakfast'], icon: 'bowl' },
  { key: 'soya', name: 'Soya chunks 30 g', protein: 15, veg: true, slots: ['Lunch', 'Dinner'], icon: 'bowl' },
  { key: 'dal', name: '1 bowl dal', protein: 9, veg: true, slots: ['Lunch', 'Dinner'], icon: 'bowl' },
  { key: 'chana', name: '1 cup sprouts or chana', protein: 12, veg: true, slots: ['Snack', 'Breakfast'], icon: 'bowl' },
  { key: 'fish', name: 'Fish 100 g', protein: 22, veg: false, slots: ['Dinner', 'Lunch'], icon: 'fish' },
  { key: 'milk', name: '1 glass milk', protein: 8, veg: true, slots: ['Breakfast', 'Snack'], icon: 'cup' },
  { key: 'tofu', name: 'Tofu 100 g', protein: 12, veg: true, slots: ['Dinner', 'Lunch'], icon: 'cheese' },
  { key: 'bhurji', name: 'Egg bhurji (3 eggs)', protein: 18, veg: false, slots: ['Breakfast', 'Dinner'], icon: 'egg' },
  { key: 'peanuts', name: 'Peanuts 30 g', protein: 7, veg: true, slots: ['Snack'], icon: 'bowl' },
];

export const PLAN_SLOTS = ['Breakfast', 'Lunch', 'Dinner'];
const MAX_FOODS = 3;
// Within this many grams of the target counts as "on track".
const ON_TRACK_G = 5;

// The day's protein target: the profile's, else 1.6 g per kg, else 90 g.
export function proteinTarget(store = globalThis.localStorage) {
  const read = (k) => parseFloat(store?.getItem?.(k) || '');
  const t = read('userProteinTarget');
  if (Number.isFinite(t) && t >= 30 && t <= 400) return Math.round(t);
  const kg = read('userWeight');
  if (Number.isFinite(kg) && kg >= 30 && kg <= 300) return Math.round(kg * 1.6);
  return 90;
}

// meals: [{ label, protein }] → protein per slot (Snack counted on its own).
export function proteinBySlot(meals) {
  const out = { Breakfast: 0, Lunch: 0, Snack: 0, Dinner: 0 };
  for (const m of meals || []) {
    const k = out[m.label] !== undefined ? m.label : 'Snack';
    out[k] += Number(m.protein) || 0;
  }
  return out;
}

// One candidate list per slot, in the order swaps cycle through.
export function foodsForSlot(slot, veg) {
  return PROTEIN_FOODS.filter(f => f.slots.includes(slot) && (!veg || f.veg));
}

// → { target, eaten, gap, onTrack, weakest, foods: [{ slot, food, options }] }
// swaps: { [slot]: n } — how many times the client tapped ⇄ for that slot.
export function proteinPlan({ meals = [], target, veg = false, swaps = {} }) {
  const eaten = Math.round((meals || []).reduce((s, m) => s + (Number(m.protein) || 0), 0));
  const gap = Math.max(0, target - eaten);
  const bySlot = proteinBySlot(meals);
  // Fill the emptiest main meals first.
  const order = [...PLAN_SLOTS].sort((a, b) => bySlot[a] - bySlot[b]);
  const foods = [];
  const used = new Set();
  let covered = 0;
  if (gap > ON_TRACK_G) {
    for (const slot of order) {
      if (foods.length >= MAX_FOODS || covered >= gap) break;
      const options = foodsForSlot(slot, veg).filter(f => !used.has(f.key));
      if (options.length === 0) continue;
      const food = options[(swaps[slot] || 0) % options.length];
      used.add(food.key);
      covered += food.protein;
      foods.push({ slot, food, options: options.length });
    }
    // Still short (big gap): a second food in the emptiest slot.
    if (covered < gap && foods.length < MAX_FOODS) {
      const slot = order[0];
      const extra = foodsForSlot(slot, veg).find(f => !used.has(f.key));
      if (extra) { foods.push({ slot, food: extra, options: 1 }); covered += extra.protein; }
    }
  }
  foods.sort((a, b) => PLAN_SLOTS.indexOf(a.slot) - PLAN_SLOTS.indexOf(b.slot));
  return {
    target, eaten, gap,
    onTrack: gap <= ON_TRACK_G,
    weakest: meals.length ? order[0] : null,
    adds: covered,
    foods,
  };
}

// Strip heading: same-day fix in the day, tomorrow's plan from 7 PM.
export const planTitle = (date = new Date()) => (date.getHours() >= 19 ? 'Tomorrow: fix your protein' : 'Close your protein gap');

// The plan for a mealDay (utils/mealDay.js): ticked foods count as eaten,
// but the food list comes from the meals only so a tick doesn't make the
// food it ticked disappear.
export const tickKeyOf = (f) => `${f.slot}:${f.food.key}`;
export function planView(day, target) {
  const plan = proteinPlan({ meals: day.meals, target, veg: day.veg, swaps: day.swaps });
  const tickedG = plan.foods.reduce((s, f) => s + (day.ticks?.[tickKeyOf(f)] ? f.food.protein : 0), 0);
  return { plan, eaten: plan.eaten + tickedG, tickKey: tickKeyOf };
}
