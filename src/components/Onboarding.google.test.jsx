// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

let platform = 'web';
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => platform, isNativePlatform: () => platform !== 'web' },
}));

import Onboarding from './Onboarding';

const show = (os) => {
  platform = os;
  return render(<Onboarding onComplete={() => {}} />);
};

afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear(); });

describe('Google sign-in by platform', () => {
  it.each(['web', 'android'])('offers Google on %s', (os) => {
    show(os);
    expect(screen.queryByText('Continue with Google')).not.toBeNull();
    expect(screen.queryByText(/Signed up with Google\?/)).toBeNull();
  });

  it('offers email only on iPhone, and says how Google accounts get in', () => {
    show('ios');
    expect(screen.queryByText('Continue with Google')).toBeNull();
    expect(screen.queryByText(/Signed up with Google\?/)).not.toBeNull();
    fireEvent.click(screen.getByText('Continue with email'));
    expect(screen.queryByText('Forgot password?')).not.toBeNull();
  });

  it('drops the saved one-tap Google login on iPhone only', () => {
    const saved = JSON.stringify({ email: 'a@example.com', name: 'Asha', role: 'client', loginMethod: 'google' });
    localStorage.setItem('savedLoginAccount', saved);
    show('web');
    expect(screen.queryByText('Log in as Asha')).not.toBeNull();
    cleanup();
    show('ios');
    expect(screen.queryByText('Log in as Asha')).toBeNull();
    expect(screen.queryByText('Continue with email')).not.toBeNull();
  });
});
