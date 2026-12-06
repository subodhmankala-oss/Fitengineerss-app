import React from 'react';
import { COUNTRY_CODES } from '../utils/coachPhone';

// Dialling-code picker shown in front of every phone box, so NRI clients and
// coaches with a non-Indian number can sign up and get past PhoneGate.
// The box shows just "🇮🇳 +91 ▾" (same look as the old fixed +91 badge, passed
// in as `style`); an invisible native <select> sits on top of it, so a tap
// opens the phone's own picker with the country names.
export default function CountryCodeSelect({ value, onChange, style }) {
  const current = COUNTRY_CODES.find(c => c.code === value);
  return (
    <span style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap', flex: '0 0 auto', ...style }}>
      <span aria-hidden="true">{current ? `${current.flag} +${current.code}` : `+${value}`}</span>
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ opacity: 0.6 }}>
        <polyline points="6 9 12 15 18 9" />
      </svg>
      <select
        aria-label="Country code"
        value={value}
        onChange={e => onChange(e.target.value)}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', fontSize: '16px' }}
      >
        {!current && <option value={value}>+{value}</option>}
        {COUNTRY_CODES.map(c => (
          <option key={c.code + c.name} value={c.code}>{c.flag} {c.name} (+{c.code})</option>
        ))}
      </select>
    </span>
  );
}
