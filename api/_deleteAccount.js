// "Delete my account" — required by Google Play (and Apple) for any app with
// sign-in. Reached through api/save-user-data.js?action=delete-account so it
// doesn't cost one of the 12 Vercel functions (see project memory: main is at
// the Hobby cap).
//
// What goes: the person's public.users row — almost every table references
// users(id) ON DELETE CASCADE (workouts, plans, measurements, chats, meal
// checks and photos, notes, payments, push subscriptions …), and links from
// other people's rows are ON DELETE SET NULL (a deleted coach's clients keep
// their own accounts, just unattached). The few tables without a foreign key
// are cleared by hand first (EXTRA_TABLES). Last, the Supabase sign-in itself
// (auth.users) is removed so the email can't sign in or be reused by mistake.
//
// Refused: the founder account, and anyone who owns a gym — deleting a gym
// owner would orphan other people's memberships and payments, so those go
// through support.

import { revokeApple } from './_appleRevoke.js';

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const svc = () => ({ apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' });

export const CONFIRM_WORD = 'DELETE';

// Tables holding a person's data with no foreign key to users(id).
export const EXTRA_TABLES = [
  ['meal_scan_counts', 'user_id'],
  ['push_log', 'target_user_id'],
  ['workout_logs_backup_gk_dupes_20261023', 'user_id'],
  ['workout_logs_dup_backup_20261113', 'user_id'],
];

// Pure check, kept separate for tests. profile: { id, role } | null.
export function refuseReason({ confirm, profile, ownsGym, superAdmin }) {
  if (String(confirm || '').trim().toUpperCase() !== CONFIRM_WORD) return { status: 400, error: `Type ${CONFIRM_WORD} to confirm.` };
  if (!profile?.id) return { status: 404, error: 'No account found for this sign-in.' };
  if (superAdmin) return { status: 403, error: 'The founder account can’t be deleted from the app.' };
  if (ownsGym) return { status: 409, error: 'You own a gym on Fitengineers. Write to us to close the gym first, then your account can be deleted.' };
  return null;
}

async function verifiedAuthUser(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token || token === anonKey) return null;
  const r = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } }).catch(() => null);
  if (!r?.ok) return null;
  const u = await r.json().catch(() => null);
  const email = (u?.email || '').trim().toLowerCase();
  return u?.id && email ? { authId: u.id, email } : null;
}

export async function handleDeleteAccount(req, res, { isSuperAdmin }) {
  const auth = await verifiedAuthUser(req);
  if (!auth) return res.status(401).json({ error: 'Please sign in again, then try deleting your account.' });

  try {
    const rows = await fetch(
      `${supabaseUrl}/rest/v1/users?email=ilike.${encodeURIComponent(auth.email)}&select=id,role,email`,
      { headers: svc() }
    ).then(r => r.json()).catch(() => []);
    const profile = Array.isArray(rows) && rows[0] ? rows[0] : null;

    let ownsGym = false;
    if (profile?.id) {
      const gyms = await fetch(`${supabaseUrl}/rest/v1/gyms?owner_id=eq.${profile.id}&select=id&limit=1`, { headers: svc() })
        .then(r => r.json()).catch(() => []);
      ownsGym = Array.isArray(gyms) && gyms.length > 0;
    }

    const refused = refuseReason({
      confirm: req.body?.confirm, profile, ownsGym,
      superAdmin: isSuperAdmin({ email: auth.email, role: profile?.role }),
    });
    if (refused) return res.status(refused.status).json({ error: refused.error });

    for (const [table, col] of EXTRA_TABLES) {
      // A missing backup table answers 404 — fine, nothing to clear.
      await fetch(`${supabaseUrl}/rest/v1/${table}?${col}=eq.${profile.id}`, { method: 'DELETE', headers: svc() }).catch(() => null);
    }

    const del = await fetch(`${supabaseUrl}/rest/v1/users?id=eq.${profile.id}`, {
      method: 'DELETE', headers: { ...svc(), Prefer: 'return=minimal' },
    });
    if (!del.ok) {
      console.error('[delete-account] users delete failed', del.status, await del.text().catch(() => ''));
      return res.status(500).json({ error: 'Could not delete your account. Please try again.' });
    }

    // Before the sign-in goes: its saved Apple token is removed with it.
    await revokeApple(auth.authId);

    const authDel = await fetch(`${supabaseUrl}/auth/v1/admin/users/${auth.authId}`, { method: 'DELETE', headers: svc() });
    if (!authDel.ok && authDel.status !== 404) {
      // Data is already gone; the leftover sign-in has no profile, so it can't
      // see anything. Logged so it can be cleared by hand.
      console.error('[delete-account] auth delete failed', authDel.status, auth.authId);
    }
    console.log('[delete-account] deleted', profile.id, profile.role);
    return res.status(200).json({ deleted: true });
  } catch (e) {
    console.error('[delete-account] error', e);
    return res.status(500).json({ error: 'Could not delete your account. Please try again.' });
  }
}
