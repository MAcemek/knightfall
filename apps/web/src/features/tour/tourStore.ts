import { useSyncExternalStore } from 'react';
import { getKV, KEYS, setKV } from '../../shared/db.ts';
import { isTourState, type TourState } from './tourLogic.ts';

/** Whether the tour is on screen, and the saved record of it being finished or skipped. */

let open = false;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function startTour(): void {
  if (open) return;
  open = true;
  emit();
}

export function useTourOpen(): boolean {
  return useSyncExternalStore(subscribe, () => open);
}

/** Closes the tour and remembers how it ended. Storage errors are ignored: the tour is only a convenience. */
export function endTour(status: TourState['status']): void {
  open = false;
  emit();
  void setKV(KEYS.tourState, { status, at: Date.now() } satisfies TourState).catch(() => {});
}

export async function getTourState(): Promise<TourState | null> {
  try {
    const v = await getKV<unknown>(KEYS.tourState, null);
    return isTourState(v) ? v : null;
  } catch {
    return null;
  }
}
