import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { sendToIphone, setApnsTransport, isIphoneSubscription } from './_apns.js';
import { sendPush, isAppSubscription } from './_pushSend.js';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1', privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const IPHONE = { endpoint: 'apns:ab12cd34ab12cd34ab12cd34ab12cd34', apnsToken: 'ab12cd34ab12cd34ab12cd34ab12cd34', platform: 'ios' };
const PAYLOAD = JSON.stringify({ title: 'Hi', body: 'Leg day', url: '/?tab=workouts' });

describe('Apple push', () => {
  let calls, reply;
  beforeEach(() => {
    calls = [];
    reply = { status: 200, body: '' };
    vi.stubEnv('APNS_KEY', Buffer.from(privateKey).toString('base64'));
    vi.stubEnv('APNS_KEY_ID', 'KEY1234567');
    vi.stubEnv('APNS_TEAM_ID', 'TEAM123456');
    setApnsTransport(async (path, headers, body) => { calls.push({ path, headers, body: JSON.parse(body) }); return reply; });
  });
  afterEach(() => { vi.unstubAllEnvs(); setApnsTransport(null); });

  it('knows an iPhone row from an Android or browser one', () => {
    expect(isIphoneSubscription(IPHONE)).toBe(true);
    expect(isIphoneSubscription({ fcmToken: 'x' })).toBe(false);
    expect(isIphoneSubscription({ endpoint: 'https://push.example' })).toBe(false);
    expect(isAppSubscription(IPHONE)).toBe(true);
  });

  it('sends title, body and the screen to open, signed with the team key', async () => {
    await sendPush(IPHONE, PAYLOAD);
    const [{ path, headers, body }] = calls;
    expect(path).toBe(`/3/device/${IPHONE.apnsToken}`);
    expect(headers['apns-topic']).toBe('com.fitengineers.app');
    expect(headers['apns-push-type']).toBe('alert');
    expect(body).toEqual({ aps: { alert: { title: 'Hi', body: 'Leg day' }, sound: 'default' }, url: '/?tab=workouts' });
    const jwt = headers.authorization.replace('bearer ', '');
    const [h, p, s] = jwt.split('.');
    expect(JSON.parse(Buffer.from(h, 'base64url'))).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
    expect(JSON.parse(Buffer.from(p, 'base64url')).iss).toBe('TEAM123456');
    const ok = createVerify('SHA256').update(`${h}.${p}`).verify({ key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'));
    expect(ok).toBe(true);
  });

  it('asks the app to add the photo when a person sent it', async () => {
    const sender = { id: 'u1', name: 'Priya', photo: 'https://img/p.jpg' };
    await sendPush(IPHONE, JSON.stringify({ title: 'Priya', body: 'Done', sender }));
    expect(calls[0].body.aps).toMatchObject({ 'mutable-content': 1, 'thread-id': 'u1' });
    expect(calls[0].body.sender).toEqual(sender);
  });

  it('reuses one sign-in for many sends', async () => {
    await sendToIphone(IPHONE, PAYLOAD);
    await sendToIphone(IPHONE, PAYLOAD);
    expect(calls[0].headers.authorization).toBe(calls[1].headers.authorization);
  });

  it('marks a removed app as gone (410) so its row is deleted', async () => {
    reply = { status: 410, body: '{"reason":"Unregistered"}' };
    await expect(sendToIphone(IPHONE, PAYLOAD)).rejects.toMatchObject({ statusCode: 410 });
  });

  it('never deletes phones on other failures', async () => {
    reply = { status: 403, body: '{"reason":"InvalidProviderToken"}' };
    await expect(sendToIphone(IPHONE, PAYLOAD)).rejects.toMatchObject({ statusCode: 502 });
    reply = { status: 400, body: '{"reason":"BadDeviceToken"}' };
    await expect(sendToIphone(IPHONE, PAYLOAD)).rejects.toMatchObject({ statusCode: 502 });
  });

  it('fails clearly without the key', async () => {
    vi.stubEnv('APNS_KEY', '');
    await expect(sendToIphone(IPHONE, PAYLOAD)).rejects.toThrow('APNS_KEY');
  });
});
