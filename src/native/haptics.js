// A small tap you can feel at key moments (set ticked, workout saved, a hold
// that fired). In the installed app it uses the phone's haptic engine (the
// iPhone has no navigator.vibrate); on the website it falls back to
// navigator.vibrate where the browser has it (Android Chrome).
import { isNativeApp } from './platform.js';

const WEB_MS = { light: 12, medium: 30, success: [15, 60, 25] };
let plugin = null;

function loadPlugin() {
  if (!plugin) plugin = import('@capacitor/haptics').catch(() => null);
  return plugin;
}

export function buzz(kind = 'light') {
  try {
    if (isNativeApp()) {
      loadPlugin().then((mod) => {
        if (!mod) return;
        const { Haptics, ImpactStyle, NotificationType } = mod;
        const done = kind === 'success'
          ? Haptics.notification({ type: NotificationType.Success })
          : Haptics.impact({ style: kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light });
        done.catch(() => {});
      });
      return;
    }
    navigator.vibrate?.(WEB_MS[kind] ?? WEB_MS.light);
  } catch { /* not supported */ }
}
