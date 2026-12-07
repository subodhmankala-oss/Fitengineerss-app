// Native app (Capacitor) glue. The iOS/Android apps ship the same `vite build`
// as the website, but the page is served from inside the app itself
// (https://app.fitengineers on Android, capacitor://app.fitengineers on iOS),
// not from Vercel. Two things follow from that:
//
// 1. A relative fetch('/api/...') would hit the app's own bundled files, not
//    the Vercel functions. installNativeFetch() rewrites those calls to the
//    real server so the ~50 call sites can stay as they are.
// 2. window.location.origin is the in-app address, which means nothing to
//    anyone else. Any link that leaves the phone (share links, WhatsApp
//    messages, password-reset emails) must use publicOrigin() instead.
import { Capacitor } from '@capacitor/core';

// The live website. VITE_APP_ORIGIN lets a test build point at a preview.
export const APP_ORIGIN = (import.meta.env.VITE_APP_ORIGIN || 'https://fitengineerss-app.vercel.app').replace(/\/$/, '');

export const isNativeApp = () => {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
};

export const nativePlatform = () => {
  try { return Capacitor.getPlatform(); } catch { return 'web'; }
};

// Origin for links other people (or the email inbox) will open.
export const publicOrigin = () => (isNativeApp() ? APP_ORIGIN : window.location.origin);

// Paths served by Vercel, not by the bundled app.
const SERVER_PATH = /^\/(api|w)\//;

export function toServerUrl(input, origin = APP_ORIGIN) {
  if (typeof input === 'string' && SERVER_PATH.test(input)) return origin + input;
  return input;
}

export function installNativeFetch() {
  if (!isNativeApp() || window.__feNativeFetch) return;
  const original = window.fetch.bind(window);
  window.__feNativeFetch = true;
  window.fetch = (input, init) => {
    if (typeof input === 'string') return original(toServerUrl(input), init);
    if (input instanceof URL) return original(input, init);
    if (input instanceof Request) {
      const u = new URL(input.url);
      if (u.origin === window.location.origin && SERVER_PATH.test(u.pathname)) {
        return original(new Request(APP_ORIGIN + u.pathname + u.search, input), init);
      }
    }
    return original(input, init);
  };
}

// Status bar, splash and Android back button. Loaded lazily so the website
// never downloads these plugins.
export async function initNativeShell() {
  if (!isNativeApp()) return;
  document.documentElement.classList.add('native-app', `native-${nativePlatform()}`);
  try {
    const [{ StatusBar, Style }, { SplashScreen }, { App }] = await Promise.all([
      import('@capacitor/status-bar'),
      import('@capacitor/splash-screen'),
      import('@capacitor/app'),
    ]);
    // Keep the web view below the status bar (no edge-to-edge), matching how
    // index.html already lays out the PWA without viewport-fit=cover.
    StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
    StatusBar.setStyle({ style: Style.Light }).catch(() => {});
    SplashScreen.hide().catch(() => {});
    // Android hardware back: go back in history if there is any, otherwise
    // leave the app instead of doing nothing.
    App.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) window.history.back();
      else App.exitApp();
    });
  } catch {
    /* plugin missing in this build: the app still works */
  }
}
