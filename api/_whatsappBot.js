// WhatsApp AI coach (reply-only). Reached through api/resend-webhook.js with
// ?source=whatsapp (the /api/whatsapp-webhook rewrite in vercel.json).
// Underscore-prefixed so Vercel doesn't deploy it as its own function
// (12-function cap).
//
// WHY REPLY-ONLY: a WhatsApp Cloud API reply sent inside the 24-hour window
// that opens when a person messages us is free; a message WE start needs a
// paid template. So this bot never starts a chat:
//   - the ONLY code that sends anything is replyTo(), and it takes the
//     inbound message it answers; it sends to that message's sender only;
//   - it refuses when that message is older than 24 hours (Meta's own
//     `timestamp`), so a late webhook retry can never send outside the window;
//   - it only ever sends a plain "text" message, never a "template".
// Nudges stay with the coach: he sends them from his own WhatsApp (admin
// nudge tool) with a link that opens a chat with this number, so the client
// writes first.
//
// Flow: Meta POSTs a webhook → check X-Hub-Signature-256 with the app secret
// → for each new text message: find the sender's account by phone, read
// their recent workouts / plan, ask Groq for a short coaching reply in the
// language they wrote in, send it back with the Graph API.
// Nothing is stored: no table, no migration. Each reply sees only the one
// message it answers (no chat memory yet).
//
// Env vars (Vercel → Settings → Environment Variables):
//   WHATSAPP_ACCESS_TOKEN     Meta token that can send for the number
//   WHATSAPP_PHONE_NUMBER_ID  the sending number's Phone Number ID
//   WHATSAPP_VERIFY_TOKEN     any long random string; the same text goes in
//                             Meta → WhatsApp → Configuration → Verify token
//   WHATSAPP_APP_SECRET       Meta app → Settings → Basic → App secret
//   GROQ_API_KEY, SUPABASE_SERVICE_ROLE_KEY, VITE_SUPABASE_URL (already set)
// Meta webhook: Callback URL https://fitengineerss-app.vercel.app/api/whatsapp-webhook,
// subscribe the "messages" field.
import crypto from 'node:crypto';

export const WINDOW_SECONDS = 24 * 60 * 60;
const GRAPH_VERSION = 'v21.0';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
// Tried in order: the same model as the AI workout builder, then a fallback
// if Groq retires it or its daily limit is hit.
export const CHAT_MODELS = ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile'];
const MAX_IN_CHARS = 1000;
export const MAX_OUT_CHARS = 1200;
const MAX_MESSAGES_PER_WEBHOOK = 5;

export const NOT_TEXT_REPLY =
  "I can only read text messages for now. Type your question and I'll help 💪";
export const FALLBACK_REPLY =
  "Sorry, I couldn't answer just now. Please try again in a few minutes.";

// --- signature ---------------------------------------------------------------

// Meta signs the raw request body: X-Hub-Signature-256: sha256=<hex HMAC>.
export function validSignature(rawBody, header, appSecret) {
  if (!appSecret || typeof header !== 'string' || !header.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const given = header.slice(7);
  if (given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given, 'utf8'), Buffer.from(expected, 'utf8'));
}

// Vercel's helpers buffer the body and replay it into the request stream, so
// the raw bytes can still be read as long as req.body hasn't been touched.
export async function readRawBody(req) {
  if (typeof req?.[Symbol.asyncIterator] !== 'function') return Buffer.from('');
  const chunks = [];
  for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  return Buffer.concat(chunks);
}

// --- inbound messages ----------------------------------------------------------

// The messages in a webhook payload that are for our number. Status updates
// (sent / delivered / read) have no `messages` and are skipped.
export function inboundMessages(payload, phoneNumberId) {
  const out = [];
  for (const entry of payload?.entry || []) {
    for (const change of entry?.changes || []) {
      if (change?.field !== 'messages') continue;
      const value = change.value || {};
      if (phoneNumberId && String(value.metadata?.phone_number_id) !== String(phoneNumberId)) continue;
      const names = {};
      for (const c of value.contacts || []) if (c?.wa_id) names[c.wa_id] = c.profile?.name || '';
      for (const m of value.messages || []) out.push({ ...m, profileName: names[m.from] || '' });
    }
  }
  return out;
}

