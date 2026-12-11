import { useSyncExternalStore } from 'react';
import type { ReviewPuzzle } from '../db.ts';

/**
 * The record of the battle or club race that just ended, once IndexedDB has given it an id: the end screens
 * need the id for their "Review puzzles" button. `key` is the room id (1v1) or the race key (club).
 */
export interface SavedBattle {
  key: string;
  id: number;
  puzzles: ReviewPuzzle[];
}

let saved: SavedBattle | null = null;
const listeners = new Set<() => void>();

export function setSavedBattle(next: SavedBattle): void {
  saved = next;
  listeners.forEach((fn) => fn());
}

const subscribe = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** The saved record of this room/race, or null while it is still being written (or has no puzzles). */
export function useSavedBattle(key: string): SavedBattle | null {
  const snap = useSyncExternalStore(subscribe, () => saved, () => saved);
  return snap && snap.key === key && snap.puzzles.length ? snap : null;
}
