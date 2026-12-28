// Shared "last active" classification for the Super-Admin dashboard
// (AdminClientsList, AdminCoachesList) — turns a users.last_login timestamp
// into the day-count and badge the admin views render, so both stay
// consistent with the daily inactivity nudges (api/send-inactivity-nudges.js)
// which use the same day boundaries.

// Days since last_login, rounded down. Null when the user has never logged
// in (last_login is null) so callers can distinguish "never" from "0 days".
export function daysSinceLogin(lastLogin) {
  if (!lastLogin) return null;
  const diffMs = Date.now() - new Date(lastLogin).getTime();
  return Math.floor(diffMs / (24 * 60 * 60 * 1000));
}

// Days of inactivity at which a user flips from the amber "gone quiet"
// badge to the red "long inactive" badge. Kept in one place so the
// per-row badges and the summary tiles below stay in sync.
export const LONG_INACTIVE_DAYS = 6;

// Buckets a user into an activity status for badges + summary counts.
export function getActivityStatus(lastLogin) {
  const days = daysSinceLogin(lastLogin);
  if (days === null) return { key: 'never', label: 'Never logged in', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.1)', border: 'rgba(148, 163, 184, 0.25)' };
  if (days <= 0) return { key: 'active', label: 'Active today', color: '#10b981', bg: 'rgba(16, 185, 129, 0.08)', border: 'rgba(16, 185, 129, 0.2)' };
  if (days < LONG_INACTIVE_DAYS) return { key: 'inactive-mid', label: `${days} day${days === 1 ? '' : 's'} inactive`, color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.08)', border: 'rgba(245, 158, 11, 0.2)' };
  return { key: 'inactive-long', label: `${days} days inactive`, color: '#ef4444', bg: 'rgba(239, 68, 68, 0.08)', border: 'rgba(239, 68, 68, 0.2)' };
}

// Days away at which a client counts as "Slipping away" on the Super-Admin
// Clients tab. A day or two off is normal, so it still counts as active.
export const SLIPPING_DAYS = 3;

// Coarser groups for that tab's boxes and the dot in each row.
export function getAdminActivity(lastLogin) {
  const days = daysSinceLogin(lastLogin);
  if (days === null) return { key: 'never', label: 'Never', color: '#94a3b8' };
  const label = days <= 0 ? 'Today' : `${days} day${days === 1 ? '' : 's'} ago`;
  if (days < SLIPPING_DAYS) return { key: 'active', label, color: '#10b981' };
  if (days < LONG_INACTIVE_DAYS) return { key: 'slipping', label, color: '#f59e0b' };
  return { key: 'inactive-long', label, color: '#ef4444' };
}

// Sort comparator: longest away first; people with no login go last.
export function compareLongestAwayFirst(getLastLogin) {
  const time = (x) => new Date(getLastLogin(x) || NaN).getTime() || Infinity;
  return (a, b) => {
    const ta = time(a);
    const tb = time(b);
    return ta === tb ? 0 : ta - tb;
  };
}

// "New this week" — how recently a user must have signed up to get the NEW
// badge and be counted in the admin lists' "New this week" tile. Rolling
// window (last 7×24h), not calendar week, so Monday's list isn't empty.
export const NEW_SIGNUP_DAYS = 7;

export function isNewSignup(joinedAt, now = Date.now()) {
  if (!joinedAt) return false;
  const t = new Date(joinedAt).getTime();
  if (Number.isNaN(t)) return false;
  return now - t < NEW_SIGNUP_DAYS * 24 * 60 * 60 * 1000;
}

// Sort comparator: newest sign-up first; rows with no join date sink to the
// bottom (in their original order — Array.prototype.sort is stable).
export function compareNewestJoinFirst(getJoined) {
  return (a, b) => {
    const ta = new Date(getJoined(a) || 0).getTime() || 0;
    const tb = new Date(getJoined(b) || 0).getTime() || 0;
    return tb - ta;
  };
}

// "2 Oct", or "2 Oct 2025" when it wasn't this year.
export function formatJoinedShort(joinedAt) {
  const d = new Date(joinedAt);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

// "2 Oct 2026, 11:06 am" — date + time, since several people can join the
// same day and the time is what tells you who's newest.
export function formatJoined(joinedAt) {
  return new Date(joinedAt).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
  });
}
