// Meal check: the photo is read and dropped (never written anywhere), only
// numbers reach meal_checks, and a coach can only see / open / clear rows
// addressed to them.
import { describe, it, expect, beforeEach } from 'vitest';
import { mealCheckOp, analyseMeal, purgeFilter, VISION_ATTEMPTS, buildPrompt, parseModelJson } from './_mealCheck.js';

const IMG = 'data:image/jpeg;base64,' + 'A'.repeat(400);
const CLIENT = '11111111-1111-4111-8111-111111111111';
const COACH = '22222222-2222-4222-8222-222222222222';
const ROW_ID = '33333333-3333-4333-8333-333333333333';

let gets, writes, clientRows, mealRows;
const rest = {
  async get(path) {
    gets.push(path);
    if (path.startsWith('clients?')) return clientRows;
    if (path.startsWith('meal_checks?')) return mealRows;
    if (path.startsWith('users?')) return [{ full_name: 'Rahul Coach' }];
    return [];
  },
  async write(path, method, body) { writes.push({ path, method, body }); },
};

const groqReply = (content, status = 200) => async () => ({
  ok: status < 300,
  status,
  json: async () => (status < 300
    ? { choices: [{ message: { content: JSON.stringify(content) } }], usage: { total_tokens: 1800 } }
    : { error: { code: 'x', message: 'nope' } }),
});

const PLATE = {
  items: [
    { name: 'Rice', amount: '1 cup', kcal: 205, protein: 4, carbs: 45, fat: 0 },
    { name: 'Dal', amount: '1 bowl', kcal: 180, protein: 9, carbs: 24, fat: 5 },
  ],
  tip: 'Add curd for protein.',
};

beforeEach(() => {
  gets = []; writes = [];
  clientRows = [{ coach_id: COACH }];
  mealRows = [];
});

describe('analyse', () => {
  it('returns cleaned items and never writes anything', async () => {
    const r = await mealCheckOp({ rest, callerId: CLIENT, apiKey: 'k', body: { op: 'analyse', image: IMG }, fetchImpl: groqReply(PLATE) });
    expect(r.status).toBe(200);
    expect(r.body.items).toHaveLength(2);
    expect(r.body.tip).toBe('Add curd for protein.');
    expect(writes).toHaveLength(0);
    expect(gets).toHaveLength(0);
  });

  it('rejects something that is not an image', async () => {
    const r = await analyseMeal({ apiKey: 'k', image: 'https://evil.example/x.jpg', fetchImpl: groqReply(PLATE) });
    expect(r.status).toBe(400);
  });

  it('says busy on the free-plan limit without trying another model', async () => {
    let calls = 0;
    const r = await analyseMeal({ apiKey: 'k', image: IMG, fetchImpl: async (...a) => { calls++; return groqReply({}, 429)(...a); } });
    expect(r.status).toBe(429);
    expect(calls).toBe(1);
  });

  it('uses Qwen 3.8 with thinking off, and retries without that if Groq rejects it', async () => {
    const sent = [];
    const r = await analyseMeal({
      apiKey: 'k', image: IMG,
      fetchImpl: async (url, opts) => {
        const body = JSON.parse(opts.body);
        sent.push(body);
        return sent.length === 1 ? groqReply({}, 400)() : groqReply(PLATE)();
      },
    });
    expect(r.status).toBe(200);
    expect(sent.map(b => b.model)).toEqual(VISION_ATTEMPTS.map(a => a.model));
    expect(sent[0].reasoning_effort).toBe('none');
    expect(sent[1].reasoning_effort).toBeUndefined();
    expect(sent[0].messages[0].content[1]).toEqual({ type: 'image_url', image_url: { url: IMG } });
  });

  it('reads JSON wrapped in a think block or extra text', () => {
    expect(parseModelJson('<think>plate…{x}</think>\nHere: {"items":[],"tip":"a"} ok')).toEqual({ items: [], tip: 'a' });
    expect(parseModelJson('nope')).toBeNull();
  });

  it('422 when no food is found', async () => {
    const r = await analyseMeal({ apiKey: 'k', image: IMG, fetchImpl: groqReply({ items: [], tip: '' }) });
    expect(r.status).toBe(422);
  });

  it('puts the goal and note in the prompt', () => {
    const p = buildPrompt('Lose Weight', 'made with ghee');
    expect(p).toMatch(/fat loss/);
    expect(p).toMatch(/made with ghee/);
  });
});

