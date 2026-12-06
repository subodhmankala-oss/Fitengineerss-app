// Meal check (action=meal-check on api/save-user-data.js). Underscore-
// prefixed so Vercel doesn't deploy it as its own function (12-function cap).
//
// The photo is read by Groq's free vision model and thrown away: it is never
// uploaded to Storage or written anywhere. Only when the client taps "Send to
// coach" does a small row land in meal_checks (numbers + food names), and it
// is deleted when the coach closes it — or 1 h after they opened it / 24 h
// after it was sent, whichever comes first (pg_cron job in
// sql/meal_checks.sql, plus purgeExpired() on every call here).
//
// ops (body.op):
//   analyse  anyone signed in   { image: data:image/jpeg;base64,…, goal?, note? }
//   send     the client         { mealLabel, items, totals, oil, tip } → their coach
//   list     the coach          their waiting meal checks
//   open     the coach          { ids } — starts the 1-hour clock
//   review   the coach          { ids, text } — their reply; the rows now
//                                belong to the client (sql/meal_check_reviews.sql)
//   clear    the coach          { ids } — deletes the ones they didn't review
//   mine     the client         their reviewed meal checks
//   seen     the client         { ids } — "Got it": deletes them
import {
  cleanAnalysis, cleanSendInput, UNOPENED_TTL_MS, OPENED_TTL_MS, REVIEW_TTL_MS, MAX_REVIEW_CHARS,
} from '../src/utils/mealCheck.js';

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
    'List each food you can see with a realistic portion and estimate its calories, protein, carbs and fat in grams.',
    'Include cooking oil or ghee inside each dish\'s numbers. If you are unsure, give your best typical estimate — never refuse.',
    goalLine, noteLine,
    'Then give ONE short, practical tip (max 25 words) to make this meal better for their goal, e.g. a swap or an addition.',
    'If the photo has no food, return {"items": [], "tip": ""}.',
    'Reply with JSON only, exactly this shape:',
    '{"items":[{"name":"Dal","amount":"1 bowl","kcal":180,"protein":9,"carbs":24,"fat":5}],"tip":"…"}',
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
    if (!clean) return { status: 422, error: "Couldn't spot any food in that photo. Try again with the whole plate in view." };
    console.log('meal-check analyse ok', JSON.stringify({ model, items: clean.items.length, tokens: data?.usage?.total_tokens ?? null }));
    return { status: 200, items: clean.items, tip: clean.tip };
  }
  return lastError || { status: 502, error: 'The meal reader is not available right now.' };
}

// Same rule as the pg_cron job: unreviewed rows 24 h after sending or 1 h
// after the coach opened them; reviewed rows 24 h after the review.
export const purgeFilter = (now = Date.now()) => {
  const unopened = enc(new Date(now - UNOPENED_TTL_MS).toISOString());
  const opened = enc(new Date(now - OPENED_TTL_MS).toISOString());
  const reviewed = enc(new Date(now - REVIEW_TTL_MS).toISOString());
  return `or=(and(review.is.null,created_at.lt.${unopened}),and(review.is.null,opened_at.lt.${opened}),reviewed_at.lt.${reviewed})`;
};

export async function purgeExpired(rest, now = Date.now()) {
  try { await rest.write(`meal_checks?${purgeFilter(now)}`, 'DELETE'); } catch (e) {
    console.warn('meal-check purge failed (non-fatal):', e?.message || e);
  }
}

const toPublic = (r) => ({
  id: r.id,
  clientId: r.client_id,
  mealLabel: r.meal_label,
  items: Array.isArray(r.items) ? r.items : [],
  totals: { kcal: r.kcal, protein: r.protein_g, carbs: r.carbs_g, fat: r.fat_g },
  oil: r.oil,
  tip: r.tip || '',
  createdAt: r.created_at,
  openedAt: r.opened_at,
  review: r.review || null,
  reviewedAt: r.reviewed_at || null,
});

const idList = (ids) => (Array.isArray(ids) ? ids : []).filter(id => UUID_RE.test(id)).slice(0, 50);

// rest: makeRest() from _workoutShare.js. callerId: verified users.id.
export async function mealCheckOp({ rest, callerId, body, apiKey, fetchImpl, now = Date.now() }) {
  const op = body?.op;
  if (op === 'analyse') {
    if (!apiKey) return { status: 500, body: { error: 'Meal reader is not set up yet.' } };
    const r = await analyseMeal({ apiKey, image: body.image, goal: body.goal, note: body.note, fetchImpl });
    return r.status === 200
      ? { status: 200, body: { items: r.items, tip: r.tip } }
      : { status: r.status, body: { error: r.error } };
  }

  await purgeExpired(rest, now);

  if (op === 'send') {
    const input = cleanSendInput(body);
    if (!input) return { status: 400, body: { error: 'Nothing to send.' } };
    const clientRows = await rest.get(`clients?user_id=eq.${enc(callerId)}&select=coach_id&limit=1`);
    const coachId = clientRows[0]?.coach_id || null;
    if (!coachId) return { status: 409, body: { error: 'Link a coach first to send them your meals.' } };
    await rest.write('meal_checks', 'POST', {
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
    return { status: 200, body: { sent: true } };
  }

  if (op === 'list') {
    const rows = await rest.get(
      `meal_checks?coach_id=eq.${enc(callerId)}&review=is.null&select=*&order=created_at.desc&limit=200`
    );
    return { status: 200, body: { mealChecks: rows.map(toPublic) } };
  }

  if (op === 'mine') {
    const rows = await rest.get(
      `meal_checks?client_id=eq.${enc(callerId)}&review=not.is.null&select=*&order=reviewed_at.desc&limit=20`
    );
    // Coach name for the bubble — rows can only come from the client's coach.
    let coachName = null;
    const coachId = rows[0]?.coach_id;
    if (coachId) {
      const u = await rest.get(`users?id=eq.${enc(coachId)}&select=full_name&limit=1`).catch(() => []);
      coachName = u[0]?.full_name || null;
    }
    return { status: 200, body: { reviews: rows.map(toPublic), coachName } };
  }

  if (op === 'open' || op === 'clear' || op === 'review' || op === 'seen') {
    const ids = idList(body?.ids);
    if (ids.length === 0) return { status: 200, body: { ok: true } };
    const idIn = `id=in.(${ids.map(enc).join(',')})`;
    const coachRows = `meal_checks?coach_id=eq.${enc(callerId)}&${idIn}`;
    if (op === 'open') {
      await rest.write(`${coachRows}&opened_at=is.null`, 'PATCH', { opened_at: new Date(now).toISOString() });
    } else if (op === 'review') {
      const text = typeof body?.text === 'string' ? body.text.trim().slice(0, MAX_REVIEW_CHARS) : '';
      if (!text) return { status: 400, body: { error: 'Write a reply first.' } };
      await rest.write(coachRows, 'PATCH', { review: text, reviewed_at: new Date(now).toISOString() });
    } else if (op === 'clear') {
      // Reviewed rows now wait for the client — only drop the rest.
      await rest.write(`${coachRows}&review=is.null`, 'DELETE');
    } else {
      await rest.write(`meal_checks?client_id=eq.${enc(callerId)}&${idIn}&review=not.is.null`, 'DELETE');
    }
    return { status: 200, body: { ok: true } };
  }

  return { status: 400, body: { error: `Unknown meal-check op: ${op}` } };
}
