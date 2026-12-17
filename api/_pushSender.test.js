import { describe, it, expect } from 'vitest';
import { senderIdFor, shapeSender, loadSender } from './_pushSender.js';

const ids = { clientUserId: 'client', coachId: 'coach', founderId: 'founder', callerId: 'caller' };

describe('senderIdFor', () => {
  it('picks the person who did the thing', () => {
    expect(senderIdFor({ ...ids, event: 'client_reply' })).toBe('client');
    expect(senderIdFor({ ...ids, event: 'coach_note' })).toBe('coach');
    expect(senderIdFor({ ...ids, event: 'founder_message' })).toBe('founder');
    expect(senderIdFor({ ...ids, event: 'custom_exercise_created', creatorRole: 'coach' })).toBe('caller');
  });

  it('gives no face to the team or to automated events', () => {
    expect(senderIdFor({ ...ids, coachId: null, event: 'meal_check_reply' })).toBe(null);
    expect(senderIdFor({ ...ids, event: 'inactivity_nudge' })).toBe(null);
  });
});

describe('shapeSender', () => {
  it('uses the saved photo', () => {
    expect(shapeSender('u1', { full_name: 'Priya Sharma', email: 'p@x.com', avatar_url: 'https://img/p.jpg' }))
      .toEqual({ id: 'u1', name: 'Priya Sharma', photo: 'https://img/p.jpg' });
  });

  it('falls back to Gravatar, and drops non-https links', () => {
    const s = shapeSender('u1', { full_name: '', email: 'Priya@X.com', avatar_url: 'data:image/png;base64,xx' });
    expect(s.name).toBe('priya');
    expect(s.photo).toMatch(/^https:\/\/www\.gravatar\.com\/avatar\/[0-9a-f]{64}\?s=192&d=404$/);
  });

  it('never throws', async () => {
    expect(await loadSender({ from() { throw new Error('down'); } }, 'u1')).toBe(null);
    expect(await loadSender({}, null)).toBe(null);
  });
});
