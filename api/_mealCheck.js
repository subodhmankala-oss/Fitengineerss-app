// Meal check + meal chat (action=meal-check on api/save-user-data.js).
// Underscore-prefixed so Vercel doesn't deploy it as its own function
// (12-function cap).
//
// The photo is read by Groq's free vision model and thrown away: it is never
// uploaded to Storage or written anywhere. Meals the client sends (numbers +
// food names) and the chat's messages live for ONE day: everything from
// before 12 AM India time is deleted (pg_cron in sql/meal_chat.sql, plus
// purgeExpired() on every call here).
//
// A thread is one client + their coach, or + the Fitengineers team when the
// client has no coach (coach_id null; the super-admin answers as 'team').
//
// ops (body.op):
//   analyse  anyone signed in   { image: data:image/jpeg;base64,…, goal?, note? }
//   send     the client         { mealLabel, items, totals, oil, tip } → coach / team
//   edit     the client only    { mealId, mealLabel, items, totals, oil } — fix a meal
//            sent today (wrong count / food); the coach just sees it, marked Edited
//   thread   client             today's meals + messages (marks staff messages read)
//            coach / team       { clientId } — same, marks the client's side read
//   say      client             { text }
//            coach / team       { clientId, text }
//   list     coach / team       what's waiting: unread meals + messages, today
//   unread   the client         { count, last } for the Profile row
// Old ops from the first version (open/clear/review/mine/seen) still answer
// so a phone running an older build doesn't break.
import {
  cleanAnalysis, cleanSendInput, cleanMessage, mealDayStart,
} from '../src/utils/mealCheck.js';
import { applyFoodTable, promptFoodList } from '../src/utils/foodTable.js';

// Groq vision attempts, tried in order. Groq retired the Llama 4 vision
// models (404 model_not_found, 2026-12-06); Qwen 3.8 is the image model on
// the free plan now. First try it with thinking off (fast, cheaper); if
// Groq rejects that parameter, again without it. A retired model just
// falls through to the next attempt.
export const VISION_ATTEMPTS = [
  { model: 'qwen/qwen3.8-27b', extra: { reasoning_effort: 'none' } },
  { model: 'qwen/qwen3.8-27b', extra: {} },
];
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
// ~1.4 MB of base64 ≈ a 1 MB JPEG — the phone sends ~150–300 KB.
const MAX_IMAGE_CHARS = 1_400_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enc = encodeURIComponent;

const GOAL_HINTS = {
  'Lose Weight': 'fat loss (keep calories modest, protein high)',
  'Fat Loss': 'fat loss (keep calories modest, protein high)',
  'Build Muscle': 'muscle gain (enough calories, high protein)',
  'Muscle Gain': 'muscle gain (enough calories, high protein)',
};

export function buildPrompt(goal, note) {
  const goalLine = goal ? `The person's goal is ${GOAL_HINTS[goal] || String(goal).slice(0, 40)}.` : '';
  const noteLine = note ? `They added this note about the meal: "${String(note).slice(0, 140)}".` : '';
  return [
    'You are a sports nutritionist looking at a photo of one meal. Indian home food is common (roti, rice, dal, sabzi, curry, paneer, curd).',
    'List each food you can see. For each one give:',
    `- "key": the matching key from this list, or "" if none fits: ${promptFoodList()}.`,
    '- "count": how many of that key\'s unit are on the plate, in UNITS, never grams or ml (2 for two rotis, 1.5 for one and a half katoris, 1 for one katori of dal). Count carefully and judge bowl and plate size.',
    '- "amount": the portion in at most 4 words, e.g. "2 rotis" or "1 katori".',
    '- "kcal", "protein", "carbs", "fat": your estimate in grams, including cooking oil or ghee. If unsure, give a typical estimate — never refuse.',
    goalLine, noteLine,
    'Then give ONE short, practical tip (max 25 words) to make this meal better for their goal, e.g. a swap or an addition.',
    'If the photo has no food, return {"items": [], "tip": ""}.',
    'Reply with JSON only, exactly this shape:',
    '{"items":[{"name":"Dal","key":"dal","count":1,"amount":"1 katori","kcal":180,"protein":9,"carbs":20,"fat":5}],"tip":"…"}',
  ].filter(Boolean).join('\n');
}

const DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
const isDataImage = (s) => typeof s === 'string' && DATA_IMAGE_RE.test(s);

