// One list for the meal chat: meals sent today, typed messages, and — for a
// client without a coach — their kept Fitengineers team chat (founder
// messages, shown above today's part). Pure, so the client sheet and the
// coach / team sheet draw the same thread.
import { mealDayStart } from './mealCheck';

// Poll while a chat is open (no realtime socket on this project).
export const THREAD_POLL_MS = 8000;

// The small line at the top of every meal chat. For a client without a
// coach, typed messages to the team are kept (team chat), so it says so.
export const MEAL_CHAT_NOTICE = 'Chat and meal photos stay for today and clear at 12 AM.';
export const MEAL_CHAT_NOTICE_TEAM = 'Meals and meal photos clear at 12 AM; messages to our team are kept.';

const time = (iso) => Date.parse(iso) || 0;

// side: 'client' (the client's phone) or 'coach' / 'team' (staff).
export function buildMealThread({ meals = [], messages = [], teamBubbles = [], side = 'client', now = Date.now() }) {
  const client = side === 'client';
  const items = [];
  for (const m of meals) {
    items.push({ key: `meal:${m.id}`, type: 'meal', at: m.createdAt, mine: client, meal: m, read: !!m.openedAt });
  }
  for (const m of messages) {
    items.push({
      key: `msg:${m.id}`, type: 'msg', at: m.createdAt,
      mine: client ? m.sender === 'client' : m.sender !== 'client',
      text: m.body, read: !!m.readAt,
    });
  }
  for (const b of teamBubbles) {
    items.push({ key: `team:${b.key}`, type: 'msg', at: b.at, mine: b.from === 'me', text: b.text, read: false, kept: true });
  }
  items.sort((a, b) => time(a.at) - time(b.at));
  // "Today" divider before the first item of the meal day (only needed when
  // older kept team messages sit above it).
  const start = mealDayStart(now);
  const firstToday = items.findIndex(i => time(i.at) >= start);
  if (firstToday > 0) items.splice(firstToday, 0, { key: 'divider', type: 'divider' });
  return items;
}

// The last meal in the thread — the coach's suggested reply chips use it.
export const latestMeal = (meals = []) => meals.reduce((best, m) => (!best || time(m.createdAt) > time(best.createdAt) ? m : best), null);

// Last loaded meal chats, kept in memory for this visit so reopening one
// shows it at once and then refreshes (the server is ~1 s away). Keyed by
// the signed-in account too, so a different login on the same phone never
// sees someone else's chat.
const chatCache = new Map();
const cacheKey = (key) => `${(typeof localStorage !== 'undefined' && localStorage.getItem('userId')) || ''}:${key}`;
export const getCachedChat = (key) => chatCache.get(cacheKey(key)) ?? null;
export function setCachedChat(key, value) { chatCache.set(cacheKey(key), value); return value; }
