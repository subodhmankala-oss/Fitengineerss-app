import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'

// https://vite.dev/config/
export default defineConfig({
  define: {
    // The app can only register for push when built with its Firebase config
    // (git-ignored); without it Android crashes. See src/native/push.js.
    __NATIVE_PUSH__: JSON.stringify(existsSync(fileURLToPath(new URL('./android/app/google-services.json', import.meta.url)))),
  },
  plugins: [
    react(),
    VitePWA({
      // NOT just documentation: this is compiled into virtual:pwa-register.
      // Under 'autoUpdate' the plugin never calls onNeedRefresh and its
      // updateServiceWorker() is a no-op, which silently broke both the
      // update toast and the stale-tab "updating now" recovery from #46
      // until 2026-09-27. 'prompt' hands the waiting worker to
      // registerPWA.js, which decides when to apply it (see its UPDATE
      // POLICY note).
      registerType: 'prompt',
      // We hand-write the service worker (src/sw.js) so it can keep the
      // existing push-notification handlers; injectManifest just splices in
      // the precache list at build time instead of generating a SW from
      // scratch.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      injectManifest: {
        // App shell only: precache the hashed JS/CSS bundle, index.html, the
        // offline fallback, and small brand icons. Deliberately excludes
        // public/videos, background/slide art, and the iOS splash set —
        // those are large and non-critical (as is the 3D exercise player
        // with three.js, see src/utils/exercise3dPlayer.js), so they load on demand instead
        // of bloating the precache / install size.
        globPatterns: ['**/*.{js,css,html}', 'logo.png', 'favicon.svg', 'icons.svg', 'manifest.webmanifest', 'icons/icon-*.png'],
        globIgnores: ['**/videos/**', '**/splash/**', '**/screenshots/**', '**/background-*.png', '**/slide-*.png', '**/gym_bg.png', '**/exercise3dPlayer-*.js'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      // We already ship a hand-authored public/manifest.webmanifest linked
      // directly from index.html; don't let the plugin generate its own.
      manifest: false,
      injectRegister: false, // we register the SW ourselves in main.jsx for full control over the update flow
      devOptions: {
        enabled: false, // avoid SW caching confusion during local dev / HMR
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    // Placeholder Supabase settings so tests behave the same everywhere:
    // several code paths branch on isSupabaseConfigured, so without these
    // the suite depended on each developer's local .env (and failed in CI,
    // which has none). Placeholders also guarantee a test can never reach
    // the real project; anything network-bound must be mocked.
    env: {
      VITE_SUPABASE_URL: 'https://placeholder.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'placeholder-anon-key',
    },
    // The heaviest component tests (e.g. the exercise picker's first cold
    // render) took up to ~6s with the whole suite running in parallel,
    // tripping the 5s default intermittently; CI runners are slower still.
    testTimeout: 20000,
    // vite-plugin-pwa's `virtual:pwa-register` module only exists under the
    // real Vite build/dev pipeline, not vitest's transform — any test that
    // imports (even transitively, via pwa/registerPWA.js) a component using
    // it failed to load at all with "must be a file URL object... received
    // 'file:///@vite-plugin-pwa/virtual:pwa-register'". Redirect it to a
    // tiny no-op mock for tests only.
    alias: {
      'virtual:pwa-register': fileURLToPath(new URL('./src/test/mocks/virtualPwaRegister.js', import.meta.url)),
    },
    // Stale worktree checkouts under .claude/worktrees/ carry their own full
    // copies of every test file — without this, `vitest run <path>` matches
    // them too (by substring), so a single test file appears to run 2-3x
    // with duplicated results from old code.
    exclude: ['**/node_modules/**', '**/.claude/worktrees/**'],
  },
})
