// WhatsApp AI coach: reply-only. It answers a person only inside the 24-hour
// window their own message opened, only to that person, only as plain text.
import { describe, it, expect, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import {
  validSignature, inboundMessages, insideWindow, decide, phoneCandidates, summariseLogs,
  buildMessages, cleanReply, replyTo, whatsappWebhook, _resetSeen, NOT_TEXT_REPLY, FALLBACK_REPLY,
  WINDOW_SECONDS, CHAT_MODELS,
} from './_whatsappBot.js';

const NOW = 1_800_000_000;
const SECRET = 'app-secret';
const ENV = {
  WHATSAPP_ACCESS_TOKEN: 'tok',
  WHATSAPP_PHONE_NUMBER_ID: '1467233296483075',
  WHATSAPP_VERIFY_TOKEN: 'verify-me',
  WHATSAPP_APP_SECRET: SECRET,
  GROQ_API_KEY: 'groq',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
  VITE_SUPABASE_URL: 'https://db.test',
};
const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', SECRET).update(raw).digest('hex');

const textMsg = (over = {}) => ({ from: '919392175599', id: 'wamid.1', timestamp: String(NOW - 10), type: 'text', text: { body: 'What should I train today?' }, ...over });
const payloadWith = (messages, phoneId = ENV.WHATSAPP_PHONE_NUMBER_ID) => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field: 'messages', value: {
    metadata: { phone_number_id: phoneId },
    contacts: [{ wa_id: '919392175599', profile: { name: 'Subodh' } }],
    messages,
  } }] }],
});

function mockRes() {
  return {
    statusCode: 0, body: undefined, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; },
  };
}

let calls;
function fakeFetch({ users = [{ id: 'u1', full_name: 'Subodh', fitness_goal: 'Fat Loss' }], groqOk = true, graphOk = true } = {}) {
  return async (url, opts = {}) => {
    calls.push({ url, opts });
    const ok = (data) => ({ ok: true, status: 200, json: async () => data });
    if (url.startsWith('https://db.test/rest/v1/users')) return ok(users);
    if (url.startsWith('https://db.test/rest/v1/workout_logs')) return ok([{ log_date: '2026-12-27', exercise_name: 'Squat', set_number: 1, reps: 8, weight_kg: 60 }]);
    if (url.startsWith('https://db.test/')) return ok([]);
    if (url.includes('api.groq.com')) {
      return groqOk ? ok({ choices: [{ message: { content: 'Do legs today 💪' } }] })
        : { ok: false, status: 429, json: async () => ({ error: { code: 'rate_limit' } }) };
    }
    if (url.includes('graph.facebook.com')) {
      return graphOk ? ok({ messages: [{ id: 'out' }] }) : { ok: false, status: 400, json: async () => ({ error: { code: 131047 } }) };
    }
    throw new Error('unexpected ' + url);
  };
}
const sends = () => calls.filter(c => c.url.includes('graph.facebook.com'));

async function post(payload, { headers, fetchOpts, env = ENV } = {}) {
  const raw = Buffer.from(JSON.stringify(payload));
  const res = mockRes();
  await whatsappWebhook(
    { method: 'POST', query: { source: 'whatsapp' }, headers: headers || { 'x-hub-signature-256': sign(raw) } },
    res,
    { env, fetchImpl: fakeFetch(fetchOpts), nowSeconds: NOW, rawBody: raw },
  );
  return res;
}

beforeEach(() => { calls = []; _resetSeen(); });

describe('signature', () => {
  it('accepts Meta\'s HMAC of the raw body and rejects anything else', () => {
    const raw = Buffer.from('{"a":"ü"}');
    expect(validSignature(raw, sign(raw), SECRET)).toBe(true);
    expect(validSignature(raw, sign(Buffer.from('{"a":"x"}')), SECRET)).toBe(false);
    expect(validSignature(raw, undefined, SECRET)).toBe(false);
    expect(validSignature(raw, sign(raw), '')).toBe(false);
  });
});

describe('24-hour window', () => {
  it('is open only for a message from the last 24 hours', () => {
    expect(insideWindow({ timestamp: NOW - 60 }, NOW)).toBe(true);
    expect(insideWindow({ timestamp: NOW - WINDOW_SECONDS + 1 }, NOW)).toBe(true);
    expect(insideWindow({ timestamp: NOW - WINDOW_SECONDS }, NOW)).toBe(false);
    expect(insideWindow({ timestamp: undefined }, NOW)).toBe(false);
    expect(insideWindow({ timestamp: NOW + 3600 }, NOW)).toBe(false);
  });

  it('replyTo refuses to send outside the window and never sends a template', async () => {
    const fetchImpl = fakeFetch();
    const late = await replyTo(textMsg({ timestamp: String(NOW - WINDOW_SECONDS - 5) }), 'hi', { env: ENV, fetchImpl, nowSeconds: NOW });
    expect(late.sent).toBe(false);
    expect(sends()).toHaveLength(0);

    const ok = await replyTo(textMsg(), 'hi', { env: ENV, fetchImpl, nowSeconds: NOW });
    expect(ok.sent).toBe(true);
    const body = JSON.parse(sends()[0].opts.body);
    expect(body.type).toBe('text');
    expect(body.template).toBeUndefined();
    expect(body.to).toBe('919392175599');
    expect(body.context).toEqual({ message_id: 'wamid.1' });
  });
});

