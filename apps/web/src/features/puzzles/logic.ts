import { MAX_BUCKET, MIN_BUCKET, puzzleRatingChange, type Glicko } from '@knightfall/core';
import type { StreakState } from '../../shared/db.ts';

/** Pure rules for rated puzzles (no React, no IndexedDB) so they are easy to unit-test. */

export interface RatedOutcome {
  /** Glicko to persist (unchanged when no rating applies). */
  next: Glicko;
  /** Rounded change shown to the player. */
  delta: number;
  /** Whether the rating actually moved (false for hinted solves). */
  applied: boolean;
  /** A clean solve: first try, no hints. */
  clean: boolean;
}

/**
 * Rating rules:
 *  - clean solve      → Glicko gain
 *  - solve with hints → no change (delta 0)
 *  - failure          → Glicko loss (always applied, hints or not)
 */
export function ratedOutcome(player: Glicko, puzzleRating: number, solved: boolean, hintsUsed: number): RatedOutcome {
  if (solved && hintsUsed > 0) return { next: player, delta: 0, applied: false, clean: false };
  const { next, delta } = puzzleRatingChange(player, puzzleRating, solved);
  return { next, delta, applied: true, clean: solved };
}

/** A rated puzzle that was shown but has no outcome yet. */
export interface PendingRated {
  puzzleId: string;
  puzzleRating: number;
  themes?: string[];
  at: number;
  /** The difficulty it was picked at. Absent means Normal. */
  difficulty?: Difficulty;
  /** A move was found, a wrong one tried or a hint taken. Absent on an untouched puzzle (and on markers from older versions). */
  touched?: boolean;
}

/**
 * What happens to a rated puzzle that was left: an untouched one waits (the same puzzle comes back, so leaving is
 * no way to skip a hard one), one that was started counts as a miss (so a hint cannot be taken back by leaving).
 */
export function pendingAction(pending: PendingRated | null): 'none' | 'resume' | 'miss' {
  if (!pending) return 'none';
  return pending.touched ? 'miss' : 'resume';
}

export interface StreakStep {
  streak: StreakState;
  /** +1 happened. */
  incremented: boolean;
  /** Streak was broken (was > 0, now 0). */
  broken: boolean;
  /** Multiple of 5 reached by this increment. */
  milestone: boolean;
  /** Current passed the previous best (only celebrated from 3 upward to avoid noise on a fresh profile). */
  newBest: boolean;
}

/** Solve-streak transition: +1 on clean solve, reset on fail, unchanged on a hinted solve. */
export function nextStreak(prev: StreakState, solved: boolean, clean: boolean): StreakStep {
  if (!solved) {
    return { streak: { current: 0, best: prev.best }, incremented: false, broken: prev.current > 0, milestone: false, newBest: false };
  }
  if (!clean) return { streak: prev, incremented: false, broken: false, milestone: false, newBest: false };
  const current = prev.current + 1;
  const best = Math.max(prev.best, current);
  return {
    streak: { current, best },
    incremented: true,
    broken: false,
    milestone: current % 5 === 0,
    newBest: current > prev.best && current >= 3,
  };
}

// Theme helpers live in shared/themes.ts (also used by Train and Stats); re-exported for existing imports.
export { sortThemes, themeLabel } from '../../shared/themes.ts';

/** Glicko RD above this reads as "provisional". */
export const PROVISIONAL_RD = 110;

/** Puzzle difficulty relative to the player's puzzle rating. Shared by the Puzzles page and theme training. */
export type Difficulty = 'easiest' | 'easier' | 'normal' | 'harder' | 'hardest';

export const DIFFICULTIES: readonly { id: Difficulty; label: string; offset: number }[] = [
  { id: 'easiest', label: 'Easiest', offset: -600 },
  { id: 'easier', label: 'Easier', offset: -300 },
  { id: 'normal', label: 'Normal', offset: 0 },
  { id: 'harder', label: 'Harder', offset: 300 },
  { id: 'hardest', label: 'Hardest', offset: 600 },
];

export function parseDifficulty(raw: unknown): Difficulty {
  return DIFFICULTIES.find((d) => d.id === raw)?.id ?? 'normal';
}

export function difficultyOffset(d: Difficulty): number {
  return DIFFICULTIES.find((x) => x.id === d)?.offset ?? 0;
}

/** The rating to pick puzzles at: the player's rating shifted by the difficulty, kept inside the puzzle set. */
export function targetRating(playerRating: number, d: Difficulty): number {
  return Math.max(MIN_BUCKET, Math.min(MAX_BUCKET, Math.round(playerRating + difficultyOffset(d))));
}

/** Whether a puzzle picked (waiting or prefetched) at `picked` still suits `now`. No tag means Normal. */
export function stillFits(picked: Difficulty | undefined, now: Difficulty): boolean {
  return (picked ?? 'normal') === now;
}

/** A started rated puzzle without a result: it cannot be turned into an unrated one. */
export function ratedSwitchLocked(mode: 'rated' | 'casual' | 'replay', touched: boolean, hasResult: boolean): boolean {
  return mode === 'rated' && touched && !hasResult;
}
