import { describe, it, expect, vi } from 'vitest';
import { toBrowserPermission, safeAppPath, handleTap, onNotificationTap, phoneSubscription, nativePushReady, installNativePush } from './push.js';

describe('native push', () => {
  it('stays off on the website', () => {
    const before = window.Notification;
    installNativePush();
    expect(nativePushReady()).toBe(false);
    expect(window.Notification).toBe(before);
  });

  it('maps the phone permission to the browser words the screens use', () => {
    expect(['prompt', 'prompt-with-rationale', 'granted', 'denied'].map(toBrowserPermission)).toEqual(['default', 'default', 'granted', 'denied']);
  });

  it('only opens links inside the app', () => {
    expect(safeAppPath('/?tab=workouts')).toBe('/?tab=workouts');
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:1', undefined]) expect(safeAppPath(bad)).toBe('/');
  });

  it('holds a tap until the app is ready, and delivers it once', () => {
    const first = vi.fn(), second = vi.fn();
    handleTap('/?tab=profile');
    onNotificationTap(first);
    onNotificationTap(second);
    expect(first).toHaveBeenCalledExactlyOnceWith('/?tab=profile');
    expect(second).not.toHaveBeenCalled();
    onNotificationTap(null);
  });

  it('stores the phone as an fcm endpoint', () => {
    expect(phoneSubscription('abc')).toMatchObject({ endpoint: 'fcm:abc', fcmToken: 'abc' });
  });

  it('stores an iPhone as an apns endpoint', () => {
    expect(phoneSubscription('a1b2', 'ios')).toEqual({ endpoint: 'apns:a1b2', apnsToken: 'a1b2', platform: 'ios' });
  });
});
