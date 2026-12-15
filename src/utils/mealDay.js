// Today's meals on THIS phone, for the protein plan (utils/proteinPlan.js).
// Numbers only (no photo, no food names), one day: a new day starts empty,
// the same 12 AM wipe as the meal chat on the server. Includes meals the
// client checked without sending them to anyone.
import { getLocalDateString } from './dateUtils';

const KEY = 'mealDay';
export const MEAL_DAY_EVENT = 'mealday-change';

function blank(date) {
  return { date, meals: [], ticks: {}, swaps: {}, veg: false };
}

export function readMealDay(store = globalThis.localStorage, today = getLocalDateString()) {
  try {
    const raw = JSON.parse(store.getItem(KEY) || 'null');
    if (raw && raw.date === today && Array.isArray(raw.meals)) {
      return { ...blank(today), ...raw };
    }
  } catch { /* unreadable → start fresh */ }
  return blank(today);
}

function write(day, store) {
  try { store.setItem(KEY, JSON.stringify(day)); } catch { /* storage full/blocked */ }
  try { window.dispatchEvent(new Event(MEAL_DAY_EVENT)); } catch { /* not in a browser */ }
  return day;
}

export function addMealToDay({ label, totals, mealId }, store = globalThis.localStorage, now = new Date()) {
  const day = readMealDay(store, getLocalDateString(now));
  day.meals = [...day.meals, {
    ...(mealId ? { mealId } : {}),
    label: label || 'Meal',
    kcal: Math.round(totals?.kcal || 0),
    protein: Math.round(totals?.protein || 0),
    at: now.toISOString(),
  }].slice(-12);
  return write(day, store);
}

// The client fixed a sent meal: swap its numbers in today's total. Meals
// saved before entries carried mealId are matched by their old numbers.
export function replaceMealInDay({ mealId, before, label, totals }, store = globalThis.localStorage) {
  const day = readMealDay(store);
  let i = day.meals.findIndex(m => mealId && m.mealId === mealId);
  if (i < 0 && before) {
    i = day.meals.findIndex(m => !m.mealId && m.kcal === Math.round(before.kcal || 0) && m.protein === Math.round(before.protein || 0));
  }
  if (i < 0) return day; // not counted on this phone
  const meals = day.meals.slice();
  meals[i] = { ...meals[i], mealId, label: label || meals[i].label, kcal: Math.round(totals?.kcal || 0), protein: Math.round(totals?.protein || 0) };
  return write({ ...day, meals }, store);
}

export function updateMealDay(patch, store = globalThis.localStorage) {
  const day = readMealDay(store);
  return write({ ...day, ...patch(day) }, store);
}
