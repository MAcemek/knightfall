import type { Glicko } from '@knightfall/core';
import { db, getKV, KEYS, setKV } from '../../shared/db.ts';
import { shouldOfferStartLevel, startRating, type StartLevel } from './startLevel.ts';

/** False when storage is unavailable: the choice is skipped. */
export async function shouldAskStartLevel(): Promise<boolean> {
  try {
    const [count, saved] = await Promise.all([db.attempts.where('mode').equals('rated').count(), getKV<Glicko | null>(KEYS.puzzleRating, null)]);
    return shouldOfferStartLevel(count, saved);
  } catch {
    return false;
  }
}

export async function saveStartLevel(level: StartLevel): Promise<void> {
  try {
    await setKV(KEYS.puzzleRating, startRating(level));
  } catch {
    /* keep the default rating */
  }
}
