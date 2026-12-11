// Install-prompt state for the install card on Home and the "Install Knightfall" section in Settings. Pure logic, no DOM access.

/** The non-standard event Chromium fires when the app is installable. */
export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

export interface InstallState {
  /** The deferred browser prompt, when one is available. */
  deferred: InstallPromptEvent | null;
  /** Running as an installed app (display-mode: standalone). */
  installed: boolean;
}

export const INITIAL_INSTALL_STATE: InstallState = { deferred: null, installed: false };

export type InstallAction =
  | { type: 'prompt-available'; event: InstallPromptEvent }
  | { type: 'prompt-used' }
  | { type: 'installed' }
  | { type: 'standalone'; value: boolean };

export function installReducer(state: InstallState, action: InstallAction): InstallState {
  switch (action.type) {
    case 'prompt-available':
      return state.installed ? state : { ...state, deferred: action.event };
    case 'prompt-used':
      // A deferred prompt can only be shown once.
      return { ...state, deferred: null };
    case 'installed':
      return { deferred: null, installed: true };
    case 'standalone':
      return action.value ? { deferred: null, installed: true } : { ...state, installed: false };
  }
}

export type IosBrowser = 'safari' | 'chrome';

/**
 * The iPhone/iPad browser the player is in, when it can add to the home screen: Safari, or Chrome (iOS 16.4+ has
 * Share > Add to Home Screen in its address bar menu). Other iOS browsers return null.
 */
export function iosBrowser(userAgent: string, maxTouchPoints = 0): IosBrowser | null {
  const ios = /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  if (!ios) return null;
  if (/CriOS/.test(userAgent)) return 'chrome';
  return !/FxiOS|EdgiOS|OPiOS/.test(userAgent) && /Safari/.test(userAgent) ? 'safari' : null;
}

/** What the install card and the Settings section should show. */
export type InstallView = 'installed' | 'prompt' | 'ios-hint' | 'none';

export function installView(state: InstallState, ios: boolean): InstallView {
  if (state.installed) return 'installed';
  if (state.deferred) return 'prompt';
  if (ios) return 'ios-hint';
  return 'none';
}

/** The two steps to add Knightfall to the home screen on an iPhone or iPad, worded for the browser. */
export function iosInstallSteps(browser: IosBrowser): [string, string] {
  const share =
    browser === 'chrome'
      ? 'Tap the Share button (a square with an up arrow) in the address bar, or open the \u22EF menu and choose Share.'
      : 'Tap the Share button (a square with an up arrow). On newer iPhones it is under the \u22EF menu.';
  return [share, 'Scroll down and tap Add to Home Screen.'];
}

/** The same steps as one sentence, for Settings. */
export function iosInstallText(browser: IosBrowser): string {
  return iosInstallSteps(browser)
    .map((step, i) => `${i + 1}. ${step}`)
    .join(' ');
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Quiet time after "Not now" (Android and desktop) and after "Got it" (iPhone). */
export const SNOOZE_MS = { prompt: 7 * DAY_MS, 'ios-hint': 30 * DAY_MS } as const;
/** After this many dismissals the prompt never comes back (Settings still has the install button). */
export const MAX_DISMISSALS = 3;
/** The prompt waits for the player's second visit, so a first-time visitor (who gets the tour) is not interrupted. */
export const MIN_OPENS = 2;

/** What is remembered between visits for the install prompt. */
export interface InstallMemory {
  /** Days on which the app was opened, counted once per day. */
  opens: number;
  /** Local calendar day of the last counted open, as a string; '' before the first. */
  lastOpenDay: string;
  lastDismissedAt: number | null;
  dismissals: number;
}

export const EMPTY_INSTALL_MEMORY: InstallMemory = { opens: 0, lastOpenDay: '', lastDismissedAt: null, dismissals: 0 };

const dayOf = (now: number) => {
  const d = new Date(now);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

/** Counts an app open, at most once per calendar day. */
export function countOpen(mem: InstallMemory, now: number): InstallMemory {
  const day = dayOf(now);
  return day === mem.lastOpenDay ? mem : { ...mem, opens: mem.opens + 1, lastOpenDay: day };
}

export function recordDismissal(mem: InstallMemory, now: number): InstallMemory {
  return { ...mem, dismissals: mem.dismissals + 1, lastDismissedAt: now };
}

/** Reads saved memory; anything malformed counts as nothing saved. */
export function parseInstallMemory(raw: string | null): InstallMemory {
  try {
    const o = JSON.parse(raw ?? 'null') as Record<string, unknown> | null;
    if (typeof o !== 'object' || o === null) return EMPTY_INSTALL_MEMORY;
    const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
    return {
      opens: count(o.opens),
      lastOpenDay: typeof o.lastOpenDay === 'string' ? o.lastOpenDay : '',
      lastDismissedAt: typeof o.lastDismissedAt === 'number' && Number.isFinite(o.lastDismissedAt) ? o.lastDismissedAt : null,
      dismissals: count(o.dismissals),
    };
  } catch {
    return EMPTY_INSTALL_MEMORY;
  }
}

/** Whether to show the install prompt now: installable, not a first visit, not asked too often or too recently. */
export function shouldShowInstallPrompt(a: { view: InstallView; opens: number; lastDismissedAt: number | null; dismissals: number; now: number }): boolean {
  if (a.view !== 'prompt' && a.view !== 'ios-hint') return false;
  if (a.opens < MIN_OPENS || a.dismissals >= MAX_DISMISSALS) return false;
  return a.lastDismissedAt === null || a.now - a.lastDismissedAt >= SNOOZE_MS[a.view];
}
