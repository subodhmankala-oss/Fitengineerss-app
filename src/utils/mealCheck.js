// Meal check: a client photographs a plate, the AI estimates calories,
// protein, carbs and fat plus one tip. Shared by the client sheet, the coach
// sheet and api/_mealCheck.js so both ends do the same sums.
//
// Nothing here is ever written to localStorage: the result lives only in
// the open screen (see MealCheckSheet.jsx), and the copy sent to the coach
// is deleted when the coach closes it (sql/meal_checks.sql).

export const PORTIONS = [0.5, 1, 1.5, 2];

// Extra fat for the "Oil / ghee" chips, on top of what the AI saw.
// 1 g fat = 9 kcal.
export const OIL_LEVELS = [
  { key: 'little', label: 'Little', fat: -5 },
  { key: 'normal', label: 'Normal', fat: 0 },
  { key: 'lots', label: 'Lots', fat: 10 },
];

// How long a meal check waits for the coach. Keep in step with the
// pg_cron job in sql/meal_checks.sql.
export const UNOPENED_TTL_MS = 24 * 60 * 60 * 1000;
export const OPENED_TTL_MS = 60 * 60 * 1000;
// A coach's review waits this long for the client (sql/meal_check_reviews.sql).
export const REVIEW_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_REVIEW_CHARS = 300;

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
      amount: text(it?.amount ?? it?.portion ?? it?.quantity, 24),
      kcal: num(it?.kcal ?? it?.calories, 3000),
      protein: num(it?.protein ?? it?.protein_g, 300),
      carbs: num(it?.carbs ?? it?.carbs_g, 500),
      fat: num(it?.fat ?? it?.fat_g, 300),
    }))
    .filter(it => it.name && (it.kcal > 0 || it.protein + it.carbs + it.fat > 0));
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
export function cleanSendInput(body) {
  const items = (Array.isArray(body?.items) ? body.items : []).slice(0, 12).map(it => ({
    name: text(it?.name, 40),
    amount: text(it?.amount, 24),
  })).filter(it => it.name);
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

// A row is still waiting for the coach (mirrors the cleanup job).
export function isMealCheckLive(row, now = Date.now()) {
  const reviewed = Date.parse(row?.reviewedAt || row?.reviewed_at);
  if (row?.review) return Number.isFinite(reviewed) && now - reviewed <= REVIEW_TTL_MS;
  const created = Date.parse(row?.createdAt || row?.created_at);
  const opened = Date.parse(row?.openedAt || row?.opened_at);
  if (!Number.isFinite(created) || now - created > UNOPENED_TTL_MS) return false;
  if (Number.isFinite(opened) && now - opened > OPENED_TTL_MS) return false;
  return true;
}
