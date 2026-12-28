// Renewals and breaks: a client who is away when their month runs out
// ("Back next month" on the renewal card, or their own "Taking a break")
// renews when they restart, not on the old due date.
//
// A break that started on or after the last payment and runs past the old
// due date (payment + 30 days, or the program's end when that's later; see
// utils/renewalDue) moves the due date to the break's back date.
// The renewal stays hidden until BREAK_RENEWAL_LEAD_DAYS before that day,
// then shows as "restarts on <date>" and counts overdue from the back date.
import { getLocalDateString, shiftLocalDateString } from './dateUtils.js';
import { daysBetween } from './clientBreaks.js';
import { RENEWAL_MONTH_DAYS } from './renewalDue.js';

export const BREAK_RENEWAL_LEAD_DAYS = 3;

// The break that moves this renewal, or null.
export function renewalBreakFor(renewal, breaks) {
  if (!renewal?.lastPaidAt || !breaks?.length) return null;
  const paidDate = getLocalDateString(new Date(renewal.lastPaidAt));
  const dueDate = renewal.programEndDate || shiftLocalDateString(paidDate, RENEWAL_MONTH_DAYS);
  return breaks
    .filter(b => b.clientUserId === renewal.clientId && b.startDate >= paidDate && b.backDate > dueDate)
    .sort((a, b) => (a.backDate < b.backDate ? 1 : -1))[0] || null;
}

// getRenewalDueClients rows → the same rows with breaks applied. A moved
// row gets `breakBackDate` and a daysOverdue counted from the back date;
// rows more than BREAK_RENEWAL_LEAD_DAYS before it are left out.
export function applyBreaksToRenewals(renewals, breaks, today = getLocalDateString()) {
  if (!renewals?.length || !breaks?.length) return renewals || [];
  const out = [];
  renewals.forEach(r => {
    const b = renewalBreakFor(r, breaks);
    if (!b) { out.push(r); return; }
    const daysOverdue = daysBetween(b.backDate, today);
    if (daysOverdue < -BREAK_RENEWAL_LEAD_DAYS) return;
    out.push({ ...r, daysOverdue, breakBackDate: b.backDate });
  });
  return out.sort((a, b) => b.daysOverdue - a.daysOverdue);
}
