import { describe, it, expect } from 'vitest';
import { programEndAfterMonth, renewalTiming } from './renewalDue';
import { applyBreaksToRenewals } from './renewalBreaks';

// Noon UTC so the local date is the same day in any test time zone.
const at = (date) => `${date}T12:00:00.000Z`;
const on = (date) => new Date(at(date));

describe('renewalTiming', () => {
  it('uses the program end for a 3-month plan', () => {
    expect(renewalTiming(at('2026-11-21'), '2027-03-13', on('2026-12-28')))
      .toEqual({ daysSincePaid: 37, daysOverdue: -75, programEndDate: '2027-03-13' });
    expect(renewalTiming(at('2026-11-21'), '2027-03-13', on('2027-03-15')).daysOverdue).toBe(2);
  });
  it('stays monthly without program dates, or with old or one-month ones', () => {
    [null, '2026-10-18', '2026-12-18'].forEach(end => {
      expect(renewalTiming(at('2026-11-18'), end, on('2026-12-28')))
        .toEqual({ daysSincePaid: 40, daysOverdue: 10, programEndDate: null });
    });
  });
});

describe('programEndAfterMonth', () => {
  it('needs an end date more than 30 days after the payment', () => {
    expect(programEndAfterMonth(at('2026-12-01'), '2026-12-31')).toBeNull();
    expect(programEndAfterMonth(at('2026-12-01'), '2027-01-01')).toBe('2027-01-01');
  });
});

describe('with breaks', () => {
  const row = { clientId: 'c1', lastPaidAt: at('2026-11-21'), daysOverdue: -2, programEndDate: '2027-03-13' };
  const brk = (backDate) => ({ clientUserId: 'c1', startDate: '2027-01-02', backDate });
  it('ignores a break that ends before the program does', () => {
    expect(applyBreaksToRenewals([row], [brk('2027-01-20')], '2027-03-11')).toEqual([row]);
  });
  it('waits for a break that runs past the program end', () => {
    expect(applyBreaksToRenewals([row], [brk('2027-04-01')], '2027-03-11')).toEqual([]);
  });
});
