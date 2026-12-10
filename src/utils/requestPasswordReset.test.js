import { describe, it, expect, vi, afterEach } from 'vitest';
import { requestPasswordReset } from './requestPasswordReset.js';

const reply = (ok, body) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok, json: async () => body })));

describe('requestPasswordReset', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the email and role to our server', async () => {
    reply(true, { success: true });
    await requestPasswordReset(' A@B.com ', 'coach');
    expect(fetch.mock.calls[0][0]).toBe('/api/request-password-reset');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ email: 'a@b.com', role: 'coach' });
  });

  it('fails when the email was not sent', async () => {
    reply(false, { error: 'Try later' });
    await expect(requestPasswordReset('a@b.com')).rejects.toThrow('Try later');
    reply(true, { accountExists: false, message: 'No account' });
    await expect(requestPasswordReset('a@b.com')).rejects.toThrow('No account');
  });
});
