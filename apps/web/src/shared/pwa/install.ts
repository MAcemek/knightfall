import { useSyncExternalStore } from 'react';
import { INITIAL_INSTALL_STATE, installReducer, installView, isIosSafari, type InstallAction, type InstallPromptEvent, type InstallState, type InstallView } from './installLogic.ts';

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

/** Install-prompt state for Home's install card and the Settings page. */
export function useInstall(): { view: InstallView; install: () => Promise<void> } {
  const s = useSyncExternalStore(subscribe, () => state);
  const ios = typeof navigator !== 'undefined' && isIosSafari(navigator.userAgent, navigator.maxTouchPoints);
  return { view: installView(s, ios), install };
}