// True only while the 24-hour window opened by `message` is still open.
export function insideWindow(message, nowSeconds) {
  const ts = Number(message?.timestamp);
  if (!Number.isFinite(ts) || ts <= 0) return false;
  const age = nowSeconds - ts;
  return age >= -300 && age < WINDOW_SECONDS;
}

// What to do with one inbound message: { kind: 'ai' | 'canned' | 'skip' }.
export function decide(message, nowSeconds) {
  if (!message || !/^\d{6,15}$/.test(String(message.from || ''))) return { kind: 'skip', why: 'no sender' };
  if (!insideWindow(message, nowSeconds)) return { kind: 'skip', why: 'outside 24h window' };
  if (message.type === 'text') {
    const text = String(message.text?.body || '').trim();
    return text ? { kind: 'ai', text: text.slice(0, MAX_IN_CHARS) } : { kind: 'skip', why: 'empty' };
  }
  // A reaction, or a system/unsupported notice, isn't the person asking something.
  if (['reaction', 'system', 'unsupported', 'ephemeral', 'request_welcome'].includes(message.type)) {
    return { kind: 'skip', why: message.type };
  }
  return { kind: 'canned', text: NOT_TEXT_REPLY };
}

// WhatsApp gives "919392175599"; the app stores "+919392175599" or, on a few
// older rows, a bare 10-digit Indian number.
export function phoneCandidates(waId) {
  const d = String(waId || '').replace(/\D/g, '');
  if (!d) return [];
  const list = [`+${d}`];
  if (d.length === 12 && d.startsWith('91')) list.push(d.slice(2));
  return list;
}

// Message ids already answered by this warm instance (Meta can redeliver).
const seen = new Map();
export function firstTime(id) {
  if (!id) return true;
  if (seen.has(id)) return false;
  seen.set(id, Date.now());
  if (seen.size > 500) seen.delete(seen.keys().next().value);
  return true;
}
export function _resetSeen() { seen.clear(); }

// --- the person's data ---------------------------------------------------------

const enc = encodeURIComponent;
const quoted = (s) => `"${String(s).replace(/"/g, '')}"`;

export async function loadProfile(waId, rest) {
  const phones = phoneCandidates(waId);
  if (!phones.length) return null;
  const users = await rest(`users?select=id,full_name,role,fitness_goal,weight_kg,height_cm,age&phone=in.(${phones.map(quoted).map(enc).join(',')})&limit=1`);
  const user = Array.isArray(users) ? users[0] : null;
  if (!user?.id) return null;
  const id = enc(user.id);
  const [clients, training, logs, plans] = await Promise.all([
    rest(`clients?user_id=eq.${id}&select=fitness_goal,weight_kg,height_cm,age,sex,program,primary_concern,total_sessions&limit=1`),
    rest(`client_training_profiles?user_id=eq.${id}&select=experience_level,injuries,equipment&limit=1`),
    rest(`workout_logs?user_id=eq.${id}&select=log_date,exercise_name,set_number,reps,weight_kg,set_type&order=log_date.desc,created_at.desc&limit=200`),
    rest(`workout_plans?user_id=eq.${id}&select=plan_name,exercises,is_assigned,created_at&order=created_at.desc&limit=2`),
  ]);
  return {
    user,
    client: Array.isArray(clients) ? clients[0] || null : null,
    training: Array.isArray(training) ? training[0] || null : null,
    logs: Array.isArray(logs) ? logs : [],
    plans: Array.isArray(plans) ? plans : [],
  };
}

// Recent workouts → a few short lines, newest first:
// "2026-12-27: Bench Press 3 sets (best 40 kg x 8), Lat Pulldown 3 sets"
export function summariseLogs(logs, maxDays = 5) {
  const days = new Map();
  for (const r of logs || []) {
    if (!r?.log_date || !r.exercise_name) continue;
    if (!days.has(r.log_date)) {
      if (days.size >= maxDays) continue;
      days.set(r.log_date, new Map());
    }
    const ex = days.get(r.log_date);
    const e = ex.get(r.exercise_name) || { sets: 0, best: null };
    e.sets += 1;
    const w = Number(r.weight_kg) || 0;
    if (!e.best || w > e.best.w) e.best = { w, reps: r.reps };
    ex.set(r.exercise_name, e);
  }
  return [...days.entries()].map(([date, ex]) => `${date}: ` + [...ex.entries()].slice(0, 8).map(([name, e]) =>
    `${name} ${e.sets} set${e.sets === 1 ? '' : 's'}${e.best?.w ? ` (best ${e.best.w} kg x ${e.best.reps ?? '?'})` : ''}`
  ).join(', '));
}

