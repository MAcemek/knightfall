import type { Puzzle } from '@knightfall/core';
import type { BattleRecord, ReviewPuzzle } from '../../shared/db.ts';
import { clubLabel } from './clubLogic.ts';

/** Reviewing a battle's puzzles (pure): what is kept while the game runs, and the lists the review page shows. */

export const MAX_REVIEW_PUZZLES = 60;

export type ReviewFilter = 'missed' | 'all';

const toReview = (p: Puzzle, result: ReviewPuzzle['result']): ReviewPuzzle => ({
  id: p.id,
  fen: p.fen,
  moves: [...p.moves],
  rating: p.rating,
  ...(p.themes.length ? { themes: [...p.themes] } : {}),
  ...(p.opponentFirst ? {} : { opponentFirst: false }),
  result,
});

/** The puzzle came up on the board and could be played. Once per puzzle; it counts as unfinished until a result arrives. */
export function noteSeen(log: readonly ReviewPuzzle[], p: Puzzle): ReviewPuzzle[] {
  return log.some((r) => r.id === p.id) ? [...log] : [...log, toReview(p, 'unfinished')];
}

/** The puzzle was finished: solved, or missed (a strike). */
export function noteResult(log: readonly ReviewPuzzle[], p: Puzzle, solved: boolean): ReviewPuzzle[] {
  const result = solved ? 'solved' : 'missed';
  return log.some((r) => r.id === p.id) ? log.map((r) => (r.id === p.id ? { ...r, result } : r)) : [...log, toReview(p, result)];
}

/** What goes on the saved record: the first 60 puzzles, or nothing when none was played. */
export const puzzlesForRecord = (log: readonly ReviewPuzzle[]): ReviewPuzzle[] | undefined =>
  log.length ? log.slice(0, MAX_REVIEW_PUZZLES) : undefined;

/** Puzzles to look at again: missed ones and the one cut off by the clock. */
export const toRevisit = (puzzles: readonly ReviewPuzzle[]): number => puzzles.filter((p) => p.result !== 'solved').length;

/** "Review puzzles", with the count to revisit when there is one. */
export const reviewButtonLabel = (puzzles: readonly ReviewPuzzle[]): string => {
  const n = toRevisit(puzzles);
  return n ? `Review puzzles · ${n} missed` : 'Review puzzles';
};

/** The record has puzzles to replay (older rows have none). */
export const hasReview = (b: Pick<BattleRecord, 'puzzles'>): boolean => (b.puzzles?.length ?? 0) > 0;

/** Indexes (into `puzzles`) shown for a filter. */
export function filterIndexes(puzzles: readonly ReviewPuzzle[], filter: ReviewFilter): number[] {
  const out: number[] = [];
  puzzles.forEach((p, i) => {
    if (filter === 'all' || p.result !== 'solved') out.push(i);
  });
  return out;
}

/** The next index in the filtered list after `current`, or null at the end. */
export function nextIndex(indexes: readonly number[], current: number): number | null {
  const at = indexes.indexOf(current);
  return at >= 0 && at < indexes.length - 1 ? indexes[at + 1]! : at < 0 ? (indexes[0] ?? null) : null;
}

/** A stored puzzle as the player component wants it. */
export const reviewToPuzzle = (r: ReviewPuzzle): Puzzle => ({
  id: r.id,
  fen: r.fen,
  moves: r.moves,
  opponentFirst: r.opponentFirst ?? true,
  rating: r.rating,
  themes: r.themes ?? [],
  source: 'lichess',
});

/** Review-page subtitle: "Win vs Sam" / "Club race · 2nd of 5". */
export function reviewTitle(b: Pick<BattleRecord, 'result' | 'opponentName' | 'club'>): string {
  if (b.club) return clubLabel(b.club);
  const word = b.result === 'win' ? 'Win' : b.result === 'loss' ? 'Loss' : 'Draw';
  return `${word} vs ${b.opponentName}`;
}

/** Word for a puzzle in the list. */
export const resultLabel = (r: ReviewPuzzle['result']): string => (r === 'solved' ? 'Solved' : r === 'missed' ? 'Missed' : 'Not finished');
