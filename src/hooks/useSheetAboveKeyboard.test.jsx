import { describe, it, expect, afterEach } from 'vitest';
import { useRef } from 'react';
import { render, act, cleanup } from '@testing-library/react';
import useSheetAboveKeyboard from './useSheetAboveKeyboard';

function Sheet() {
  const ref = useRef(null);
  useSheetAboveKeyboard(ref);
  return <div data-testid="bd" ref={ref}><input /></div>;
}

function fakeViewport(height, offsetTop = 0) {
  const listeners = {};
  const vv = {
    height, offsetTop,
    addEventListener: (t, f) => { listeners[t] = f; },
    removeEventListener: (t) => { delete listeners[t]; },
    fire: (t) => listeners[t]?.(),
  };
  Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
  return vv;
}

afterEach(() => { cleanup(); delete window.visualViewport; });

describe('useSheetAboveKeyboard', () => {
  it('fits the backdrop above the keyboard and puts it back when it closes', () => {
    window.innerHeight = 800;
    const vv = fakeViewport(800);
    const { getByTestId } = render(<Sheet />);
    const bd = getByTestId('bd');
    expect(bd.classList.contains('kb-open')).toBe(false);

    act(() => { vv.height = 450; vv.fire('resize'); });
    expect(bd.classList.contains('kb-open')).toBe(true);
    expect(bd.style.height).toBe('450px');
    expect(bd.style.top).toBe('0px');

    act(() => { vv.height = 800; vv.fire('resize'); });
    expect(bd.classList.contains('kb-open')).toBe(false);
    expect(bd.style.height).toBe('');
  });
});