export function summarisePlan(plan) {
  if (!plan) return '';
  const list = Array.isArray(plan.exercises) ? plan.exercises : [];
  const names = list.map(e => (typeof e === 'string' ? e : e?.name || e?.exercise_name)).filter(Boolean).slice(0, 10);
  return `${plan.plan_name || 'Plan'}${names.length ? `: ${names.join(', ')}` : ''}`;
}

export function buildMessages(text, profile, profileName) {
  const system = [
    'You are the Fit Engineers AI coach on WhatsApp, helping Indian and NRI people with fat loss, muscle gain and training.',
    'Reply in the SAME language and script the person wrote in (English, Hindi, Telugu, Hinglish, etc.).',
    'Keep it short like a WhatsApp message: at most 5 short lines, plain text, no markdown headings or tables. One emoji at most.',
    'Be practical and science-based. Use their data below when it helps; never invent workouts or numbers they did not log.',
    'Do not diagnose or treat medical conditions; for pain, injury or a medical question, tell them to see a doctor or physio and to tell their coach.',
    'Do not give exact calorie or diet plans; give general food guidance only (protein in every meal, Indian food swaps).',
    'If they ask for something you cannot do, say their coach can help in the Fit Engineers app.',
  ];
  const facts = [];
  if (profile?.user) {
    const u = profile.user;
    const c = profile.client || {};
    const t = profile.training || {};
    facts.push(`Name: ${u.full_name || profileName || 'unknown'}`);
    const goal = c.fitness_goal || u.fitness_goal;
    if (goal) facts.push(`Goal: ${goal}`);
    const age = c.age || u.age; const h = c.height_cm || u.height_cm; const w = c.weight_kg || u.weight_kg;
    if (age || h || w) facts.push(`Body: ${[age && `${age} y`, c.sex, h && `${h} cm`, w && `${w} kg`].filter(Boolean).join(', ')}`);
    if (t.experience_level) facts.push(`Level: ${t.experience_level}`);
    if (t.injuries) facts.push(`Injuries/limits: ${String(t.injuries).slice(0, 200)}`);
    if (t.equipment) facts.push(`Trains with: ${String(t.equipment).slice(0, 120)}`);
    const plan = summarisePlan(profile.plans?.[0]);
    if (plan) facts.push(`Current plan: ${plan}`);
    const recent = summariseLogs(profile.logs);
    facts.push(recent.length ? `Recent workouts:\n${recent.join('\n')}` : 'Recent workouts: none logged yet.');
  } else {
    facts.push(`This number is not linked to a Fit Engineers account${profileName ? ` (WhatsApp name: ${profileName})` : ''}.`);
    facts.push('Help them anyway; when it fits, mention they can get a free plan in the Fit Engineers app (fitengineerss.com).');
  }
  return [
    { role: 'system', content: `${system.join('\n')}\n\nAbout this person:\n${facts.join('\n')}` },
    { role: 'user', content: text },
  ];
}

export function cleanReply(content) {
  if (typeof content !== 'string') return '';
  const text = content.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/\*\*(.+?)\*\*/g, '*$1*').trim();
  return text.length > MAX_OUT_CHARS ? `${text.slice(0, MAX_OUT_CHARS - 1).trimEnd()}…` : text;
}

export async function askCoach(messages, { apiKey, fetchImpl }) {
  if (!apiKey) return '';
  for (const model of CHAT_MODELS) {
    try {
      const resp = await fetchImpl(GROQ_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, messages, temperature: 0.5, max_tokens: 700 }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok) {
        console.warn('whatsapp-bot: Groq', model, resp.status, data?.error?.code || '');
        continue;
      }
      const reply = cleanReply(data?.choices?.[0]?.message?.content);
      if (reply) return reply;
    } catch (err) {
      console.warn('whatsapp-bot: Groq call failed', model, err?.message || err);
    }
  }
  return '';
}

