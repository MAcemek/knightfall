import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

/**
 * Battle tests: real Chrome and WebKit (Safari engine) windows play friend battles, club races and a club assignment
 * against a real battle server.
 * Everything runs on its own ports (battle server 8788, built web app 4174), so `npm run dev` (5173/8787)
 * can stay open. Run from the repo root with `npm run e2e`.
 */
const root = fileURLToPath(new URL('../..', import.meta.url));
const SERVER_PORT = '8788';
const WEB_PORT = '4174';
const ci = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  workers: 1,
  fullyParallel: false,
  retries: ci ? 1 : 0,
  forbidOnly: ci,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', testIgnore: ['phone.spec.ts', 'cross-device.spec.ts', 'assignments.spec.ts', 'sync.spec.ts'], use: { channel: 'chrome', viewport: { width: 1280, height: 800 } } },
    {
      name: 'phone',
      testMatch: ['phone.spec.ts', 'features.spec.ts'],
      use: { channel: 'chrome', viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    },
    {
      // A small phone (360x640): the same flow, to catch what only breaks on the shortest screens.
      name: 'phone-small',
      testMatch: ['phone.spec.ts', 'features.spec.ts'],
      use: { channel: 'chrome', viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    },
    // iPhone: Safari's engine (WebKit) with an iPhone 13 screen, the same phone flow.
    { name: 'iphone', testMatch: ['phone.spec.ts', 'features.spec.ts'], use: { ...devices['iPhone 13'] } },
    // The desktop flows on WebKit too, so every battle and club path is checked in Safari's engine.
    { name: 'webkit', testIgnore: ['phone.spec.ts', 'cross-device.spec.ts', 'assignments.spec.ts', 'sync.spec.ts'], use: { browserName: 'webkit', viewport: { width: 1280, height: 800 } } },
    // An Android phone (Chrome) and an iPhone (WebKit) together: a battle, a club race, a club assignment.
    { name: 'android-vs-iphone', testMatch: ['cross-device.spec.ts', 'assignments.spec.ts', 'sync.spec.ts'] },
  ],
  webServer: [
    {
      command: 'npm run start -w @knightfall/server',
      cwd: root,
      env: { KF_SERVER_PORT: SERVER_PORT },
      url: `http://localhost:${SERVER_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // A production build, served by `vite preview`, which reuses the dev proxy (/ws and /api go to the test server).
      command: `npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${WEB_PORT} --strictPort`,
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      env: { KF_SERVER_PORT: SERVER_PORT, VITE_BATTLE_URL: '' },
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 240_000,
    },
  ],
});
