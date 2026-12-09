import { describe, expect, it } from 'vitest';
import { browserLabel, deviceLabel, problemReport } from './reportLogic.ts';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_INSTAGRAM =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const ANDROID_SAMSUNG =
  'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36';
const IPAD_DESKTOP_MODE = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const WINDOWS_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';

describe('deviceLabel', () => {
  it('names the kind of device', () => {
    expect(deviceLabel(IPHONE_SAFARI, 5)).toBe('iPhone (iOS 18.1)');
    expect(deviceLabel(ANDROID_CHROME, 5)).toBe('Android 14');
    expect(deviceLabel(IPAD_DESKTOP_MODE, 5)).toBe('iPad');
    expect(deviceLabel(IPAD_DESKTOP_MODE, 0)).toBe('Mac');
    expect(deviceLabel(WINDOWS_EDGE, 0)).toBe('Windows');
  });
});

describe('deviceLabel with client hints', () => {
  // Chrome on Android freezes the version at 10 and the model at "K" in the user agent; the hints have the real ones.
  const REDUCED = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
  it('uses the real Android version and model when Chrome gives them', () => {
    expect(deviceLabel(REDUCED, 5, { platformVersion: '14.0.0', model: 'Pixel 7' })).toBe('Android 14 (Pixel 7)');
    expect(deviceLabel(REDUCED, 5, { platformVersion: '15.0.0', model: '' })).toBe('Android 15');
  });
  it('falls back to the user agent without hints', () => {
    expect(deviceLabel(REDUCED, 5)).toBe('Android 10');
    expect(deviceLabel(REDUCED, 5, {})).toBe('Android 10');
  });
});

describe('browserLabel', () => {
  it('names the browser, and an app that opened the link in its own browser', () => {
    expect(browserLabel(IPHONE_SAFARI)).toBe('Safari');
    expect(browserLabel(IPHONE_INSTAGRAM)).toBe('Instagram in-app browser');
    expect(browserLabel(ANDROID_CHROME)).toBe('Chrome 131');
    expect(browserLabel(ANDROID_SAMSUNG)).toBe('Samsung Internet');
    expect(browserLabel(WINDOWS_EDGE)).toBe('Edge');
  });
});

describe('problemReport', () => {
  it('puts a place to describe the problem first, then the details', () => {
    const text = problemReport({
      build: 'abc1234',
      at: new Date(2026, 11, 9, 14, 3),
      userAgent: IPHONE_SAFARI,
      maxTouchPoints: 5,
      installed: true,
      screen: { width: 390, height: 844 },
      online: true,
      server: 'online',
    });
    expect(text.split('\n').slice(0, 3)).toEqual(['Knightfall problem report', '', 'What happened:']);
    expect(text).toContain('Version: abc1234');
    expect(text).toContain('Time: 2026-12-09 14:03');
    expect(text).toContain('Device: iPhone (iOS 18.1) · Safari · installed app');
    expect(text).toContain('Screen: 390×844');
    expect(text).toContain('Internet: online · battle server online');
    expect(text).toContain(`Browser: ${IPHONE_SAFARI}`);
  });

  it('says when it runs in a browser tab and offline', () => {
    const text = problemReport({
      build: 'dev',
      at: new Date(2026, 0, 2, 3, 4),
      userAgent: ANDROID_CHROME,
      maxTouchPoints: 5,
      installed: false,
      screen: { width: 412, height: 915 },
      online: false,
      server: 'offline',
    });
    expect(text).toContain('Device: Android 14 · Chrome 131 · browser tab');
    expect(text).toContain('Internet: offline · battle server offline');
    expect(text).toContain('Time: 2026-01-02 03:04');
  });
});