// --- sending (the only place anything goes out) --------------------------------

// Sends `text` back to the sender of `inbound`, and only while the 24-hour
// window that `inbound` opened is still open. Always a plain text message.
export async function replyTo(inbound, text, { env, fetchImpl, nowSeconds }) {
  if (!insideWindow(inbound, nowSeconds)) return { sent: false, why: 'outside 24h window' };
  const to = String(inbound?.from || '');
  if (!/^\d{6,15}$/.test(to) || !text) return { sent: false, why: 'bad input' };
  const body = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'text',
    text: { body: String(text).slice(0, MAX_OUT_CHARS), preview_url: false },
  };
  if (inbound.id) body.context = { message_id: inbound.id };
  const resp = await fetchImpl(`https://graph.facebook.com/${GRAPH_VERSION}/${enc(env.WHATSAPP_PHONE_NUMBER_ID)}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    const data = await resp.json().catch(() => null);
    console.error('whatsapp-bot: send failed', resp.status, data?.error?.code || '', data?.error?.message || '');
    return { sent: false, why: `graph ${resp.status}` };
  }
  return { sent: true };
}

// --- handler -------------------------------------------------------------------

export function missingEnv(env) {
  return ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_APP_SECRET',
    'GROQ_API_KEY', 'SUPABASE_SERVICE_ROLE_KEY'].filter(k => !env[k]);
}

export async function whatsappWebhook(req, res, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const now = deps.nowSeconds ?? Math.floor(Date.now() / 1000);

  // Meta's one-time check when the Callback URL is saved.
  if (req.method === 'GET') {
    const q = req.query || {};
    if (env.WHATSAPP_VERIFY_TOKEN && q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === env.WHATSAPP_VERIFY_TOKEN) {
      res.setHeader('Content-Type', 'text/plain');
      return res.status(200).send(String(q['hub.challenge'] ?? ''));
    }
    return res.status(403).send('Forbidden');
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const missing = missingEnv(env);
  if (missing.length) {
    console.error('whatsapp-bot: not configured, missing', missing.join(', '));
    return res.status(503).json({ error: 'Not configured' });
  }

  const raw = deps.rawBody ?? await readRawBody(req);
  if (!validSignature(raw, req.headers?.['x-hub-signature-256'], env.WHATSAPP_APP_SECRET)) {
    return res.status(401).json({ error: 'Bad signature' });
  }
  let payload;
  try { payload = JSON.parse(raw.toString('utf8')); } catch { return res.status(400).json({ error: 'Bad JSON' }); }

  const supabaseUrl = env.VITE_SUPABASE_URL || 'https://ccevszxzxtwwvreittdm.supabase.co';
  const rest = async (path) => {
    const r = await fetchImpl(`${supabaseUrl}/rest/v1/${path}`, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
    });
    if (!r.ok) { console.warn('whatsapp-bot: read failed', path.split('?')[0], r.status); return []; }
    return r.json().catch(() => []);
  };

  const results = [];
  for (const msg of inboundMessages(payload, env.WHATSAPP_PHONE_NUMBER_ID).slice(0, MAX_MESSAGES_PER_WEBHOOK)) {
    const what = decide(msg, now);
    if (what.kind === 'skip' || !firstTime(msg.id)) { results.push({ id: msg.id, sent: false }); continue; }
    let text = what.text;
    if (what.kind === 'ai') {
      let profile = null;
      try { profile = await loadProfile(msg.from, rest); } catch (err) { console.warn('whatsapp-bot: profile', err?.message || err); }
      text = await askCoach(buildMessages(what.text, profile, msg.profileName), { apiKey: env.GROQ_API_KEY, fetchImpl }) || FALLBACK_REPLY;
    }
    try {
      results.push({ id: msg.id, ...(await replyTo(msg, text, { env, fetchImpl, nowSeconds: now })) });
    } catch (err) {
      console.error('whatsapp-bot: send error', err?.message || err);
      results.push({ id: msg.id, sent: false });
    }
  }
  // Always 200 once the signature checks out, so Meta doesn't redeliver (a
  // redelivery would only be skipped anyway).
  return res.status(200).json({ received: true, replies: results.filter(r => r.sent).length });
}