// The model's reply → object. Tolerates a <think>…</think> block or text
// around the JSON (thinking models sometimes add one).
export function parseModelJson(content) {
  if (typeof content !== 'string') return null;
  const text = content.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

// One photo → { items, tip } or { error, status }.
export async function analyseMeal({ apiKey, image, goal, note, fetchImpl = fetch }) {
  if (!isDataImage(image) || image.length > MAX_IMAGE_CHARS) {
    return { status: 400, error: 'That photo could not be read. Try taking it again.' };
  }
  let lastError = null;
  for (const { model, extra } of VISION_ATTEMPTS) {
    let resp, data;
    try {
      resp = await fetchImpl(GROQ_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [{
            role: 'user',
            content: [
              { type: 'text', text: buildPrompt(goal, note) },
              { type: 'image_url', image_url: { url: image } },
            ],
          }],
          response_format: { type: 'json_object' },
          temperature: 0.2,
          max_completion_tokens: 1500,
          ...extra,
        }),
      });
      data = await resp.json().catch(() => null);
    } catch (err) {
      lastError = { status: 502, error: 'Could not reach the meal reader. Check your internet and try again.' };
      console.error('meal-check analyse: network error', err?.message || err);
      continue;
    }
    if (resp.status === 429) {
      // Free plan limit — every model shares the account's daily budget,
      // so don't burn the next one too.
      return { status: 429, error: 'Lots of meals being checked right now. Try again in a minute.' };
    }
    if (!resp.ok) {
      // Model retired / not available → try the next one.
      console.error('meal-check analyse: Groq error', model, resp.status, data?.error?.code || '', data?.error?.message || '');
      lastError = { status: 502, error: 'The meal reader is not available right now. Try again soon.' };
      continue;
    }
    const parsed = parseModelJson(data?.choices?.[0]?.message?.content);
    const clean = cleanAnalysis(parsed);
    if (clean) clean.items = applyFoodTable(clean.items);
    if (!clean) return { status: 422, error: "Couldn't spot any food in that photo. Try again with the whole plate in view." };
    console.log('meal-check analyse ok', JSON.stringify({ model, items: clean.items.length, fromTable: clean.items.filter(i => !i.est).length, tokens: data?.usage?.total_tokens ?? null }));
    return { status: 200, items: clean.items, tip: clean.tip };
  }
  return lastError || { status: 502, error: 'The meal reader is not available right now.' };
}

// Same rule as the pg_cron job: anything from before today's 12 AM (IST).
export const purgeFilter = (now = Date.now()) => `created_at=lt.${enc(new Date(mealDayStart(now)).toISOString())}`;

export async function purgeExpired(rest, now = Date.now()) {
  await Promise.all(['meal_checks', 'meal_messages'].map(table =>
    rest.write(`${table}?${purgeFilter(now)}`, 'DELETE').catch(e => {
      console.warn(`meal-check purge ${table} failed (non-fatal):`, e?.message || e);
    })));
}

const mealPublic = (r) => ({
  id: r.id,
  clientId: r.client_id,
  team: !r.coach_id,
  mealLabel: r.meal_label,
  items: Array.isArray(r.items) ? r.items : [],
  totals: { kcal: r.kcal, protein: r.protein_g, carbs: r.carbs_g, fat: r.fat_g },
  oil: r.oil,
  tip: r.tip || '',
  createdAt: r.created_at,
  openedAt: r.opened_at,
  editedAt: r.edited_at || null,
});

const messagePublic = (r) => ({
  id: r.id,
  clientId: r.client_id,
  team: !r.coach_id,
  sender: r.sender,
  body: r.body,
  createdAt: r.created_at,
  readAt: r.read_at,
});

const newId = () => globalThis.crypto.randomUUID();
const ok = (body = { ok: true }) => ({ status: 200, body });
const deny = (error, status = 403) => ({ status, body: { error } });

// The client's current coach (users.id) or null (no coach → team).
async function coachOf(rest, clientId) {
  const rows = await rest.get(`clients?user_id=eq.${enc(clientId)}&select=coach_id&limit=1`);
  return rows[0]?.coach_id || null;
}

const pairFilter = (clientId, coachId) =>
  `client_id=eq.${enc(clientId)}&coach_id=${coachId ? `eq.${enc(coachId)}` : 'is.null'}`;

async function userName(rest, id) {
  if (!id) return null;
  const u = await rest.get(`users?id=eq.${enc(id)}&select=full_name&limit=1`).catch(() => []);
  return u[0]?.full_name || null;
}

