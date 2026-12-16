// Push notifications inside the installed app.
//
// The app's web view has no browser Notification API, so installNativePush()
// supplies a small stand-in backed by the phone's own permission. Every
// existing screen (the welcome pop-up, the Profile and coach switches) then
// works unchanged, and utils/pushSubscription.js registers the phone's
// Firebase token instead of a browser subscription.
//
// __NATIVE_PUSH__ is set at build time (vite.config.js) only when the
// Firebase config file is present: without it, registering crashes Android.
import { PushNotifications } from '@capacitor/push-notifications';
import { nativePlatform } from './platform.js';

/* global __NATIVE_PUSH__ */
const PERMISSION_KEY = 'nativeNotifPermission';
const TOKEN_KEY = 'nativePushToken';

// iPhone: always (Apple's own push, see api/_apns.js). Android: only when the
// build has the Firebase config file.
export const nativePushReady = () => {
  const platform = nativePlatform();
  if (platform === 'ios') return true;
  return typeof __NATIVE_PUSH__ !== 'undefined' && !!__NATIVE_PUSH__ && platform === 'android';
};

// Capacitor says prompt / prompt-with-rationale / granted / denied.
export const toBrowserPermission = (receive) =>
  (receive === 'granted' || receive === 'denied' ? receive : 'default');

function setPermission(receive) {
  const next = toBrowserPermission(receive);
  const changed = window.Notification.permission !== next;
  window.Notification.permission = next;
  try { localStorage.setItem(PERMISSION_KEY, next); } catch { /* storage blocked */ }
  return { next, changed };
}

async function refreshPermission() {
  const { receive } = await PushNotifications.checkPermissions();
  if (!setPermission(receive).changed) return;
  window.dispatchEvent(new Event('notificationPermissionChanged'));
  // The welcome pop-up re-reads the permission on focus.
  window.dispatchEvent(new Event('focus'));
}

// Notification taps. A tap can arrive before the app's screens exist (it was
// closed), so the last one is held until App.jsx asks.
let onTap = null;
let heldUrl = null;

export function onNotificationTap(handler) {
  onTap = handler;
  if (handler && heldUrl) {
    const url = heldUrl;
    heldUrl = null;
    handler(url);
  }
}

// Only links inside the app: "/?tab=home", never another website.
export const safeAppPath = (url) =>
  (typeof url === 'string' && /^\/(?![/\\])/.test(url) ? url : '/');

export function handleTap(url) {
  const path = safeAppPath(url);
  if (onTap) onTap(path);
  else heldUrl = path;
}

export function installNativePush() {
  if (!nativePushReady()) return;
  let saved = 'default';
  try { saved = localStorage.getItem(PERMISSION_KEY) || 'default'; } catch { /* storage blocked */ }
  // Constructing one does nothing: the phone shows real pushes itself.
  window.Notification = class {
    static permission = saved;
    static async requestPermission() {
      const { receive } = await PushNotifications.requestPermissions();
      return setPermission(receive).next;
    }
    close() {}
  };
  PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => handleTap(notification?.data?.url));
  PushNotifications.createChannel({ id: 'coach', name: 'Coach and workouts', importance: 5, vibration: true }).catch(() => {});
  refreshPermission().catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshPermission().catch(() => {});
  });
}

export const savedPushToken = () => {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
};

// Resolves this phone's push token (Apple's on iPhone, Firebase's on Android).
export async function registerPhone() {
  let handles = [];
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Phone registration timed out.')), 20000);
      const done = (fn) => (value) => { clearTimeout(timer); fn(value); };
      Promise.all([
        PushNotifications.addListener('registration', done(({ value }) => {
          try { localStorage.setItem(TOKEN_KEY, value); } catch { /* storage blocked */ }
          resolve(value);
        })),
        PushNotifications.addListener('registrationError', done((e) => reject(new Error(e?.error || 'Phone registration failed.')))),
      ]).then((added) => { handles = added; return PushNotifications.register(); }).catch(done(reject));
    });
  } finally {
    handles.forEach((h) => h.remove());
  }
}

export async function unregisterPhone() {
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ }
  await PushNotifications.unregister();
}

// iPhone tokens are Apple's (hex); Android tokens are Firebase's.
export const phoneSubscription = (token, platform = nativePlatform()) => (platform === 'ios'
  ? { endpoint: `apns:${token}`, apnsToken: token, platform }
  : { endpoint: `fcm:${token}`, fcmToken: token, platform });
