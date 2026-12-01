import { describe, it, expect } from 'vitest';
import { applyBreaksToRenewals, renewalBreakFor } from './renewalBreaks';

// Noon UTC so the local date is the same day in any test time zone.
const paid = (date) => `${date}T12:00:00.000Z`;
const row = (over = {}) => ({ clientId: 'c1', clientName: 'Asha', lastPaidAt: paid('2026-11-02'), daysSincePaid: 29, daysOverdue: -1, ...over });
const brk = (over = {}) => ({ clientUserId: 'c1', startDate: '2026-11-30', backDate: '2027-01-01', ...over });

describe('renewalBreakFor', () => {
  it('finds a break after the payment that runs past the due date', () => {
    expect(renewalBreakFor(row(), [brk()])).toMatchObject({ backDate: '2027-01-01' });
  });
  it('ignores a break that ends before the due date', () => {
    expect(renewalBreakFor(row(), [brk({ startDate: '2026-11-10', backDate: '2026-11-20' })])).toBeNull();
  });
  it('ignores a break from before the last payment', () => {
    expect(renewalBreakFor(row(), [brk({ startDate: '2026-10-20' })])).toBeNull();
  });
  it("ignores another client's break", () => {
    expect(renewalBreakFor(row(), [brk({ clientUserId: 'c2' })])).toBeNull();
  });
});

describe('applyBreaksToRenewals', () => {
  it('leaves rows alone with no breaks', () => {
    const rows = [row()];
    expect(applyBreaksToRenewals(rows, [], '2026-12-01')).toBe(rows);
  });
  it('hides a renewal until 3 days before the client restarts', () => {
    expect(applyBreaksToRenewals([row()], [brk()], '2026-12-01')).toEqual([]);
    expect(applyBreaksToRenewals([row()], [brk()], '2026-12-28')).toEqual([]);
  });
  it('shows it again as due on the back date', () => {
    const [r] = applyBreaksToRenewals([row()], [brk()], '2026-12-29');
    expect(r).toMatchObject({ breakBackDate: '2027-01-01', daysOverdue: -3 });
  });
  it('counts overdue from the back date, not the old due date', () => {
    const [r] = applyBreaksToRenewals([row({ daysOverdue: 33 })], [brk()], '2027-01-04');
    expect(r.daysOverdue).toBe(3);
  });
  it('keeps clients without a break as they were', () => {
    const other = row({ clientId: 'c2', daysOverdue: 2 });
    const out = applyBreaksToRenewals([row(), other], [brk()], '2026-12-01');
    expect(out).toEqual([other]);
  });
});
