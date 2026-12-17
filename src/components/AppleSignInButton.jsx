import React from 'react';
import { nativePlatform } from '../native/platform.js';

// White "Continue with Apple", as Apple's button guidelines ask on a dark
// screen. Renders only in the iPhone app.
const AppleSignInButton = ({ onClick, disabled }) => {
  if (nativePlatform() !== 'ios') return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        style={{ width: '100%', minHeight: '44px', padding: '12px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', background: '#fff', color: '#000', border: 'none', borderRadius: '12px', fontSize: '0.9375rem', fontWeight: 600, cursor: 'pointer' }}
      >
        <svg width="16" height="18" viewBox="0 0 814 1000" fill="currentColor" aria-hidden="true">
          <path d="M788 341c-6 5-108 62-108 190 0 148 130 201 134 202-1 3-21 72-69 142-43 62-88 124-156 124s-86-40-164-40c-77 0-104 41-166 41s-106-57-156-127C45 790 0 663 0 542c0-194 126-297 251-297 66 0 121 43 162 43 39 0 101-46 176-46 28 0 130 3 199 99zM555 159c31-37 53-88 53-139 0-7-1-14-2-20-50 2-110 34-147 76-28 32-55 83-55 135 0 8 1 16 2 18 3 1 9 1 14 1 45 0 102-30 135-71z" />
        </svg>
        Continue with Apple
      </button>
      <p style={{ margin: 0, color: 'rgba(226, 232, 240, 0.65)', fontSize: '0.75rem', lineHeight: 1.4, textAlign: 'center' }}>
        Already have an account? Choose &ldquo;Share My Email&rdquo;.
      </p>
    </div>
  );
};

export default AppleSignInButton;
