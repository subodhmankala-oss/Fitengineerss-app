// When a client's next payment is due. Monthly by default (last payment +
// 30 days), but a program that runs past that (a 3-month plan paid up front)
// is due when the program ends instead (clients.program_est_completion).
import { getLocalDateString, shiftLocalDateString } from './dateUtils.js';
import { daysBetween } from './clientBreaks.js';

export const RENEWAL_MONTH_DAYS = 30;
// Shown this many days ahead, so the coach has time for the conversation.
export const RENEWAL_LEAD_DAYS = 5;

// The program's end date when it is later than the monthly due date, or null.
export function programEndAfterMonth(paidAt, programEnd) {
  if (!paidAt || !programEnd) return null;
  const end = String(programEnd).slice(0, 10);
  const monthlyDue = shiftLocalDateString(getLocalDateString(new Date(paidAt)), RENEWAL_MONTH_DAYS);
  return end > monthlyDue ? end : null;
}

// { daysSincePaid, daysOverdue, programEndDate } for a last payment.
// daysOverdue is negative before the due date; programEndDate is set only
// when the program, not the month, decides it.
export function renewalTiming(paidAt, programEnd, now = new Date()) {
  const daysSincePaid = Math.floor((now.getTime() - new Date(paidAt).getTime()) / 86_400_000);
  const programEndDate = programEndAfterMonth(paidAt, programEnd);
  const daysOverdue = programEndDate
    ? daysBetween(programEndDate, getLocalDateString(now))
    : daysSincePaid - RENEWAL_MONTH_DAYS;
  return { daysSincePaid, daysOverdue, programEndDate };
}
