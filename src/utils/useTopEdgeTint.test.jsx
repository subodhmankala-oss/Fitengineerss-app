import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import useTopEdgeTint from './useTopEdgeTint';

function Probe({ active }) { useTopEdgeTint(active); return null; }

describe('useTopEdgeTint', () => {
  afterEach(() => { cleanup(); document.head.innerHTML = ''; document.documentElement.removeAttribute('data-theme'); });

  it('greys the top edge while open and puts it back on close', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#f8fafc">';
    const meta = document.querySelector('meta[name="theme-color"]');
    const { rerender } = render(<Probe active={false} />);
    expect(meta.getAttribute('content')).toBe('#f8fafc');
    rerender(<Probe active />);
    expect(meta.getAttribute('content')).toBe('#888a8b');
    expect(document.documentElement.style.backgroundColor).not.toBe('');
    rerender(<Probe active={false} />);
    expect(meta.getAttribute('content')).toBe('#f8fafc');
    expect(document.documentElement.style.backgroundColor).toBe('');
  });

  it('uses the dark dimmed colour in dark theme', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#0B1220">';
    document.documentElement.setAttribute('data-theme', 'dark');
    render(<Probe active />);
    expect(document.querySelector('meta[name="theme-color"]').getAttribute('content')).toBe('#06090f');
  });
});
