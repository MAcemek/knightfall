/**
 * A rough "game rating": how strong one side's play in a single game looked. It starts from the average of the
 * two players' ratings and moves with the accuracy. Checked (2026-12) against 14 game ratings shown by
 * chess.com: with its own accuracy as input the estimate is 88 points off on average. One game says little about
 * a player, so it is always shown as an estimate.
 */

/**
 * Accuracy that leaves the estimate at the players' average rating. Stronger players are more accurate: a linear fit
 * of chess.com's accuracy on rating over 640 player-games (2026-12, ratings about 100 to 2400).
 */
export const parAccuracy = (rating: number): number => 58.1 + 0.0122 * rating;
/** Rating points per accuracy point above or below par. */
export const RATING_PER_ACCURACY_POINT = 40;
export const RATING_MAX_SHIFT = 700;
/** Starting point when neither rating is known: a typical online player. */
export const RATING_DEFAULT_ANCHOR = 1200;

const round50 = (x: number) => Math.round(x / 50) * 50;
const known = (r: number | null | undefined): r is number => typeof r === 'number' && Number.isFinite(r) && r > 0;

/** Estimated game rating, rounded to 50, between 100 and 3200. Null without an accuracy. */
export function estimateGameRating(accuracy: number | null, own?: number | null, opponent?: number | null): number | null {
  if (accuracy === null || !Number.isFinite(accuracy)) return null;
  const ratings = [own, opponent].filter(known);
  const anchor = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : RATING_DEFAULT_ANCHOR;
  const shift = (accuracy - parAccuracy(anchor)) * RATING_PER_ACCURACY_POINT;
  return Math.max(100, Math.min(3200, round50(anchor + Math.max(-RATING_MAX_SHIFT, Math.min(RATING_MAX_SHIFT, shift)))));
}
