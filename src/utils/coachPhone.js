// Phone is compulsory for every coach and client (see PhoneGate). Numbers are
// stored as "+<country code><number>", e.g. "+919876543210" or
// "+14155550123"; a few older rows are a bare 10-digit Indian number.
//
// This is a format check, not proof the number is real — only an SMS code
// can prove that. It does stop the obvious fakes: Indian mobile numbers are
// 10 digits starting 6–9, so "1234567890", "0000000000" and the like fail.
// Other countries (NRI users) get a looser length check: 6–14 digits after the
// country code, 15 digits in all at most (the international limit).
const FAKE_SEQUENCES = ['1234567890', '0123456789', '9876543210'];

export const DEFAULT_COUNTRY_CODE = '91';

// India first, then where most NRI clients live. `code` is the dialling code
// without the "+".
export const COUNTRY_CODES = [
  { code: '91', flag: '🇮🇳', name: 'India' },
  { code: '1', flag: '🇺🇸', name: 'USA / Canada' },
  { code: '44', flag: '🇬🇧', name: 'United Kingdom' },
  { code: '971', flag: '🇦🇪', name: 'UAE' },
  { code: '966', flag: '🇸🇦', name: 'Saudi Arabia' },
  { code: '974', flag: '🇶🇦', name: 'Qatar' },
  { code: '965', flag: '🇰🇼', name: 'Kuwait' },
  { code: '968', flag: '🇴🇲', name: 'Oman' },
  { code: '973', flag: '🇧🇭', name: 'Bahrain' },
  { code: '65', flag: '🇸🇬', name: 'Singapore' },
  { code: '60', flag: '🇲🇾', name: 'Malaysia' },
  { code: '61', flag: '🇦🇺', name: 'Australia' },
  { code: '64', flag: '🇳🇿', name: 'New Zealand' },
  { code: '49', flag: '🇩🇪', name: 'Germany' },
  { code: '33', flag: '🇫🇷', name: 'France' },
  { code: '31', flag: '🇳🇱', name: 'Netherlands' },
  { code: '353', flag: '🇮🇪', name: 'Ireland' },
  { code: '41', flag: '🇨🇭', name: 'Switzerland' },
  { code: '46', flag: '🇸🇪', name: 'Sweden' },
  { code: '47', flag: '🇳🇴', name: 'Norway' },
  { code: '45', flag: '🇩🇰', name: 'Denmark' },
  { code: '39', flag: '🇮🇹', name: 'Italy' },
  { code: '34', flag: '🇪🇸', name: 'Spain' },
  { code: '852', flag: '🇭🇰', name: 'Hong Kong' },
  { code: '81', flag: '🇯🇵', name: 'Japan' },
  { code: '82', flag: '🇰🇷', name: 'South Korea' },
  { code: '86', flag: '🇨🇳', name: 'China' },
  { code: '66', flag: '🇹🇭', name: 'Thailand' },
  { code: '62', flag: '🇮🇩', name: 'Indonesia' },
  { code: '63', flag: '🇵🇭', name: 'Philippines' },
  { code: '27', flag: '🇿🇦', name: 'South Africa' },
  { code: '254', flag: '🇰🇪', name: 'Kenya' },
  { code: '234', flag: '🇳🇬', name: 'Nigeria' },
  { code: '977', flag: '🇳🇵', name: 'Nepal' },
  { code: '94', flag: '🇱🇰', name: 'Sri Lanka' },
  { code: '880', flag: '🇧🇩', name: 'Bangladesh' },
  { code: '960', flag: '🇲🇻', name: 'Maldives' },
];

const KNOWN_CODES = COUNTRY_CODES.map(c => c.code).sort((a, b) => b.length - a.length);

// The coach's 10-digit Indian mobile number, or '' if the input has none —
// accepts "+91 98765 43210", "919876543210", "09876543210" or a bare 10 digits.
export const mobileDigits = (phone) => {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.length === 10 ? d : '';
};

// Stored phone → { code, number } for a country picker + number box.
// "+14155550123" → { code: '1', number: '4155550123' }. Anything without a
// leading "+" is the old India-only shape. An unknown "+" code keeps all the
// digits in `number` with code '' so nothing is lost.
export const splitPhone = (phone) => {
  const raw = String(phone || '').trim();
  const d = raw.replace(/\D/g, '');
  if (!d) return { code: DEFAULT_COUNTRY_CODE, number: '' };
  if (!raw.startsWith('+')) {
    return { code: DEFAULT_COUNTRY_CODE, number: mobileDigits(d) || d };
  }
  const code = KNOWN_CODES.find(c => d.startsWith(c));
  return code ? { code, number: d.slice(code.length) } : { code: '', number: d };
};

// Picker + number box → the stored "+<code><number>" (a leading trunk "0",
// as in UK "07700…", is dropped). '' when there is no number.
export const joinPhone = (code, number) => {
  const n = String(number || '').replace(/\D/g, '').replace(/^0+/, '');
  if (!n) return '';
  const c = String(code || '').replace(/\D/g, '');
  return `+${c}${n}`;
};

// Most digits a number box should allow for this country code.
export const maxNumberDigits = (code) => (code === DEFAULT_COUNTRY_CODE ? 10 : 15 - String(code || '').length);

export const phonePlaceholder = (code) => (code === DEFAULT_COUNTRY_CODE ? '10-digit mobile number' : 'Mobile number');

const isValidIndian = (d) => {
  if (!/^[6-9]\d{9}$/.test(d)) return false;
  if (/^(\d)\1{9}$/.test(d)) return false;
  return !FAKE_SEQUENCES.includes(d);
};

export const hasValidPhone = (phone) => {
  const raw = String(phone || '').trim();
  const { code, number } = splitPhone(raw);
  if (code === DEFAULT_COUNTRY_CODE) return isValidIndian(mobileDigits(number));
  // International: "+" then 7–15 digits (E.164), not one digit repeated.
  const all = raw.replace(/\D/g, '');
  if (!raw.startsWith('+') || all.length < 7 || all.length > 15) return false;
  if (number.length < 6) return false;
  return !/^(\d)\1+$/.test(number);
};

export const INVALID_PHONE_MESSAGE = 'Please enter a valid mobile number. Indian numbers are 10 digits starting with 6, 7, 8 or 9 — outside India, pick your country code first.';
