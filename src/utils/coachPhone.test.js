import { describe, it, expect } from 'vitest';
import { hasValidPhone, mobileDigits, splitPhone, joinPhone } from './coachPhone';

describe('hasValidPhone', () => {
  it('accepts real-looking Indian mobiles in every stored shape', () => {
    expect(hasValidPhone('+919812345670')).toBe(true);
    expect(hasValidPhone('98123 45670')).toBe(true);
    expect(hasValidPhone('6299721564')).toBe(true);
    expect(hasValidPhone('09666251493')).toBe(true);
  });

  it('rejects empty, short and long numbers', () => {
    expect(hasValidPhone('')).toBe(false);
    expect(hasValidPhone(null)).toBe(false);
    expect(hasValidPhone(undefined)).toBe(false);
    expect(hasValidPhone('+91 98765')).toBe(false);
    expect(hasValidPhone('98765432101')).toBe(false);
  });

  it('rejects numbers that cannot be an Indian mobile', () => {
    expect(hasValidPhone('+911234567890')).toBe(false);
    expect(hasValidPhone('5876543210')).toBe(false);
    expect(hasValidPhone('9999999999')).toBe(false);
    expect(hasValidPhone('9876543210')).toBe(false);
  });
});

describe('NRI numbers (outside India)', () => {
  it('accepts real-looking foreign numbers with a + country code', () => {
    expect(hasValidPhone('+14155550123')).toBe(true);
    expect(hasValidPhone('+44 7700 900123')).toBe(true);
    expect(hasValidPhone('+971501234567')).toBe(true);
    expect(hasValidPhone('+6591234567')).toBe(true);
  });

  it('rejects too short, too long and repeated-digit foreign numbers', () => {
    expect(hasValidPhone('+4412345')).toBe(false);
    expect(hasValidPhone('+1234567890123456')).toBe(false);
    expect(hasValidPhone('+11111111111')).toBe(false);
  });

  it('splits and joins stored numbers for the country picker', () => {
    expect(splitPhone('+14155550123')).toEqual({ code: '1', number: '4155550123' });
    expect(splitPhone('+971501234567')).toEqual({ code: '971', number: '501234567' });
    expect(splitPhone('+919812345670')).toEqual({ code: '91', number: '9812345670' });
    expect(splitPhone('9812345670')).toEqual({ code: '91', number: '9812345670' });
    expect(splitPhone('')).toEqual({ code: '91', number: '' });
    expect(joinPhone('44', '07700900123')).toBe('+447700900123');
    expect(joinPhone('91', '')).toBe('');
  });
});

describe('mobileDigits', () => {
  it('strips the +91 / 0 prefix', () => {
    expect(mobileDigits('+91 98765 43210')).toBe('9876543210');
    expect(mobileDigits('09876543210')).toBe('9876543210');
    expect(mobileDigits('123')).toBe('');
  });
});
