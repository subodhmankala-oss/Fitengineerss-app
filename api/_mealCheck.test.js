// Meal check: the photo is read and dropped (never written anywhere), only
// numbers reach meal_checks, and a coach can only see / open / clear rows
// addressed to them.
import { describe, it, expect, beforeEach } from 'vitest';
import { mealCheckOp, analyseMeal, purgeFilter, SCANS_PER_DAY, scanDay, buildInbox, VISION_ATTEMPTS, buildPrompt, parseModelJson } from './_mealCheck.js';

const IMG = 'data:image/jpeg;base64,' + 'A'.repeat(400);
const CLIENT = '11111111-1111-4111-8111-111111111111';
const COACH = '22222222-2222-4222-8222-222222222222';
const ROW_ID = '33333333-3333-4333-8333-333333333333';

let gets, writes, clientRows, mealRows, msgRows;
const rest = {
  async get(path) {
    gets.push(path);
    if (path.startsWith('clients?')) return clientRows;
    if (path.startsWith('meal_checks?')) return mealRows;
    if (path.startsWith('meal_messages?')) return msgRows;
    if (path.startsWith('users?')) return [{ id: CLIENT, full_name: 'Rahul Coach' }];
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
  msgRows = [];
});

describe('analyse', () => {
  it('returns cleaned items and never writes anything', async () => {
    const r = await mealCheckOp({ rest, callerId: CLIENT, apiKey: 'k', body: { op: 'analyse', image: IMG }, fetchImpl: groqReply(PLATE) });
    expect(r.status).toBe(200);
    expect(r.body.items).toHaveLength(2);
    expect(r.body.tip).toBe('Add curd for protein.');
    // Only the scan count is touched — never the photo.
    expect(writes).toEqual([{ path: 'rpc/meal_scan_bump', method: 'POST', body: { p_user: CLIENT, p_day: expect.any(String) } }]);
    expect(gets.every(g => g.startsWith('meal_scan_counts?'))).toBe(true);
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

// 2026-12-07 10:00 IST = 04:30 UTC; the day started 2026-12-06 18:30 UTC.
const NOW = Date.parse('2026-12-07T04:30:00Z');
const DAY = encodeURIComponent('2026-12-06T18:30:00.000Z');

describe('edit (client fixes a sent meal)', () => {
  const body = {
    op: 'edit', mealId: ROW_ID, mealLabel: 'Breakfast', oil: 'normal',
    items: [{ name: 'Omelette', key: 'omelette', count: 6, amount: '6 eggs', kcal: 456, protein: 36, carbs: 6, fat: 48 }],
    totals: { kcal: 456, protein: 36, carbs: 6, fat: 48 },
  };

  it('updates the client\'s own meal from today and marks it edited', async () => {
    mealRows = [{ id: ROW_ID }];
    const r = await mealCheckOp({ rest, callerId: CLIENT, body, now: NOW });
    expect(r.body).toEqual({ edited: true });
    expect(gets.find(g => g.startsWith('meal_checks?'))).toContain(`client_id=eq.${CLIENT}`);
    expect(gets.find(g => g.startsWith('meal_checks?'))).toContain(`created_at=gte.${DAY}`);
    const patch = writes.find(w => w.method === 'PATCH');
    expect(patch.path).toBe(`meal_checks?id=eq.${ROW_ID}&client_id=eq.${CLIENT}`);
    expect(patch.body).toMatchObject({ protein_g: 36, kcal: 456, meal_label: 'Breakfast', edited_at: new Date(NOW).toISOString() });
    expect(patch.body.items[0]).toMatchObject({ name: 'Omelette', key: 'omelette', count: 6, amount: '6 eggs', protein: 36 });
  });

  it('the coach can\'t edit: not their meal as client → 404, nothing written', async () => {
    mealRows = [];
    const r = await mealCheckOp({ rest, callerId: COACH, body, now: NOW });
    expect(r.status).toBe(404);
    expect(writes).toEqual([]);
  });

  it('needs a meal id and food', async () => {
    expect((await mealCheckOp({ rest, callerId: CLIENT, body: { ...body, mealId: 'x' }, now: NOW })).status).toBe(400);
    expect((await mealCheckOp({ rest, callerId: CLIENT, body: { ...body, items: [] }, now: NOW })).status).toBe(400);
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
    const r = await mealCheckOp({ rest, callerId: CLIENT, body, now: NOW });
    expect(r.body).toMatchObject({ sent: true, to: 'coach', photo: false });
    expect(r.body.mealId).toMatch(/^[0-9a-f-]{36}$/);
    const insert = writes.find(w => w.method === 'POST');
    expect(insert.path).toBe('meal_checks');
    expect(insert.body).toMatchObject({ client_id: CLIENT, coach_id: COACH, kcal: 620, protein_g: 32, oil: 'lots', meal_label: 'Lunch' });
    expect(insert.body.items).toEqual([{ name: 'Rice', amount: '1 cup' }]);
    expect(JSON.stringify(insert.body)).not.toMatch(/base64/);
  });

  it('keeps the plate photo for today, linked to the meal', async () => {
    const r = await mealCheckOp({ rest, callerId: CLIENT, body: { ...body, photo: IMG }, now: NOW });
    expect(r.body.photo).toBe(true);
    const meal = writes.find(w => w.path === 'meal_checks' && w.method === 'POST');
    const photo = writes.find(w => w.path === 'meal_photos');
    expect(photo.body).toEqual({ meal_id: meal.body.id, data: IMG });
    expect(JSON.stringify(meal.body)).not.toMatch(/base64/);
  });

  it('ignores a photo that is not an image', async () => {
    const r = await mealCheckOp({ rest, callerId: CLIENT, body: { ...body, photo: 'https://evil.example/x.jpg' }, now: NOW });
    expect(r.body.photo).toBe(false);
    expect(writes.find(w => w.path === 'meal_photos')).toBeUndefined();
  });

  it('goes to the team when the client has no coach', async () => {
    clientRows = [{ coach_id: null }];
    const r = await mealCheckOp({ rest, callerId: CLIENT, body, now: NOW });
    expect(r.body.to).toBe('team');
    expect(writes.find(w => w.method === 'POST').body.coach_id).toBeNull();
  });

  it('wipes yesterday from both tables first', async () => {
    await mealCheckOp({ rest, callerId: CLIENT, body, now: NOW });
    expect(writes[0]).toEqual({ path: `meal_checks?created_at=lt.${DAY}`, method: 'DELETE', body: undefined });
    expect(writes[1]).toEqual({ path: `meal_messages?created_at=lt.${DAY}`, method: 'DELETE', body: undefined });
  });
});

describe('thread + say', () => {
  it('client reads their thread with their coach and marks the coach\'s messages read', async () => {
    mealRows = [{ id: ROW_ID, client_id: CLIENT, coach_id: COACH, meal_label: 'Lunch', items: [], kcal: 620, protein_g: 32, carbs_g: 78, fat_g: 18, oil: 'normal', created_at: 'x' }];
    msgRows = [{ id: 'm1', client_id: CLIENT, coach_id: COACH, sender: 'coach', body: 'Good plate', created_at: 'y', read_at: null }];
    const r = await mealCheckOp({ rest, callerId: CLIENT, body: { op: 'thread' }, now: NOW });
    expect(r.body).toMatchObject({ side: 'client', withTeam: false, otherName: 'Rahul Coach' });
    expect(r.body.meals[0].totals.kcal).toBe(620);
    expect(r.body.messages[0]).toMatchObject({ sender: 'coach', body: 'Good plate' });
    expect(gets.find(g => g.startsWith('meal_messages?'))).toContain(`client_id=eq.${CLIENT}&coach_id=eq.${COACH}&created_at=gte.${DAY}`);
    const read = writes.find(w => w.method === 'PATCH');
    expect(read.path).toBe(`meal_messages?client_id=eq.${CLIENT}&coach_id=eq.${COACH}&sender=neq.client&read_at=is.null`);
  });

  it('coach opens the client\'s thread; a stranger cannot', async () => {
    const r = await mealCheckOp({ rest, callerId: COACH, body: { op: 'thread', clientId: CLIENT }, now: NOW });
    expect(r.body.side).toBe('coach');
    expect(writes.some(w => w.method === 'PATCH' && w.path.startsWith('meal_checks?') && w.path.endsWith('opened_at=is.null'))).toBe(true);
    const other = '44444444-4444-4444-8444-444444444444';
    const denied = await mealCheckOp({ rest, callerId: other, body: { op: 'thread', clientId: CLIENT }, now: NOW });
    expect(denied.status).toBe(403);
  });

  it('super-admin answers as the team only for clients without a coach', async () => {
    const ADMIN = '55555555-5555-4555-8555-555555555555';
    const coached = await mealCheckOp({ rest, callerId: ADMIN, isSuperAdmin: true, body: { op: 'say', clientId: CLIENT, text: 'hi' }, now: NOW });
    expect(coached.status).toBe(403);
    clientRows = [{ coach_id: null }];
    const r = await mealCheckOp({ rest, callerId: ADMIN, isSuperAdmin: true, body: { op: 'say', clientId: CLIENT, text: '  Add curd  ' }, now: NOW });
    expect(r.body.message).toMatchObject({ sender: 'team', body: 'Add curd', team: true });
    const insert = writes.find(w => w.method === 'POST');
    expect(insert.body).toMatchObject({ client_id: CLIENT, coach_id: null, sender: 'team' });
  });

  it('say needs text', async () => {
    const r = await mealCheckOp({ rest, callerId: CLIENT, body: { op: 'say', text: '  ' }, now: NOW });
    expect(r.status).toBe(400);
  });
});

describe('list + unread', () => {
  it('coach list: today\'s unopened meals and unread client messages, with names', async () => {
    mealRows = [{ id: ROW_ID, client_id: CLIENT, coach_id: COACH, meal_label: 'Lunch', items: [], kcal: 620, protein_g: 32, carbs_g: 78, fat_g: 18, created_at: 'x' }];
    const r = await mealCheckOp({ rest, callerId: COACH, body: { op: 'list' }, now: NOW });
    const [meals, msgs] = gets.filter(g => g.startsWith('meal_'));
    expect(meals).toContain(`coach_id=eq.${COACH}&opened_at=is.null&created_at=gte.${DAY}`);
    expect(msgs).toContain('sender=eq.client&read_at=is.null');
    expect(r.body.names[CLIENT]).toBe('Rahul Coach');
  });

  it('super-admin list also covers team threads', async () => {
    await mealCheckOp({ rest, callerId: COACH, isSuperAdmin: true, body: { op: 'list' }, now: NOW });
    expect(gets.find(g => g.startsWith('meal_checks?'))).toContain(`or=(coach_id.eq.${COACH},coach_id.is.null)`);
  });

  it('unread counts the staff\'s unread messages today', async () => {
    msgRows = [
      { id: 'a', sender: 'coach', body: 'new', created_at: '2', read_at: null },
      { id: 'b', sender: 'coach', body: 'old', created_at: '1', read_at: 'z' },
    ];
    const r = await mealCheckOp({ rest, callerId: CLIENT, body: { op: 'unread' }, now: NOW });
    expect(r.body.count).toBe(1);
    expect(r.body.last.body).toBe('new');
  });

  it('old review op becomes a coach message', async () => {
    mealRows = [{ client_id: CLIENT }];
    await mealCheckOp({ rest, callerId: COACH, body: { op: 'review', ids: [ROW_ID], text: 'Less oil' }, now: NOW });
    expect(writes.find(w => w.method === 'POST')).toMatchObject({ path: 'meal_messages', body: { sender: 'coach', body: 'Less oil', coach_id: COACH } });
  });
});

it('purge filter: before today\'s 12 AM India time', () => {
  expect(purgeFilter(NOW)).toBe(`created_at=lt.${DAY}`);
  // 11:50 PM IST on the 7th still belongs to the 7th.
  expect(decodeURIComponent(purgeFilter(Date.parse('2026-12-07T18:20:00Z')))).toBe('created_at=lt.2026-12-06T18:30:00.000Z');
  // 12:05 AM IST on the 8th starts a new day.
  expect(decodeURIComponent(purgeFilter(Date.parse('2026-12-07T18:35:00Z')))).toBe('created_at=lt.2026-12-07T18:30:00.000Z');
});

describe('inbox', () => {
  it('one line per client, newest first, with unread + last meal', () => {
    const OTHER = '44444444-4444-4444-8444-444444444444';
    const out = buildInbox(
      [
        { clientId: CLIENT, team: false, mealLabel: 'Lunch', totals: { kcal: 793 }, createdAt: '2026-12-07T07:00:00Z', openedAt: null },
        { clientId: OTHER, team: false, mealLabel: 'Breakfast', totals: { kcal: 410 }, createdAt: '2026-12-07T03:00:00Z', openedAt: 'x' },
      ],
      [
        { clientId: CLIENT, team: false, sender: 'client', body: 'Is this okay?', createdAt: '2026-12-07T07:05:00Z', readAt: null },
        { clientId: OTHER, team: false, sender: 'coach', body: 'Add eggs', createdAt: '2026-12-07T03:10:00Z', readAt: 'y' },
      ],
      { [CLIENT]: 'Vinitha' },
    );
    expect(out.map(l => l.clientId)).toEqual([CLIENT, OTHER]);
    expect(out[0]).toMatchObject({ name: 'Vinitha', unread: 2, lastMeal: { label: 'Lunch', kcal: 793 }, last: { kind: 'message', text: 'Is this okay?' } });
    expect(out[1]).toMatchObject({ name: 'Client', unread: 0, last: { sender: 'coach', read: true } });
  });

  it('coach only sees their own rows; super-admin also team rows', async () => {
    await mealCheckOp({ rest, callerId: COACH, body: { op: 'inbox' }, now: NOW });
    expect(gets.find(g => g.startsWith('meal_checks?'))).toContain(`coach_id=eq.${COACH}&created_at=gte.${DAY}`);
    gets = [];
    await mealCheckOp({ rest, callerId: COACH, isSuperAdmin: true, body: { op: 'inbox' }, now: NOW });
    expect(gets.find(g => g.startsWith('meal_messages?'))).toContain(`or=(coach_id.eq.${COACH},coach_id.is.null)`);
  });
});

describe('photo', () => {
  const MEAL = '44444444-4444-4444-8444-444444444444';
  const OTHER = '55555555-5555-4555-8555-555555555555';
  const withPhoto = () => {
    const base = rest.get;
    return { ...rest, async get(path) { if (path.startsWith('meal_photos?')) { gets.push(path); return [{ data: IMG }]; } return base(path); } };
  };

  it('the coach of that meal gets the photo', async () => {
    mealRows = [{ client_id: CLIENT, coach_id: COACH }];
    const r = await mealCheckOp({ rest: withPhoto(), callerId: COACH, body: { op: 'photo', mealId: MEAL }, now: NOW });
    expect(r.status).toBe(200);
    expect(r.body.image).toBe(IMG);
    expect(gets.find(g => g.startsWith('meal_checks?'))).toContain(`id=eq.${MEAL}`);
  });

  it('the client sees their own; another coach is refused', async () => {
    mealRows = [{ client_id: CLIENT, coach_id: COACH }];
    expect((await mealCheckOp({ rest: withPhoto(), callerId: CLIENT, body: { op: 'photo', mealId: MEAL }, now: NOW })).status).toBe(200);
    expect((await mealCheckOp({ rest: withPhoto(), callerId: OTHER, body: { op: 'photo', mealId: MEAL }, now: NOW })).status).toBe(403);
  });

  it('team meals: only the super-admin', async () => {
    mealRows = [{ client_id: CLIENT, coach_id: null }];
    expect((await mealCheckOp({ rest: withPhoto(), callerId: OTHER, body: { op: 'photo', mealId: MEAL }, now: NOW })).status).toBe(403);
    expect((await mealCheckOp({ rest: withPhoto(), callerId: OTHER, isSuperAdmin: true, body: { op: 'photo', mealId: MEAL }, now: NOW })).status).toBe(200);
  });

  it('cleared meal → 404', async () => {
    mealRows = [];
    expect((await mealCheckOp({ rest: withPhoto(), callerId: COACH, body: { op: 'photo', mealId: MEAL }, now: NOW })).status).toBe(404);
  });
});

describe('food table in analyse', () => {
  it('known foods take table numbers; unknown keep the AI estimate', async () => {
    const reply = { items: [
      { name: 'Roti', key: 'roti', count: 2, amount: '2 rotis', kcal: 400, protein: 1, carbs: 1, fat: 1 },
      { name: 'Mystery bake', key: '', amount: '1 piece', kcal: 250, protein: 5, carbs: 30, fat: 12 },
    ], tip: '' };
    const r = await analyseMeal({ apiKey: 'k', image: IMG, fetchImpl: groqReply(reply) });
    expect(r.items[0]).toMatchObject({ key: 'roti', count: 2, amount: '2 rotis', kcal: 220, protein: 6, carbs: 40, fat: 4 });
    expect(r.items[0].est).toBeUndefined();
    expect(r.items[1]).toMatchObject({ name: 'Mystery bake', kcal: 250, est: true });
  });

  it('the prompt lists the table keys', () => {
    expect(buildPrompt()).toMatch(/roti \(Roti \/ chapati, per roti\)/);
  });
});

describe('daily scan limit', () => {
  const counted = (n) => ({ ...rest, async get(path) { gets.push(path); return path.startsWith('meal_scan_counts?') ? [{ n }] : []; } });

  it('stops at the limit without calling the AI', async () => {
    let called = false;
    const r = await mealCheckOp({ rest: counted(SCANS_PER_DAY), callerId: CLIENT, apiKey: 'k', body: { op: 'analyse', image: IMG },
      fetchImpl: async () => { called = true; return groqReply(PLATE)(); } });
    expect(r.status).toBe(429);
    expect(r.body.limit).toBe(true);
    expect(called).toBe(false);
    expect(writes).toHaveLength(0);
  });

  it('a failed scan is not counted', async () => {
    const r = await mealCheckOp({ rest: counted(3), callerId: CLIENT, apiKey: 'k', body: { op: 'analyse', image: IMG }, fetchImpl: groqReply({ items: [] }) });
    expect(r.status).toBe(422);
    expect(writes).toHaveLength(0);
  });

  it('the super-admin is not limited or counted', async () => {
    const r = await mealCheckOp({ rest: counted(99), callerId: CLIENT, isSuperAdmin: true, apiKey: 'k', body: { op: 'analyse', image: IMG }, fetchImpl: groqReply(PLATE) });
    expect(r.status).toBe(200);
    expect(writes).toHaveLength(0);
  });

  it('counts by India day', () => {
    expect(scanDay(Date.parse('2026-12-09T18:20:00Z'))).toBe('2026-12-09');
    expect(scanDay(Date.parse('2026-12-09T18:35:00Z'))).toBe('2026-12-10');
  });
});
