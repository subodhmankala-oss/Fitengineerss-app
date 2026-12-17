// Who a notification is from, so the iPhone app can show that person's photo
// (ios/App/NotificationService). Automated reminders have no sender and keep
// the app icon. Underscore-prefixed: not its own Vercel function.
import { createHash } from 'node:crypto';

const FROM_CLIENT = new Set([
  'workout_started', 'measurements_saved', 'workout_finished', 'client_reply', 'client_break',
  'client_disconnected', 'client_connected', 'new_client_signup', 'meal_check',
]);
const FROM_COACH = new Set([
  'coach_note', 'monthly_report', 'session_reminder', 'renewal_reminder', 'plan_assigned',
  'measurement_reminder_manual', 'session_handed_over', 'meal_check_reply',
]);

// The users.id whose face belongs on this notify-user event, or null.
export function senderIdFor({ event, clientUserId, coachId, founderId, callerId, creatorRole }) {
  if (FROM_CLIENT.has(event)) return clientUserId || null;
  // No coach on a meal reply means "Fitengineers team": not one person.
  if (FROM_COACH.has(event)) return coachId || null;
  if (event === 'founder_message') return founderId || null;
  if (event === 'custom_exercise_created') return (creatorRole === 'coach' ? callerId : clientUserId) || null;
  return null;
}

// Same order as the in-app <Avatar>: saved photo, then Gravatar (404 when the
// email has none, and the phone then draws initials).
export function shapeSender(userId, user) {
  if (!userId || !user) return null;
  const email = (user.email || '').trim().toLowerCase();
  const name = (user.full_name || '').trim() || email.split('@')[0];
  if (!name) return null;
  let photo = /^https:\/\//i.test(user.avatar_url || '') ? user.avatar_url : null;
  if (!photo && email) {
    photo = `https://www.gravatar.com/avatar/${createHash('sha256').update(email).digest('hex')}?s=192&d=404`;
  }
  return { id: userId, name: name.slice(0, 80), photo: photo && photo.length <= 500 ? photo : null };
}

// Never throws: a notification without a face beats no notification.
export async function loadSender(supabaseClient, userId) {
  if (!userId) return null;
  try {
    const { data } = await supabaseClient.from('users').select('full_name,email,avatar_url').eq('id', userId).maybeSingle();
    return shapeSender(userId, data);
  } catch {
    return null;
  }
}
