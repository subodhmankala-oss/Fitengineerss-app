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

// App Review (guideline 4.8) doesn't allow Google sign-in in an iPhone app
// without Sign in with Apple beside it, so the iPhone app offers email only.
export const offersGoogleSignIn = () => nativePlatform() !== 'ios';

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

// Returns true when something in the app used the Back press: the open sheet
// closed, or a screen listening for 'native-back' called preventDefault().
export function handleNativeBack(doc = document) {
  const dialogs = [...doc.querySelectorAll('[role="dialog"], [aria-modal="true"]')].filter((d) => d.getClientRects().length);
  const dialog = dialogs.at(-1);
  if (dialog) {
    const close = dialog.querySelector('button[aria-label^="Close"]');
    // No close button (a required pop-up): leave it open, and let Back
    // minimise the app so nobody is stuck.
    if (!close) return false;
    close.click();
    return true;
  }
  return !window.dispatchEvent(new Event('native-back', { cancelable: true }));
}

// "rgb(9, 14, 23)" -> "#090e17" (StatusBar wants hex).
export function toHexColor(css) {
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css || '');
  if (!m) return null;
  return `#${m.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
}

// iPhone: WebKit reports env(safe-area-inset-*) as 0 while the keyboard is
// open, which would drop the app under the clock mid-typing. So the insets
// are measured with the keyboard closed and pinned as --sat/--sab (px) for
// index.css. The app is portrait-only, so they never change after that.
export function keepSafeAreaInsets() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;'
    + 'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  const measure = () => {
    if (document.documentElement.classList.contains('keyboard-open')) return;
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    const top = parseFloat(cs.paddingTop) || 0;
    const bottom = parseFloat(cs.paddingBottom) || 0;
    probe.remove();
    if (top > 0) document.documentElement.style.setProperty('--sat', `${top}px`);
    if (bottom > 0) document.documentElement.style.setProperty('--sab', `${bottom}px`);
  };
  // viewport-fit=cover takes effect on the next layout.
  requestAnimationFrame(measure);
  window.addEventListener('resize', measure);
  window.addEventListener('pageshow', measure);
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
    // The strip behind the clock takes the screen's own colour, with clock
    // text that reads on it. iPhone: the page runs edge to edge
    // (viewport-fit=cover, app only) and index.css pads body by the safe
    // areas, so the strip IS the page background. Android: the web view sits
    // below the bar and the bar is painted to match.
    if (nativePlatform() === 'ios') {
      const meta = document.querySelector('meta[name="viewport"]');
      if (meta && !/viewport-fit=cover/.test(meta.content)) meta.content += ', viewport-fit=cover';
      keepSafeAreaInsets();
    } else {
      StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
    }
    const paintStatusBar = () => {
      const dark = document.documentElement.getAttribute('data-theme') !== 'light';
      // Capacitor's names are about the background: Style.Dark = white text.
      StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {});
      if (nativePlatform() === 'android') {
        const bg = getComputedStyle(document.body).backgroundColor;
        const hex = toHexColor(bg);
        if (hex) StatusBar.setBackgroundColor({ color: hex }).catch(() => {});
      }
    };
    paintStatusBar();
    new MutationObserver(paintStatusBar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    SplashScreen.hide().catch(() => {});
    // Android Back. The app keeps its screens in React state rather than the
    // browser history, so first offer the press to the app (see handleNativeBack);
    // if nothing used it, go to the phone's home screen. Minimise, not exit:
    // exiting would close a workout that is being logged.
    App.addListener('backButton', () => {
      if (!handleNativeBack()) App.minimizeApp();
    });
  } catch {
    /* plugin missing in this build: the app still works */
  }
}
