// Apple Health on the iPhone app: steps now, calories and heart rate from a
// watch next. The Swift side is ios/App/App/HealthPlugin.swift (read-only).
// Android and the website have no Health link yet, so every call here is a
// quiet "nothing" there and the rest of the app carries on as before.
//
// Apple never says whether read access was refused. A refused or empty Health
// looks the same as "no data", so the screens must say "no data", never "denied".
import { registerPlugin } from '@capacitor/core';
import { isNativeApp, nativePlatform } from './platform.js';

const Health = registerPlugin('Health');

export const healthSupported = () => isNativeApp() && nativePlatform() === 'ios';

// Connected is remembered per account, on this phone. (Apple's permission
// belongs to the phone; this says whether THIS account asked to use it.)
const keyFor = (email) => `healthConnected:${String(email || '').trim().toLowerCase()}`;
const SYNC_KEY = 'healthSyncedAt';
const MIN_GAP_MS = 10 * 60 * 1000;

export const isHealthConnected = (email, storage = localStorage) => {
  try { return storage.getItem(keyFor(email)) === '1'; } catch { return false; }
};
export const setHealthConnected = (email, on, storage = localStorage) => {
  try { if (on) storage.setItem(keyFor(email), '1'); else storage.removeItem(keyFor(email)); } catch { /* storage blocked */ }
};

// Don't read Health again within 10 minutes unless asked.
export const syncDue = (lastMs, now = Date.now()) => !lastMs || now - lastMs >= MIN_GAP_MS || now < lastMs;

// Health's days -> database rows for one client.
export function toDailyRows(userId, days, watch) {
  if (!userId || !Array.isArray(days)) return [];
  return days
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d?.day || '') && Number.isFinite(d.steps) && d.steps >= 0)
    .map((d) => ({
      user_id: userId,
      day: d.day,
      steps: Math.round(d.steps),
      source: 'apple_health',
      watch: typeof watch === 'boolean' ? watch : null,
      synced_at: new Date().toISOString(),
    }));
}

// Shows Apple's own permission sheet (first time only). true when the sheet
// finished; it does NOT mean access was allowed (Apple hides that).
export async function connectHealth() {
  if (!healthSupported()) return false;
  const { available } = await Health.isAvailable();
  if (!available) return false;
  const { asked } = await Health.requestAccess();
  return !!asked;
}

export async function readSteps(days = 7) {
  if (!healthSupported()) return [];
  const out = await Health.dailySteps({ days });
  return Array.isArray(out?.days) ? out.days : [];
}

export async function readWatchSeen() {
  if (!healthSupported()) return null;
  const out = await Health.watchSeen();
  return typeof out?.seen === 'boolean' ? out.seen : null;
}

// Calories + heart rate between a workout's start and end (ms). Used when a
// workout is saved (a later step); kept here so the whole Health link is one file.
export async function readSessionStats(startMs, endMs) {
  if (!healthSupported() || !(endMs > startMs)) return null;
  return Health.sessionStats({ start: startMs, end: endMs });
}

export const lastSyncMs = () => Number(localStorage.getItem(SYNC_KEY)) || 0;
export const markSynced = (now = Date.now()) => { try { localStorage.setItem(SYNC_KEY, String(now)); } catch { /* storage blocked */ } };