// Who the caller is in the thread they asked for.
// → { clientId, coachId, side: 'client' | 'coach' | 'team' } or { error }.
async function resolveThread(rest, callerId, body, isSuperAdmin) {
  const asked = typeof body?.clientId === 'string' && UUID_RE.test(body.clientId) ? body.clientId : null;
  if (!asked || asked === callerId) {
    return { clientId: callerId, coachId: await coachOf(rest, callerId), side: 'client' };
  }
  const coachId = await coachOf(rest, asked);
  if (coachId && coachId === callerId) return { clientId: asked, coachId, side: 'coach' };
  if (!coachId && isSuperAdmin) return { clientId: asked, coachId: null, side: 'team' };
  return { error: 'That chat isn\'t yours.' };
}

// Today's meals + messages → one line per client, newest first:
// { clientId, name, team, lastAt, last: { kind, sender, text }, lastMeal, unread }.
// unread = meals not opened + client messages not read by the coach.
export function buildInbox(meals, messages, names = {}) {
  const by = new Map();
  const line = (clientId, team) => {
    if (!by.has(clientId)) by.set(clientId, { clientId, name: names[clientId] || 'Client', team, lastAt: null, last: null, lastMeal: null, unread: 0 });
    return by.get(clientId);
  };
  const later = (a, b) => !b || Date.parse(a) > Date.parse(b);
  for (const m of meals) {
    const l = line(m.clientId, m.team);
    if (!m.openedAt) l.unread += 1;
    if (!l.lastMeal || later(m.createdAt, l.lastMeal.at)) l.lastMeal = { label: m.mealLabel, kcal: m.totals.kcal, at: m.createdAt };
    if (later(m.createdAt, l.lastAt)) { l.lastAt = m.createdAt; l.last = { kind: 'meal', sender: 'client', text: `${m.mealLabel} · ${m.totals.kcal} kcal` }; }
  }
  for (const m of messages) {
    const l = line(m.clientId, m.team);
    if (m.sender === 'client' && !m.readAt) l.unread += 1;
    if (later(m.createdAt, l.lastAt)) { l.lastAt = m.createdAt; l.last = { kind: 'message', sender: m.sender, text: m.body, read: !!m.readAt }; }
  }
  return [...by.values()].sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt));
}

// rest: makeRest() from _workoutShare.js. callerId: verified users.id.
export const SCANS_PER_DAY = 10;
// Today's India date, "2026-12-10" (sql/meal_scan_counts.sql).
export const scanDay = (now = Date.now()) => new Date(mealDayStart(now) + 330 * 60 * 1000).toISOString().slice(0, 10);

