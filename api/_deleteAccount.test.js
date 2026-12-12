import { describe, it, expect } from 'vitest';
import { refuseReason, CONFIRM_WORD, EXTRA_TABLES } from './_deleteAccount.js';

const profile = { id: 'u1', role: 'client' };

describe('delete-account refuseReason', () => {
  it('needs the confirm word (any case, trimmed)', () => {
    expect(refuseReason({ confirm: '', profile })?.status).toBe(400);
    expect(refuseReason({ confirm: 'delete it', profile })?.status).toBe(400);
    expect(refuseReason({ confirm: ' delete ', profile })).toBeNull();
    expect(refuseReason({ confirm: CONFIRM_WORD, profile })).toBeNull();
  });

  it('refuses when there is no profile for the sign-in', () => {
    expect(refuseReason({ confirm: 'DELETE', profile: null })?.status).toBe(404);
  });

  it('never deletes the founder account', () => {
    expect(refuseReason({ confirm: 'DELETE', profile, superAdmin: true })?.status).toBe(403);
  });

  it('sends gym owners to support instead of orphaning members', () => {
    expect(refuseReason({ confirm: 'DELETE', profile, ownsGym: true })?.status).toBe(409);
  });

  it('clears the tables that have no foreign key to users', () => {
    const names = EXTRA_TABLES.map(([t]) => t);
    expect(names).toContain('meal_scan_counts');
    expect(names).toContain('push_log');
  });
});
