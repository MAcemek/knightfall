import { describe, expect, it } from 'vitest';
import { estimateGameRating, RATING_DEFAULT_ANCHOR, RATING_MAX_SHIFT, parAccuracy } from './rating.ts';

describe('estimateGameRating', () => {
  it('par accuracy gives the average of the two ratings', () => {
    expect(estimateGameRating(parAccuracy(1600), 1600, 1600)).toBe(1600);
    expect(estimateGameRating(parAccuracy(1600), 1700, 1500)).toBe(1600);
    expect(estimateGameRating(parAccuracy(1600), 1500, 1700)).toBe(1600);
  });
  it('moves 40 points per accuracy point and rounds to 50', () => {
    expect(estimateGameRating(82.6, 1600, 1600)).toBe(1800);
    expect(estimateGameRating(72.6, 1600, 1600)).toBe(1400);
    expect(estimateGameRating(72.3, 1597, 1570)).toBe(1400);
    expect(estimateGameRating(66.2, 1570, 1597)).toBe(1150);
  });
  it('par rises with rating, so an ordinary game by weaker players is not rated 100', () => {
    expect(parAccuracy(600)).toBeCloseTo(65.42, 2);
    expect(estimateGameRating(65, 600, 600)).toBe(600);
    expect(estimateGameRating(65, 1600, 1600)).toBe(1100);
  });
  it('is strict: a 66% game by 1600 players is well below 1600 (it used to come out at 1600)', () => {
    expect(estimateGameRating(66.4, 1597, 1570)).toBe(1150);
  });
  it('stays within 700 of the average and within 100..3200', () => {
    expect(RATING_MAX_SHIFT).toBe(700);
    expect(estimateGameRating(100, 1600, 1600)).toBe(2300);
    expect(estimateGameRating(0, 1600, 1600)).toBe(900);
    expect(estimateGameRating(0, 200, 300)).toBe(100);
    expect(estimateGameRating(100, 3000, 3000)).toBe(3200);
  });
  it('uses the one known rating, or a typical player when neither is usable', () => {
    expect(estimateGameRating(parAccuracy(1800), 1800)).toBe(1800);
    expect(estimateGameRating(parAccuracy(1800), null, 1800)).toBe(1800);
    for (const bad of [undefined, null, 0, -300, Number.NaN]) expect(estimateGameRating(parAccuracy(RATING_DEFAULT_ANCHOR), bad, bad)).toBe(RATING_DEFAULT_ANCHOR);
  });
  it('is null without an accuracy', () => {
    expect(estimateGameRating(null)).toBeNull();
    expect(estimateGameRating(null, 1500, 1500)).toBeNull();
    expect(estimateGameRating(Number.NaN, 1500, 1500)).toBeNull();
  });
});
