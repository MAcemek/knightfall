import { useSyncExternalStore } from 'react';
import { INITIAL_INSTALL_STATE, installReducer, installView, iosBrowser, countOpen, parseInstallMemory, recordDismissal, type InstallAction, type InstallMemory, type IosBrowser, type InstallPromptEvent, type InstallState, type InstallView } from './installLogic.ts';

const standaloneQuery = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(display-mode: standalone)') : null);

function isStandalone(): boolean {
  const iosStandalone = typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || (standaloneQuery()?.matches ?? false);
}

// One store for the whole app: Chrome fires `beforeinstallprompt` once per page load, so Home's card and the
// Settings section must share the event instead of each listening for it.
let state: InstallState = INITIAL_INSTALL_STATE;
const listeners = new Set<() => void>();

function dispatch(action: InstallAction): void {
  state = installReducer(state, action);
  listeners.forEach((fn) => fn());
}

/** Start listening (called once at startup, before the first render, so an early prompt event is not missed). */
export function watchInstall(): void {
  saveInstallMemory(countOpen(loadInstallMemory(), Date.now()));
  state = { ...state, installed: isStandalone() };
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    dispatch({ type: 'prompt-available', event: e as InstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => dispatch({ type: 'installed' }));
  standaloneQuery()?.addEventListener('change', () => dispatch({ type: 'standalone', value: isStandalone() }));
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function install(): Promise<void> {
  const ev = state.deferred;
  if (!ev) return;
  dispatch({ type: 'prompt-used' });
  await ev.prompt();
  await ev.userChoice;
}

const MEMORY_KEY = 'kf-install-prompt';

export function loadInstallMemory(): InstallMemory {
  try {
    return parseInstallMemory(localStorage.getItem(MEMORY_KEY));
  } catch {
    return parseInstallMemory(null);
  }
}

function saveInstallMemory(mem: InstallMemory): void {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(mem));
  } catch {
    /* private mode: the prompt may come back next visit */
  }
}

/** Remembers that the player closed the install prompt now ("Not now" or "Got it"), and returns the new memory. */
export function dismissInstallPrompt(): InstallMemory {
  const mem = recordDismissal(loadInstallMemory(), Date.now());
  saveInstallMemory(mem);
  return mem;
}

/** Install-prompt state for Home's install prompt and the Settings page. `browser` is set on iPhone and iPad. */
export function useInstall(): { view: InstallView; browser: IosBrowser | null; install: () => Promise<void> } {
  const s = useSyncExternalStore(subscribe, () => state);
  const browser = typeof navigator !== 'undefined' ? iosBrowser(navigator.userAgent, navigator.maxTouchPoints) : null;
  return { view: installView(s, browser !== null), browser, install };
}
