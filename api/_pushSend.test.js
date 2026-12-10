import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';

vi.mock('web-push', () => ({ default: { sendNotification: vi.fn(async () => 'web') } }));

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const ACCOUNT = JSON.stringify({ project_id: 'demo', client_email: 'x@demo.iam', private_key: privateKey });
const PHONE = { endpoint: 'fcm:tok', fcmToken: 'tok', platform: 'android' };
const PAYLOAD = JSON.stringify({ title: 'Hi', body: 'Leg day', url: '/?tab=workouts' });

describe('sendPush', () => {
  let sendPush, webPush, calls, sendReply;
  beforeEach(async () => {
    vi.resetModules();
    ({ sendPush } = await import('./_pushSend.js'));
    webPush = (await import('web-push')).default;
    webPush.sendNotification.mockClear();
    calls = [];
    sendReply = { ok: true, status: 200, json: async () => ({}) };
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', ACCOUNT);
    vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
      calls.push({ url, opts });
      return url.includes('oauth2') ? { ok: true, status: 200, json: async () => ({ access_token: 'goog', expires_in: 3600 }) } : sendReply;
    }));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('sends browsers through web push', async () => {
    const browser = { endpoint: 'https://push.example/1', keys: {} };
    await sendPush(browser, PAYLOAD);
    expect(webPush.sendNotification).toHaveBeenCalledWith(browser, PAYLOAD);
    expect(calls).toHaveLength(0);
  });

  it('sends the app through Firebase with the screen to open', async () => {
    await sendPush(PHONE, PAYLOAD);
    const { message } = JSON.parse(calls[1].opts.body);
    expect(calls[1].url).toContain('/projects/demo/');
    expect(message).toMatchObject({ token: 'tok', notification: { title: 'Hi', body: 'Leg day' }, data: { url: '/?tab=workouts' } });
    expect(webPush.sendNotification).not.toHaveBeenCalled();
  });

  it('reuses the Google sign-in', async () => {
    await sendPush(PHONE, PAYLOAD);
    await sendPush(PHONE, PAYLOAD);
    expect(calls.filter((c) => c.url.includes('oauth2'))).toHaveLength(1);
  });

  it('accepts a base64 account', async () => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', Buffer.from(ACCOUNT).toString('base64'));
    await expect(sendPush(PHONE, PAYLOAD)).resolves.toBeUndefined();
  });

  it('marks an uninstalled app as gone', async () => {
    sendReply = { ok: false, status: 404, json: async () => ({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }) };
    await expect(sendPush(PHONE, PAYLOAD)).rejects.toMatchObject({ statusCode: 410 });
  });

  it('never treats a wrong project as an uninstalled app', async () => {
    sendReply = { ok: false, status: 404, json: async () => ({ error: {} }) };
    await expect(sendPush(PHONE, PAYLOAD)).rejects.toMatchObject({ statusCode: 502 });
  });

  it('fails quietly, without leaking the key, when not set up', async () => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', '{"private_key":"SECRET"');
    await expect(sendPush(PHONE, PAYLOAD)).rejects.toThrow(/not valid JSON/);
    await expect(sendPush(PHONE, PAYLOAD)).rejects.not.toThrow(/SECRET/);
  });
});
