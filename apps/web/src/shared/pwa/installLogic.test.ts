import { describe, expect, it } from 'vitest';
import { countOpen, EMPTY_INSTALL_MEMORY, INITIAL_INSTALL_STATE, installReducer, installView, iosBrowser, iosInstallSteps, iosInstallText, parseInstallMemory, recordDismissal, shouldShowInstallPrompt, type InstallPromptEvent } from './installLogic.ts';

const fakeEvent = { prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'accepted' as const }) } as unknown as InstallPromptEvent;

describe('installReducer', () => {
  it('stores the deferred prompt and clears it once used', () => {
    const a = installReducer(INITIAL_INSTALL_STATE, { type: 'prompt-available', event: fakeEvent });
    expect(a.deferred).toBe(fakeEvent);
    expect(installReducer(a, { type: 'prompt-used' }).deferred).toBeNull();
  });

  it('marks installed and drops the prompt', () => {
    const a = installReducer(INITIAL_INSTALL_STATE, { type: 'prompt-available', event: fakeEvent });
    expect(installReducer(a, { type: 'installed' })).toEqual({ deferred: null, installed: true });
  });

  it('ignores a prompt once installed', () => {
    const s = installReducer(INITIAL_INSTALL_STATE, { type: 'standalone', value: true });
    expect(installReducer(s, { type: 'prompt-available', event: fakeEvent }).deferred).toBeNull();
  });

  it('tracks standalone display mode changes', () => {
    const on = installReducer(INITIAL_INSTALL_STATE, { type: 'standalone', value: true });
    expect(on.installed).toBe(true);
    expect(installReducer(on, { type: 'standalone', value: false }).installed).toBe(false);
  });
});

describe('iosBrowser', () => {
  const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const chromeIos = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1';
  const firefoxIos = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/120.0 Mobile/15E148 Safari/605.1.15';
  const android = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';
  const ipadOs = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

  it('detects iPhone Safari and Chrome on iOS', () => {
    expect(iosBrowser(safari)).toBe('safari');
    expect(iosBrowser(chromeIos)).toBe('chrome');
  });
  it('rejects other iOS browsers, Android and desktop', () => {
    expect(iosBrowser(firefoxIos)).toBeNull();
    expect(iosBrowser(android)).toBeNull();
  });
  it('detects iPadOS desktop-mode Safari by touch points only', () => {
    expect(iosBrowser(ipadOs, 5)).toBe('safari');
    expect(iosBrowser(ipadOs, 0)).toBeNull();
  });
});

describe('iosInstallSteps', () => {
  it('has two steps per browser, naming Share and Add to Home Screen', () => {
    for (const b of ['safari', 'chrome'] as const) {
      const [one, two] = iosInstallSteps(b);
      expect(one).toContain('Share');
      expect(two).toContain('Add to Home Screen');
      expect(iosInstallText(b)).toBe(`1. ${one} 2. ${two}`);
    }
  });
  it('points Chrome at the address bar and Safari at the menu', () => {
    expect(iosInstallSteps('chrome')[0]).toContain('address bar');
    expect(iosInstallSteps('safari')[0]).toContain('newer iPhones');
  });
});

describe('install prompt timing', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const now = Date.UTC(2026, 5, 20, 12);
  const base = { view: 'prompt' as const, opens: 2, lastDismissedAt: null, dismissals: 0, now };

  it('shows on the second open for an installable app', () => {
    expect(shouldShowInstallPrompt(base)).toBe(true);
    expect(shouldShowInstallPrompt({ ...base, view: 'ios-hint' })).toBe(true);
  });
  it('never on a first visit, when installed, or when not installable', () => {
    expect(shouldShowInstallPrompt({ ...base, opens: 1 })).toBe(false);
    expect(shouldShowInstallPrompt({ ...base, opens: 0 })).toBe(false);
    expect(shouldShowInstallPrompt({ ...base, view: 'installed' })).toBe(false);
    expect(shouldShowInstallPrompt({ ...base, view: 'none' })).toBe(false);
  });
  it('waits 7 days after Not now and 30 after Got it', () => {
    expect(shouldShowInstallPrompt({ ...base, dismissals: 1, lastDismissedAt: now - 6 * DAY })).toBe(false);
    expect(shouldShowInstallPrompt({ ...base, dismissals: 1, lastDismissedAt: now - 7 * DAY })).toBe(true);
    const ios = { ...base, view: 'ios-hint' as const, dismissals: 1 };
    expect(shouldShowInstallPrompt({ ...ios, lastDismissedAt: now - 29 * DAY })).toBe(false);
    expect(shouldShowInstallPrompt({ ...ios, lastDismissedAt: now - 30 * DAY })).toBe(true);
  });
  it('a third dismissal hides it for good', () => {
    expect(shouldShowInstallPrompt({ ...base, dismissals: 2, lastDismissedAt: now - 400 * DAY })).toBe(true);
    expect(shouldShowInstallPrompt({ ...base, dismissals: 3, lastDismissedAt: now - 400 * DAY })).toBe(false);
  });
});

describe('install memory', () => {
  const noon = new Date(2026, 5, 20, 12).getTime();
  it('counts an open once per calendar day', () => {
    const first = countOpen(EMPTY_INSTALL_MEMORY, noon);
    expect(first.opens).toBe(1);
    expect(countOpen(first, noon + 60_000)).toBe(first);
    expect(countOpen(first, new Date(2026, 5, 21, 8).getTime()).opens).toBe(2);
  });
  it('records a dismissal', () => {
    const m = recordDismissal(EMPTY_INSTALL_MEMORY, noon);
    expect(m).toMatchObject({ dismissals: 1, lastDismissedAt: noon });
    expect(recordDismissal(m, noon + 1).dismissals).toBe(2);
  });
  it('round-trips through JSON and survives junk', () => {
    const m = recordDismissal(countOpen(EMPTY_INSTALL_MEMORY, noon), noon);
    expect(parseInstallMemory(JSON.stringify(m))).toEqual(m);
    expect(parseInstallMemory(null)).toEqual(EMPTY_INSTALL_MEMORY);
    expect(parseInstallMemory('not json')).toEqual(EMPTY_INSTALL_MEMORY);
    expect(parseInstallMemory('{"opens":-4,"dismissals":"x","lastDismissedAt":"y"}')).toEqual(EMPTY_INSTALL_MEMORY);
  });
});

describe('installView', () => {
  it('prefers installed, then prompt, then the iOS hint', () => {
    const withPrompt = installReducer(INITIAL_INSTALL_STATE, { type: 'prompt-available', event: fakeEvent });
    expect(installView({ deferred: null, installed: true }, true)).toBe('installed');
    expect(installView(withPrompt, true)).toBe('prompt');
    expect(installView(INITIAL_INSTALL_STATE, true)).toBe('ios-hint');
    expect(installView(INITIAL_INSTALL_STATE, false)).toBe('none');
  });
});
