// Meal check: a client photographs a plate, the AI estimates calories,
// protein, carbs and fat plus one tip. Shared by the client sheet, the coach
// sheet and api/_mealCheck.js so both ends do the same sums.
//
// A photo is stored only when the meal is sent to the coach / team (meal_photos,
// sql/meal_photos.sql) and goes with the meal at 12 AM. Meals sent into the meal chat (and the chat's
// messages) live for one day: everything is deleted at 12 AM India time
// (sql/meal_chat.sql). The day's running protein total is kept on the phone
// only (utils/mealDay.js).
import { FOODS, foodByKey, tableItem } from './foodTable.js';

export const PORTIONS = [0.5, 1, 1.5, 2];

// Extra fat for the "Oil / ghee" chips, on top of what the AI saw.
// 1 g fat = 9 kcal.
export const OIL_LEVELS = [
  { key: 'little', label: 'Little', fat: -5 },
  { key: 'normal', label: 'Normal', fat: 0 },
  { key: 'lots', label: 'Lots', fat: 10 },
];

// The meal chat's day runs midnight to midnight India time (UTC+5:30, no
// daylight saving). Keep in step with the pg_cron job in sql/meal_chat.sql.
const IST_OFFSET_MS = 330 * 60 * 1000;
export const MAX_MESSAGE_CHARS = 1000;

// Epoch ms of the most recent 12 AM in India at `now`.
export function mealDayStart(now = Date.now()) {
  const d = new Date(now + IST_OFFSET_MS);
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime() - IST_OFFSET_MS;
}

const num = (v, max) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0;
};
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// The AI's JSON → a safe shape. Returns null when there is no food in it.
export function cleanAnalysis(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const items = (Array.isArray(raw.items) ? raw.items : [])
    .slice(0, 12)
    .map(it => ({
      name: text(it?.name, 40),
      key: text(it?.key, 30).toLowerCase(),
      // Not cut to 12 here: applyFoodTable (normalizeCount) needs the raw
      // number to tell grams from units.
      count: Math.min(Math.max(Number(it?.count) || 0, 0), 5000),
      amount: text(it?.amount ?? it?.portion ?? it?.quantity, 40),
      kcal: num(it?.kcal ?? it?.calories, 3000),
      protein: num(it?.protein ?? it?.protein_g, 300),
      carbs: num(it?.carbs ?? it?.carbs_g, 500),
      fat: num(it?.fat ?? it?.fat_g, 300),
    }))
    .filter(it => it.name && (it.kcal > 0 || it.protein + it.carbs + it.fat > 0 || (foodByKey(it.key) && it.count > 0)));
  if (items.length === 0) return null;
  return {
    items,
    tip: text(raw.tip, 220),
  };
}

export function mealTotals(items, portions = {}, oil = 'normal') {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  items.forEach((it, i) => {
    const m = portions[i] ?? 1;
    t.kcal += it.kcal * m;
    t.protein += it.protein * m;
    t.carbs += it.carbs * m;
    t.fat += it.fat * m;
  });
  const extraFat = OIL_LEVELS.find(o => o.key === oil)?.fat || 0;
  const fat = Math.max(0, t.fat + extraFat);
  const kcal = Math.max(0, t.kcal + (fat - t.fat) * 9);
  return {
    kcal: Math.round(kcal),
    protein: Math.round(t.protein),
    carbs: Math.round(t.carbs),
    fat: Math.round(fat),
  };
}

export function nextPortion(m) {
  const i = PORTIONS.indexOf(m ?? 1);
  return PORTIONS[(i + 1) % PORTIONS.length];
}

export function portionLabel(m) {
  return m === 0.5 ? '½×' : m === 1.5 ? '1½×' : `${m}×`;
}

// "Breakfast" / "Lunch" / "Snack" / "Dinner" from the local hour.
export function mealLabelFor(date = new Date()) {
  const h = date.getHours();
  if (h >= 4 && h < 11) return 'Breakfast';
  if (h >= 11 && h < 16) return 'Lunch';
  if (h >= 16 && h < 19) return 'Snack';
  return 'Dinner';
}

// Share of calories from protein — used to colour the protein tile.
export function proteinIsLow(totals) {
  if (!totals?.kcal) return false;
  return (totals.protein * 4) / totals.kcal < 0.2;
}

// What the coach gets: numbers and food names only, never the photo.
// Each item also keeps its own numbers (and the food-table key + count) so
// the client can fix the meal after sending it (op=edit).
export function cleanSendInput(body) {
  const items = (Array.isArray(body?.items) ? body.items : []).slice(0, 12).map(it => {
    const key = foodByKey(it?.key) ? String(it.key).trim().toLowerCase() : '';
    const count = Math.min(Math.max(Number(it?.count) || 0, 0), 24);
    return {
      name: text(it?.name, 40),
      amount: text(it?.amount, 40),
      ...(key && count > 0 ? { key, count } : {}),
      ...(['kcal', 'protein', 'carbs', 'fat'].every(k => Number.isFinite(Number(it?.[k])) && it?.[k] !== null && it?.[k] !== '')
        ? { kcal: num(it.kcal, 3000), protein: num(it.protein, 300), carbs: num(it.carbs, 500), fat: num(it.fat, 300) }
        : {}),
      // AI guess, not from the fixed food table — the coach sees it marked.
      ...(it?.est === true ? { est: true } : {}),
    };
  }).filter(it => it.name);
  const t = body?.totals || {};
  const totals = {
    kcal: num(t.kcal, 6000),
    protein: num(t.protein, 600),
    carbs: num(t.carbs, 1000),
    fat: num(t.fat, 600),
  };
  if (items.length === 0 || totals.kcal === 0) return null;
  const label = ['Breakfast', 'Lunch', 'Snack', 'Dinner'].includes(body?.mealLabel) ? body.mealLabel : 'Meal';
  const oil = OIL_LEVELS.some(o => o.key === body?.oil) ? body.oil : 'normal';
  return { mealLabel: label, items, totals, oil, tip: text(body?.tip, 220) };
}