describe('reading the webhook', () => {
  it('keeps only messages for our number and skips status updates', () => {
    expect(inboundMessages(payloadWith([textMsg()]), ENV.WHATSAPP_PHONE_NUMBER_ID)).toHaveLength(1);
    expect(inboundMessages(payloadWith([textMsg()], '999'), ENV.WHATSAPP_PHONE_NUMBER_ID)).toHaveLength(0);
    const statusOnly = { entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: ENV.WHATSAPP_PHONE_NUMBER_ID }, statuses: [{ status: 'read' }] } }] }] };
    expect(inboundMessages(statusOnly, ENV.WHATSAPP_PHONE_NUMBER_ID)).toHaveLength(0);
    expect(inboundMessages(payloadWith([textMsg()]), ENV.WHATSAPP_PHONE_NUMBER_ID)[0].profileName).toBe('Subodh');
  });

  it('answers text with AI, other media with a short note, and ignores reactions', () => {
    expect(decide(textMsg(), NOW).kind).toBe('ai');
    expect(decide(textMsg({ type: 'image', text: undefined }), NOW)).toEqual({ kind: 'canned', text: NOT_TEXT_REPLY });
    expect(decide(textMsg({ type: 'reaction' }), NOW).kind).toBe('skip');
    expect(decide(textMsg({ text: { body: '   ' } }), NOW).kind).toBe('skip');
  });

  it('matches the stored phone shapes', () => {
    expect(phoneCandidates('919392175599')).toEqual(['+919392175599', '9392175599']);
    expect(phoneCandidates('14155550123')).toEqual(['+14155550123']);
  });
});

describe('prompt', () => {
  it('summarises recent workouts by day', () => {
    const lines = summariseLogs([
      { log_date: '2026-12-27', exercise_name: 'Squat', reps: 8, weight_kg: 60 },
      { log_date: '2026-12-27', exercise_name: 'Squat', reps: 6, weight_kg: 70 },
      { log_date: '2026-12-25', exercise_name: 'Plank', reps: null, weight_kg: null },
    ]);
    expect(lines).toEqual(['2026-12-27: Squat 2 sets (best 70 kg x 6)', '2026-12-25: Plank 1 set']);
  });

  it('asks for a reply in the person\'s own language and uses their data', () => {
    const [system, user] = buildMessages('ఈరోజు ఏం చేయాలి?', { user: { full_name: 'Ravi', fitness_goal: 'Fat Loss' }, logs: [], plans: [] }, '');
    expect(system.content).toMatch(/SAME language/);
    expect(system.content).toMatch(/Name: Ravi/);
    expect(system.content).toMatch(/Goal: Fat Loss/);
    expect(user.content).toBe('ఈరోజు ఏం చేయాలి?');
    const [unknown] = buildMessages('hi', null, 'Asha');
    expect(unknown.content).toMatch(/not linked/);
  });

  it('strips thinking and caps length', () => {
    expect(cleanReply('<think>x</think> **Hi**')).toBe('*Hi*');
    expect(cleanReply('a'.repeat(5000)).length).toBeLessThanOrEqual(1200);
  });
});

describe('webhook handler', () => {
  it('passes Meta\'s verify check only with the right token', async () => {
    const res = mockRes();
    await whatsappWebhook({ method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'verify-me', 'hub.challenge': '42' } }, res, { env: ENV });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('42');
    const bad = mockRes();
    await whatsappWebhook({ method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'nope', 'hub.challenge': '42' } }, bad, { env: ENV });
    expect(bad.statusCode).toBe(403);
  });

  it('rejects an unsigned POST and sends nothing', async () => {
    const res = await post(payloadWith([textMsg()]), { headers: {} });
    expect(res.statusCode).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('refuses to run without its env vars', async () => {
    const res = await post(payloadWith([textMsg()]), { env: { ...ENV, WHATSAPP_ACCESS_TOKEN: '' } });
    expect(res.statusCode).toBe(503);
    expect(calls).toHaveLength(0);
  });

  it('replies once to a new text message with the AI\'s answer, using the sender\'s workouts', async () => {
    const res = await post(payloadWith([textMsg()]));
    expect(res.statusCode).toBe(200);
    expect(res.body.replies).toBe(1);
    const groq = calls.find(c => c.url.includes('api.groq.com'));
    expect(JSON.parse(groq.opts.body).messages[0].content).toMatch(/Squat 1 set \(best 60 kg x 8\)/);
    expect(JSON.parse(sends()[0].opts.body).text.body).toBe('Do legs today 💪');
    expect(calls.find(c => c.url.includes('/users?')).url).toContain(encodeURIComponent('"+919392175599"'));

    // Meta redelivers the same message: no second reply.
    calls = [];
    await post(payloadWith([textMsg()]));
    expect(sends()).toHaveLength(0);
  });

  it('never replies to a message older than 24 hours', async () => {
    const res = await post(payloadWith([textMsg({ id: 'old', timestamp: String(NOW - WINDOW_SECONDS - 60) })]));
    expect(res.statusCode).toBe(200);
    expect(calls).toHaveLength(0);
  });

  it('falls back to every model, then a polite note, when Groq fails', async () => {
    await post(payloadWith([textMsg({ id: 'g' })]), { fetchOpts: { groqOk: false } });
    expect(calls.filter(c => c.url.includes('api.groq.com'))).toHaveLength(CHAT_MODELS.length);
    expect(JSON.parse(sends()[0].opts.body).text.body).toBe(FALLBACK_REPLY);
  });

  it('does nothing for status-only webhooks', async () => {
    const res = await post({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: ENV.WHATSAPP_PHONE_NUMBER_ID }, statuses: [{ status: 'delivered' }] } }] }] });
    expect(res.statusCode).toBe(200);
    expect(calls).toHaveLength(0);
  });
});
