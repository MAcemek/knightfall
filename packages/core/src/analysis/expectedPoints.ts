import type { EvalScore, Side } from './types.ts';

/**
 * Expected points: the share of a point (0..1) White is expected to score from a position, the model the
 * accuracy, the coach's wording and retry judging are built on. Move labels use a steeper curve (classify.ts).
 */

/** Logistic slope per centipawn. */
export const EP_GRADIENT = 0.0035;

/**
 * Expected points for White. A mate score maps to 1 or 0. A terminal checkmate is attributed to `mover`,
 * the side that just moved (only used when a score of mate 0 is passed).
 */
export function expectedPoints(score: EvalScore, mover: Side = 'w', gradient = EP_GRADIENT): number {
  if ('mate' in score) {
    if (score.mate === 0) return mover === 'w' ? 1 : 0;
    return score.mate > 0 ? 1 : 0;
  }
  return 1 / (1 + Math.exp(-gradient * score.cp));
}

/**
 * Expected points the mover gave away between `before` (position before the move) and `after`, never
 * negative. Both scores are White's view.
 */
export function expectedPointsLoss(before: EvalScore, after: EvalScore, mover: Side, gradient = EP_GRADIENT): number {
  const other: Side = mover === 'w' ? 'b' : 'w';
  const diff = expectedPoints(before, other, gradient) - expectedPoints(after, mover, gradient);
  return Math.max(0, diff * (mover === 'w' ? 1 : -1));
}

/** The raw score value (cp or mate count) from `side`'s point of view. */
export function subjectiveValue(score: EvalScore, side: Side): number {
  const v = 'mate' in score ? score.mate : score.cp;
  return side === 'w' ? v : -v;
}

/** Losses at least this small count as "about as good" when judging a retry or an alternative puzzle move. */
export const NEAR_BEST_LOSS = 0.045;

const ACC_PERFECT = 101.6;
const ACC_SPAN = 209.4;
const ACC_DECAY = 5;

/**
 * Accuracy one move contributes: 101.6 - 209.4·(1 - e^(-5·loss)). Only the mean over several moves means
 * something (meanAccuracy below): a blunder counts well below zero so that a few of them pull a game down.
 *
 * Fitted (2026-12) on 354 player-games with a known chess.com accuracy: on games left out of the fit the mean error is
 * 5 points, against 17 points too high for the formula used before.
 */
export function epMoveAccuracy(loss: number): number {
  return ACC_PERFECT - ACC_SPAN * (1 - Math.exp(-ACC_DECAY * loss));
}

/** Mean of move accuracies, 0..100. Null without moves. */
export function meanAccuracy(moves: readonly number[]): number | null {
  if (!moves.length) return null;
  return Math.max(0, Math.min(100, moves.reduce((a, b) => a + b, 0) / moves.length));
}