// The +/− on a table food's amount: whole units, with ½ below 1
// (½ → 1 → 2 → 3 …, max 12).
export function stepCount(count, dir) {
  const c = Number(count) || 1;
  if (dir > 0) return c < 1 ? 1 : Math.min(Math.floor(c) + 1, 12);
  if (c > 1) return Math.max(Math.ceil(c) - 1, 1);
  return 0.5;
}

// A sent meal → draft items the client can fix again (same shape as a scan
// result: table foods { key, count, … } priced by the food table, others
// with their own numbers and est). Meals sent before items kept their own
// numbers (2026-12-14) carry only name + amount: a name that matches a
// table food gets its count from the amount ("2 eggs" → 2); whatever is
// left of the meal's numbers is shared by the rest.
export function editableItems(meal) {
  const src = Array.isArray(meal?.items) ? meal.items : [];
  const out = src.map(it => {
    const food = foodByKey(it.key) || (!it.est && FOODS_BY_NAME(it.name));
    const count = Number(it.count) || parseFloat(String(it.amount || '').replace('½', '.5')) || 0;
    if (food && count > 0 && !it.est) return { ...tableItem(food, count), name: it.name || food.name };
    if (['kcal', 'protein', 'carbs', 'fat'].every(k => Number.isFinite(it[k]))) {
      return { name: it.name, amount: it.amount || '', kcal: it.kcal, protein: it.protein, carbs: it.carbs, fat: it.fat, est: true };
    }
    return null; // numbers unknown — filled from the remainder below
  });
  const missing = out.map((v, i) => (v ? -1 : i)).filter(i => i >= 0);
  if (missing.length) {
    const t = meal?.totals || {};
    const extraFat = OIL_LEVELS.find(o => o.key === meal?.oil)?.fat || 0;
    const base = { protein: t.protein || 0, carbs: t.carbs || 0, fat: Math.max(0, (t.fat || 0) - extraFat) };
    const known = out.filter(Boolean).reduce((s, it) => ({
      protein: s.protein + it.protein, carbs: s.carbs + it.carbs, fat: s.fat + it.fat,
    }), { protein: 0, carbs: 0, fat: 0 });
    const share = (k) => Math.max(0, Math.round((base[k] - known[k]) / missing.length));
    for (const i of missing) {
      const p = share('protein'), c = share('carbs'), f = share('fat');
      out[i] = { name: src[i].name, amount: src[i].amount || '', kcal: Math.round(p * 4 + c * 4 + f * 9), protein: p, carbs: c, fat: f, est: true };
    }
  }
  return out;
}

const FOODS_BY_NAME = (name) => {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return null;
  return FOODS.find(f => f.name.toLowerCase() === n || f.key.replace(/_/g, ' ') === n) || null;
};

// A meal or message is from today's chat (mirrors the 12 AM cleanup job).
export function isMealCheckLive(row, now = Date.now()) {
  const created = Date.parse(row?.createdAt || row?.created_at);
  return Number.isFinite(created) && created >= mealDayStart(now) && created <= now + 5 * 60 * 1000;
}

export const cleanMessage = (v) => String(v ?? '').trim().slice(0, MAX_MESSAGE_CHARS);

// Reply chips for the coach / team, picked from a meal's numbers.
// What's off in one meal, by share of its calories — the same rule drives
// the Low / High tags on the meal card and the coach's reply chips.
// Protein low: under 20% of kcal or under 20 g. Carbs high: over 55%.
// Fat high: over 35%. null when there are no calories to judge.
export function macroFlags(totals) {
  if (!totals?.kcal) return null;
  const share = (g, k) => ((Number(g) || 0) * k) / totals.kcal;
  return {
    proteinLow: share(totals.protein, 4) < 0.2 || (Number(totals.protein) || 0) < 20,
    carbsHigh: share(totals.carbs, 4) > 0.55,
    fatHigh: share(totals.fat, 9) > 0.35,
  };
}

export function suggestReplies(meal) {
  const t = meal?.totals;
  const flags = macroFlags(t);
  if (!flags) return ['Good plate', 'Add more protein', 'Less oil'];
  const label = String(meal.mealLabel || 'meal').toLowerCase();
  const out = [];
  if (flags.proteinLow) {
    out.push(`Add 2 eggs or curd to your ${label === 'meal' ? 'next meal' : label}`);
    out.push('Add paneer or dal next time');
  }
  if (flags.carbsHigh) out.push('Cut rice to 1 cup');
  if (flags.fatHigh) out.push('Less oil next time');
  if (out.length === 0) out.push('Good plate, well balanced');
  return out.slice(0, 3);
}

// Chips for the client's own composer.
export const CLIENT_CHIPS = ['What can I eat for protein?', 'Is this okay for my goal?'];