export async function mealCheckOp({ rest, callerId, body, apiKey, fetchImpl, isSuperAdmin = false, now = Date.now() }) {
  const op = body?.op;
  if (op === 'analyse') {
    if (!apiKey) return { status: 500, body: { error: 'Meal reader is not set up yet.' } };
    // Everyone shares the AI's free daily limit, so each person gets
    // SCANS_PER_DAY successful scans per India day (the super-admin is
    // exempt for testing). Failed scans don't count.
    const day = scanDay(now);
    if (!isSuperAdmin) {
      const rows = await rest.get(`meal_scan_counts?user_id=eq.${enc(callerId)}&day=eq.${day}&select=n&limit=1`).catch(() => []);
      if ((rows[0]?.n || 0) >= SCANS_PER_DAY) {
        return { status: 429, body: { error: `You've checked ${SCANS_PER_DAY} meals today. Try again tomorrow.`, limit: true } };
      }
    }
    const r = await analyseMeal({ apiKey, image: body.image, goal: body.goal, note: body.note, fetchImpl });
    if (r.status !== 200) return { status: r.status, body: { error: r.error } };
    if (!isSuperAdmin) {
      await rest.write('rpc/meal_scan_bump', 'POST', { p_user: callerId, p_day: day }).catch(e => {
        console.warn('meal-check scan count failed (non-fatal):', e?.message || e);
      });
    }
    return { status: 200, body: { items: r.items, tip: r.tip } };
  }

  // Speed (2026-12-10): the database is in Seoul and the function in Mumbai,
  // so every round trip costs ~0.1–0.2 s. Yesterday's rows are cleared by
  // the 10-minute pg_cron job and every read below filters to today anyway,
  // so the extra clean-up runs only when a meal is sent; independent reads
  // run in parallel.
  const since = enc(new Date(mealDayStart(now)).toISOString());
  const stamp = new Date(now).toISOString();

  if (op === 'send') {
    const input = cleanSendInput(body);
    if (!input) return deny('Nothing to send.', 400);
    const [coachId] = await Promise.all([coachOf(rest, callerId), purgeExpired(rest, now)]);
    const mealId = newId();
    await rest.write('meal_checks', 'POST', {
      id: mealId,
      client_id: callerId,
      coach_id: coachId,
      meal_label: input.mealLabel,
      items: input.items,
      kcal: input.totals.kcal,
      protein_g: input.totals.protein,
      carbs_g: input.totals.carbs,
      fat_g: input.totals.fat,
      oil: input.oil,
      tip: input.tip || null,
    });
    // The plate photo stays for today so the coach can see it (meal_photos,
    // deleted with the meal at 12 AM). A bad / missing photo never blocks
    // the meal itself.
    let photo = false;
    if (isDataImage(body?.photo) && body.photo.length <= MAX_IMAGE_CHARS) {
      try { await rest.write('meal_photos', 'POST', { meal_id: mealId, data: body.photo }); photo = true; } catch (e) {
        console.warn('meal-check photo save failed (non-fatal):', e?.message || e);
      }
    }
    return ok({ sent: true, to: coachId ? 'coach' : 'team', photo, mealId });
  }

  if (op === 'edit') {
    // Only the client who sent the meal can change it, and only today. The
    // coach / team never edits — they see the new numbers marked Edited.
    const mealId = typeof body?.mealId === 'string' && UUID_RE.test(body.mealId) ? body.mealId : null;
    if (!mealId) return deny('Which meal?', 400);
    const input = cleanSendInput({ ...body, tip: '' });
    if (!input) return deny('Nothing to save.', 400);
    const rows = await rest.get(`meal_checks?id=eq.${enc(mealId)}&client_id=eq.${enc(callerId)}&created_at=gte.${since}&select=id&limit=1`);
    if (!rows[0]) return deny('That meal has cleared or isn\'t yours.', 404);
    await rest.write(`meal_checks?id=eq.${enc(mealId)}&client_id=eq.${enc(callerId)}`, 'PATCH', {
      meal_label: input.mealLabel,
      items: input.items,
      kcal: input.totals.kcal,
      protein_g: input.totals.protein,
      carbs_g: input.totals.carbs,
      fat_g: input.totals.fat,
      oil: input.oil,
      edited_at: stamp,
    });
    return ok({ edited: true });
  }

  if (op === 'photo') {
    const mealId = typeof body?.mealId === 'string' && UUID_RE.test(body.mealId) ? body.mealId : null;
    if (!mealId) return deny('Which photo?', 400);
    const [rows, ph] = await Promise.all([
      rest.get(`meal_checks?id=eq.${enc(mealId)}&created_at=gte.${since}&select=client_id,coach_id&limit=1`),
      rest.get(`meal_photos?meal_id=eq.${enc(mealId)}&select=data&limit=1`),
    ]);
    const m = rows[0];
    if (!m) return deny('That photo has cleared.', 404);
    const allowed = m.client_id === callerId || (m.coach_id && m.coach_id === callerId) || (!m.coach_id && isSuperAdmin);
    if (!allowed) return deny('That photo is not yours.');
    if (!ph[0]) return deny('No photo for this meal.', 404);
    return ok({ image: ph[0].data });
  }

  if (op === 'thread' || op === 'say') {
    const t = await resolveThread(rest, callerId, body, isSuperAdmin);
    if (t.error) return deny(t.error);
    const pair = pairFilter(t.clientId, t.coachId);

    if (op === 'say') {
      const text = cleanMessage(body?.text);
      if (!text) return deny('Write a message first.', 400);
      const row = { id: newId(), client_id: t.clientId, coach_id: t.coachId, sender: t.side, body: text, created_at: stamp };
      await rest.write('meal_messages', 'POST', row);
      return ok({ message: messagePublic(row) });
    }

    // Opening the thread reads the other side's messages (✓✓ for them).
    const marks = t.side === 'client'
      ? [rest.write(`meal_messages?${pair}&sender=neq.client&read_at=is.null`, 'PATCH', { read_at: stamp }).catch(() => {})]
      : [
        rest.write(`meal_messages?${pair}&sender=eq.client&read_at=is.null`, 'PATCH', { read_at: stamp }).catch(() => {}),
        rest.write(`meal_checks?${pair}&opened_at=is.null`, 'PATCH', { opened_at: stamp }).catch(() => {}),
      ];
    const [meals, messages, otherName] = await Promise.all([
      rest.get(`meal_checks?${pair}&created_at=gte.${since}&select=*&order=created_at.asc&limit=100`),
      rest.get(`meal_messages?${pair}&created_at=gte.${since}&select=*&order=created_at.asc&limit=300`),
      t.side === 'client'
        ? (t.coachId ? userName(rest, t.coachId) : 'Fitengineers team')
        : userName(rest, t.clientId),
    ]);
    // Which meals have a photo (ids only — the picture loads on its own).
    const withPhoto = new Set();
    const [ph] = await Promise.all([
      meals.length
        ? rest.get(`meal_photos?meal_id=in.(${meals.map(m => enc(m.id)).join(',')})&select=meal_id`).catch(() => [])
        : [],
      ...marks,
    ]);
    for (const p of ph) withPhoto.add(p.meal_id);
    return ok({
      side: t.side,
      withTeam: !t.coachId,
      otherName: otherName || (t.side === 'client' ? 'Your coach' : 'Client'),
      meals: meals.map(m => ({ ...mealPublic(m), hasPhoto: withPhoto.has(m.id) })),
      messages: messages.map(messagePublic),
    });
  }

  if (op === 'list') {
    // Coach rows, plus team rows (no coach) for the super-admin.
    const who = isSuperAdmin ? `or=(coach_id.eq.${enc(callerId)},coach_id.is.null)` : `coach_id=eq.${enc(callerId)}`;
    const [meals, messages] = await Promise.all([
      rest.get(`meal_checks?${who}&opened_at=is.null&created_at=gte.${since}&select=*&order=created_at.desc&limit=200`),
      rest.get(`meal_messages?${who}&sender=eq.client&read_at=is.null&created_at=gte.${since}&select=*&order=created_at.desc&limit=200`),
    ]);
    const ids = [...new Set([...meals, ...messages].map(r => r.client_id))];
    const names = {};
    if (ids.length) {
      const users = await rest.get(`users?id=in.(${ids.map(enc).join(',')})&select=id,full_name`).catch(() => []);
      for (const u of users) names[u.id] = u.full_name || null;
    }
    return ok({ mealChecks: meals.map(mealPublic), messages: messages.map(messagePublic), names });
  }

  if (op === 'inbox') {
    // Every chat today for this coach (+ team chats for the super-admin),
    // one line per client — the chat icon beside the bell.
    const who = isSuperAdmin ? `or=(coach_id.eq.${enc(callerId)},coach_id.is.null)` : `coach_id=eq.${enc(callerId)}`;
    const [meals, messages] = await Promise.all([
      rest.get(`meal_checks?${who}&created_at=gte.${since}&select=*&order=created_at.desc&limit=500`),
      rest.get(`meal_messages?${who}&created_at=gte.${since}&select=*&order=created_at.desc&limit=1000`),
    ]);
    const ids = [...new Set([...meals, ...messages].map(r => r.client_id))];
    const names = {};
    if (ids.length) {
      const users = await rest.get(`users?id=in.(${ids.map(enc).join(',')})&select=id,full_name`).catch(() => []);
      for (const u of users) names[u.id] = u.full_name || null;
    }
    return ok({ chats: buildInbox(meals.map(mealPublic), messages.map(messagePublic), names) });
  }

  if (op === 'unread') {
    const coachId = await coachOf(rest, callerId);
    const pair = pairFilter(callerId, coachId);
    const rows = await rest.get(
      `meal_messages?${pair}&sender=neq.client&created_at=gte.${since}&select=*&order=created_at.desc&limit=50`
    );
    const unread = rows.filter(r => !r.read_at).length;
    return ok({ count: unread, last: rows[0] ? messagePublic(rows[0]) : null, withTeam: !coachId });
  }

  // First version's ops — answered so older builds don't break.
  if (op === 'open' || op === 'clear' || op === 'seen') return ok();
  if (op === 'mine') return ok({ reviews: [], coachName: null });
  if (op === 'review') {
    const ids = (Array.isArray(body?.ids) ? body.ids : []).filter(id => UUID_RE.test(id)).slice(0, 1);
    const text = cleanMessage(body?.text);
    if (!ids.length || !text) return ok();
    const rows = await rest.get(`meal_checks?id=eq.${enc(ids[0])}&coach_id=eq.${enc(callerId)}&select=client_id&limit=1`);
    if (rows[0]) await rest.write('meal_messages', 'POST', { client_id: rows[0].client_id, coach_id: callerId, sender: 'coach', body: text });
    return ok();
  }

  return deny(`Unknown meal-check op: ${op}`, 400);
}