describe('send', () => {
  const body = {
    op: 'send', mealLabel: 'Lunch', oil: 'lots', tip: 'tip',
    items: [{ name: 'Rice', amount: '1 cup', kcal: 999 }],
    totals: { kcal: 620, protein: 32, carbs: 78, fat: 18 },
    image: IMG,
  };

  it('stores numbers + names for the client\'s own coach, never the photo', async () => {
    const r = await mealCheckOp({ rest, callerId: CLIENT, body });
    expect(r.status).toBe(200);
    const insert = writes.find(w => w.method === 'POST');
    expect(insert.path).toBe('meal_checks');
    expect(insert.body).toMatchObject({ client_id: CLIENT, coach_id: COACH, kcal: 620, protein_g: 32, oil: 'lots', meal_label: 'Lunch' });
    expect(insert.body.items).toEqual([{ name: 'Rice', amount: '1 cup' }]);
    expect(JSON.stringify(insert.body)).not.toMatch(/base64/);
  });

  it('409 without a coach', async () => {
    clientRows = [{ coach_id: null }];
    const r = await mealCheckOp({ rest, callerId: CLIENT, body });
    expect(r.status).toBe(409);
    expect(writes.some(w => w.method === 'POST')).toBe(false);
  });

  it('purges expired rows first', async () => {
    await mealCheckOp({ rest, callerId: CLIENT, body });
    expect(writes[0]).toMatchObject({ method: 'DELETE' });
    expect(writes[0].path).toMatch(/^meal_checks\?or=\(and\(review\.is\.null,created_at\.lt\./);
  });
});

describe('coach ops', () => {
  it('list only reads the caller\'s rows', async () => {
    mealRows = [{ id: ROW_ID, client_id: CLIENT, meal_label: 'Lunch', items: [], kcal: 620, protein_g: 32, carbs_g: 78, fat_g: 18, oil: 'normal', tip: null, created_at: 'x', opened_at: null }];
    const r = await mealCheckOp({ rest, callerId: COACH, body: { op: 'list' } });
    expect(gets[0]).toContain(`coach_id=eq.${COACH}`);
    expect(gets[0]).toContain('review=is.null');
    expect(r.body.mealChecks[0]).toMatchObject({ id: ROW_ID, clientId: CLIENT, totals: { kcal: 620, protein: 32 } });
  });

  it('open stamps opened_at once, scoped to the coach', async () => {
    await mealCheckOp({ rest, callerId: COACH, body: { op: 'open', ids: [ROW_ID, 'not-a-uuid'] }, now: Date.parse('2026-12-06T08:00:00Z') });
    const patch = writes.find(w => w.method === 'PATCH');
    expect(patch.path).toBe(`meal_checks?coach_id=eq.${COACH}&id=in.(${ROW_ID})&opened_at=is.null`);
    expect(patch.body.opened_at).toBe('2026-12-06T08:00:00.000Z');
  });

  it('clear deletes only the coach\'s unreviewed rows', async () => {
    await mealCheckOp({ rest, callerId: COACH, body: { op: 'clear', ids: [ROW_ID] } });
    const del = writes.filter(w => w.method === 'DELETE').pop();
    expect(del.path).toBe(`meal_checks?coach_id=eq.${COACH}&id=in.(${ROW_ID})&review=is.null`);
  });

  it('review writes the reply onto the coach\'s rows', async () => {
    const r = await mealCheckOp({ rest, callerId: COACH, body: { op: 'review', ids: [ROW_ID], text: '  Add more protein  ' }, now: Date.parse('2026-12-06T08:00:00Z') });
    expect(r.status).toBe(200);
    const patch = writes.find(w => w.method === 'PATCH');
    expect(patch.path).toBe(`meal_checks?coach_id=eq.${COACH}&id=in.(${ROW_ID})`);
    expect(patch.body).toEqual({ review: 'Add more protein', reviewed_at: '2026-12-06T08:00:00.000Z' });
  });

  it('review needs text', async () => {
    const r = await mealCheckOp({ rest, callerId: COACH, body: { op: 'review', ids: [ROW_ID], text: ' ' } });
    expect(r.status).toBe(400);
    expect(writes.some(w => w.method === 'PATCH')).toBe(false);
  });
});

describe('client reviews', () => {
  it('mine reads only the caller\'s reviewed rows, with the coach name', async () => {
    mealRows = [{ id: ROW_ID, client_id: CLIENT, coach_id: COACH, meal_label: 'Lunch', items: [], kcal: 620, protein_g: 32, carbs_g: 78, fat_g: 18, oil: 'normal', tip: null, created_at: 'x', opened_at: 'y', review: 'Good plate', reviewed_at: 'z' }];
    const r = await mealCheckOp({ rest, callerId: CLIENT, body: { op: 'mine' } });
    expect(gets[0]).toContain(`client_id=eq.${CLIENT}`);
    expect(gets[0]).toContain('review=not.is.null');
    expect(r.body.coachName).toBe('Rahul Coach');
    expect(r.body.reviews[0]).toMatchObject({ id: ROW_ID, review: 'Good plate', reviewedAt: 'z' });
  });

  it('seen deletes only the caller\'s reviewed rows', async () => {
    await mealCheckOp({ rest, callerId: CLIENT, body: { op: 'seen', ids: [ROW_ID] } });
    const del = writes.filter(w => w.method === 'DELETE').pop();
    expect(del.path).toBe(`meal_checks?client_id=eq.${CLIENT}&id=in.(${ROW_ID})&review=not.is.null`);
  });
});

it('purge window: 24 h unopened, 1 h after opening, 24 h after a review', () => {
  const f = purgeFilter(Date.parse('2026-12-06T12:00:00Z'));
  expect(decodeURIComponent(f)).toBe(
    'or=(and(review.is.null,created_at.lt.2026-12-05T12:00:00.000Z),and(review.is.null,opened_at.lt.2026-12-06T11:00:00.000Z),reviewed_at.lt.2026-12-05T12:00:00.000Z)'
  );
});
