/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { bucketFileName, rowToPuzzle, type Puzzle, type PuzzleRow } from '@knightfall/core';
import { describe, expect, it } from 'vitest';
import { themedPuzzleNear } from './puzzleSource.ts';
import { THEME_GROUPS } from './themes.ts';

/** The bundled buckets, read once each. */
const buckets = new Map<number, Puzzle[]>();
const load = async (bucket: number): Promise<Puzzle[]> => {
  let list = buckets.get(bucket);
  if (!list) {
    list = (JSON.parse(readFileSync(new URL(`../../public/puzzles/${bucketFileName(bucket)}`, import.meta.url), 'utf8')) as PuzzleRow[]).map(rowToPuzzle);
    buckets.set(bucket, list);
  }
  return list;
};

/** The puzzles a session can open with at this rating, over the whole range of the random source. */
async function openers(rating: number, theme: string): Promise<Set<string>> {
  const ids = new Set<string>();
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 10; j++) {
      const values = [i / 10, j / 10];
      ids.add((await themedPuzzleNear(rating, [theme], new Set(), () => values.shift()!, load))!.id);
    }
  }
  return ids;
}

describe('themedPuzzleNear', () => {
  const mates = THEME_GROUPS.find((g) => g.id === 'namedMates')!.themes;
  it.each(mates)('%s: does not always open with the same puzzle', async (theme) => {
    for (const rating of [400, 1500, 2900]) expect((await openers(rating, theme)).size, `at ${rating}`).toBeGreaterThanOrEqual(8);
  });
  it('gives a seen puzzle again once all are seen, and null for a theme with none', async () => {
    const seen = new Set<string>();
    let next = await themedPuzzleNear(1500, ['dovetailMate'], seen, Math.random, load);
    while (next && !seen.has(next.id)) {
      seen.add(next.id);
      next = await themedPuzzleNear(1500, ['dovetailMate'], seen, Math.random, load);
    }
    expect(next).not.toBeNull();
    expect(seen.size).toBe(34);
    expect(await themedPuzzleNear(1500, ['noSuchTheme'], seen, Math.random, load)).toBeNull();
  }, 30_000);
});
