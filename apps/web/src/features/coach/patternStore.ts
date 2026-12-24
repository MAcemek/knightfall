import { bucketFor, BUCKET_SIZE, DEFAULT_GLICKO, MAX_BUCKET, MIN_BUCKET, type Puzzle } from '@knightfall/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { getAnalysisPrefs } from '../../shared/analysis/index.ts';
import { db, getKV, KEYS } from '../../shared/db.ts';
import { dayKeyOf } from '../../shared/localDate.ts';
import { loadBucket } from '../../shared/puzzleSource.ts';
import { bucketSearchOrder } from '../../shared/themes.ts';
import { readSnapshot, type Snapshot } from './adaptStore.ts';
import { puzzleRatingFor, recordPattern, sanitizePatternStats, usable, type PatternSet, type PatternStats, type Rng } from './patternLogic.ts';
import { dayBounds } from './todayLogic.ts';
import { useLocalToday } from './todayStore.ts';

/** Pattern drill results in the local database, and its puzzles. */

/** The stored results, cleaned. Read-only, so it is safe inside a live query. */
export async function readPatternStats(): Promise<PatternStats> {
  const row = await db.kv.get(KEYS.patternStats);
  return sanitizePatternStats(row?.value);
}

/** Live results; undefined while loading. */
export function usePatternStats(): PatternStats | undefined {
  return useLiveQuery(readPatternStats, []);
}

/** Adds one answer. The read and the write share one transaction, so two quick saves never lose one. */
export async function recordPatternResult(id: string, right: boolean, now = Date.now()): Promise<void> {
  const date = dayKeyOf(now);
  await db.transaction('rw', db.kv, async () => {
    const row = await db.kv.get(KEYS.patternStats);
    await db.kv.put({ key: KEYS.patternStats, value: recordPattern(sanitizePatternStats(row?.value), id, right, date) });
  });
}

/** What the reviewed games and past attempts say, with or without a plan. Undefined while loading. */
export function useGameSnapshot(): Snapshot | undefined {
  const today = useLocalToday();
  return useLiveQuery(async () => readSnapshot(dayBounds(today).start, await getAnalysisPrefs()), [today]);
}

/** The drill's puzzle rating, from the stored puzzle rating (a damaged value gives the default). */
export async function patternRating(): Promise<number> {
  const raw = await getKV<unknown>(KEYS.puzzleRating, null);
  const r = raw && typeof raw === 'object' ? (raw as { rating?: unknown }).rating : null;
  return puzzleRatingFor(typeof r === 'number' && Number.isFinite(r) ? r : DEFAULT_GLICKO.rating);
}

/**
 * A puzzle that shows the pattern `id` and no other of its set, from the bucket nearest to `rating` that has one.
 * Puzzles in `exclude` repeat only when nothing else is left.
 */
export async function loadPattern(id: string, set: PatternSet, rating: number, exclude: ReadonlySet<string>, rng: Rng): Promise<Puzzle> {
  const pick = (list: Puzzle[]) => list[Math.floor(rng() * list.length)];
  let fallback: Puzzle[] | null = null;
  for (const bucket of bucketSearchOrder(bucketFor(rating), MIN_BUCKET, MAX_BUCKET, BUCKET_SIZE)) {
    let list: Puzzle[];
    try {
      list = await loadBucket(bucket);
    } catch {
      continue;
    }
    const matches = list.filter((x) => usable(x, set) === id);
    if (!matches.length) continue;
    const fresh = matches.filter((x) => !exclude.has(x.id));
    if (fresh.length) return pick(fresh);
    fallback ??= matches;
  }
  if (fallback) return pick(fallback);
  throw new Error('No puzzle for this pattern.');
}
