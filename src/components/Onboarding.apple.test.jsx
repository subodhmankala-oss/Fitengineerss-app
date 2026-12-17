// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

let platform = 'web';
const signIn = vi.fn(async () => { throw Object.assign(new Error('closed'), { code: 'CANCELLED' }); });
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => platform, isNativePlatform: () => platform !== 'web' },
  registerPlugin: () => ({ signIn: (args) => signIn(args) }),
}));

import Onboarding from './Onboarding';

const show = (os) => {
  platform = os;
  return render(<Onboarding onComplete={() => {}} />);
};

afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear(); signIn.mockClear(); });

describe('Apple sign-in button', () => {
  it.each(['web', 'android'])('is not shown on %s', (os) => {
    show(os);
    expect(screen.queryByText('Continue with Apple')).toBeNull();
    expect(screen.queryByText('Continue with Google')).not.toBeNull();
  });

  it('sits beside Google on the iPhone, for users and coaches', () => {
    show('ios');
    expect(screen.queryByText('Continue with Apple')).not.toBeNull();
    expect(screen.queryByText('Continue with Google')).not.toBeNull();
    fireEvent.click(screen.getByText('Coach'));
    expect(screen.queryByText('Continue with Apple')).not.toBeNull();
  });

  it('opens Apple\'s sheet on tap', async () => {
    show('ios');
    fireEvent.click(screen.getByText('Continue with Apple'));
    await vi.waitFor(() => expect(signIn).toHaveBeenCalledTimes(1));
  });
});
