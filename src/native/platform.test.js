import { describe, it, expect, vi } from 'vitest';
import { toServerUrl, isNativeApp, publicOrigin, handleNativeBack, toHexColor } from './platform.js';

describe('native platform helpers', () => {
  it('sends /api and /w paths to the server', () => {
    expect(toServerUrl('/api/data-read?resource=profile', 'https://x.app')).toBe('https://x.app/api/data-read?resource=profile');
    expect(toServerUrl('/w/abc/preview.jpg', 'https://x.app')).toBe('https://x.app/w/abc/preview.jpg');
  });

  it('leaves app files and full URLs alone', () => {
    expect(toServerUrl('/logo.png', 'https://x.app')).toBe('/logo.png');
    expect(toServerUrl('/apiary', 'https://x.app')).toBe('/apiary');
    expect(toServerUrl('https://other.co/api/x', 'https://x.app')).toBe('https://other.co/api/x');
  });

  it('is the website outside the app', () => {
    expect(isNativeApp()).toBe(false);
    expect(publicOrigin()).toBe(window.location.origin);
  });

  it('leaves Back unused when no screen wants it', () => {
    expect(handleNativeBack()).toBe(false);
  });

  it('lets a screen use Back', () => {
    const go = vi.fn((e) => e.preventDefault());
    window.addEventListener('native-back', go);
    expect(handleNativeBack()).toBe(true);
    window.removeEventListener('native-back', go);
    expect(go).toHaveBeenCalledOnce();
  });

  it('closes the open sheet before anything else', () => {
    const close = vi.fn();
    const sheet = { getClientRects: () => [1], querySelector: () => ({ click: close }) };
    expect(handleNativeBack({ querySelectorAll: () => [sheet] })).toBe(true);
    expect(close).toHaveBeenCalledOnce();
  });
  it('turns a computed colour into hex for the status bar', () => {
    expect(toHexColor('rgb(9, 14, 23)')).toBe('#090e17');
    expect(toHexColor('rgba(244, 246, 250, 1)')).toBe('#f4f6fa');
    expect(toHexColor('transparent')).toBe(null);
  });
});
