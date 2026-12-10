// Emails a password-reset link through our own server, the same way the login
// screen does. Supabase's own mailer fails for this project (see
// api/password.js) and its link opened a page that couldn't read it.
// Throws when the email wasn't sent.
export async function requestPasswordReset(email, role = 'client') {
  const resp = await fetch('/api/request-password-reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: (email || '').trim().toLowerCase(), role }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.accountExists === false) throw new Error(data.error || data.message || 'Could not send reset email.');
}
