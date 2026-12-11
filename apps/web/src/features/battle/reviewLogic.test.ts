import { describe, expect, it } from 'vitest';
import type { Puzzle } from '@knightfall/core';
import type { ReviewPuzzle } from '../../shared/db.ts';
import {
  filterIndexes, hasReview, MAX_REVIEW_PUZZLES, nextIndex, noteResult, noteSeen, puzzlesForRecord, resultLabel, reviewButtonLabel, reviewTitle, reviewToPuzzle, toRevisit,
} from './reviewLogic.ts';

const pz = (id: string, extra: Partial<Puzzle> = {}): Puzzle => ({
  id, fen: '8/8/8/8/8/8/8/K6k w - - 0 1', moves: ['a1a2', 'h1h2'], opponentFirst: true, rating: 1500, themes: ['fork'], source: 'lichess', ...extra,
});
const rp = (id: string, result: ReviewPuzzle['result']): ReviewPuzzle => ({ id, fen: 'f', moves: ['a1a2'], rating: 1000, result });

describe('noteSeen / noteResult', () => {
  it('adds a puzzle once as unfinished, then settles it', () => {
    let log = noteSeen([], pz('a'));
    log = noteSeen(log, pz('a'));
    expect(log).toEqual([{ id: 'a', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', moves: ['a1a2', 'h1h2'], rating: 1500, themes: ['fork'], result: 'unfinished' }]);
    expect(noteResult(log, pz('a'), true)[0]!.result).toBe('solved');
    expect(noteResult(log, pz('a'), false)[0]!.result).toBe('missed');
  });
  it('keeps the order and adds a result for a puzzle that was never noted as seen', () => {
    const log = noteResult(noteResult(noteSeen([], pz('a')), pz('a'), true), pz('b'), false);
    expect(log.map((r) => [r.id, r.result])).toEqual([['a', 'solved'], ['b', 'missed']]);
  });
  it('does not change the log it was given', () => {
    const log = noteSeen([], pz('a'));
    noteResult(log, pz('a'), true);
    expect(log[0]!.result).toBe('unfinished');
  });
  it('stores opponentFirst only when false, and themes only when there are some', () => {
    const [r] = noteSeen([], pz('a', { opponentFirst: false, themes: [] }));
    expect(r).not.toHaveProperty('themes');
    expect(r!.opponentFirst).toBe(false);
    expect(noteSeen([], pz('b'))[0]).not.toHaveProperty('opponentFirst');
  });
});

describe('puzzlesForRecord', () => {
  it('is undefined when nothing was played and capped at 60', () => {
    expect(puzzlesForRecord([])).toBeUndefined();
    const many = Array.from({ length: 80 }, (_, i) => rp(`p${i}`, 'solved'));
    expect(puzzlesForRecord(many)).toHaveLength(MAX_REVIEW_PUZZLES);
    expect(puzzlesForRecord(many)![59]!.id).toBe('p59');
  });
});

describe('labels and filters', () => {
  const list = [rp('a', 'solved'), rp('b', 'missed'), rp('c', 'solved'), rp('d', 'unfinished')];
  it('counts what to revisit and words the button', () => {
    expect(toRevisit(list)).toBe(2);
    expect(reviewButtonLabel(list)).toBe('Review puzzles · 2 missed');
    expect(reviewButtonLabel([rp('a', 'solved')])).toBe('Review puzzles');
  });
  it('filters by missed or all', () => {
    expect(filterIndexes(list, 'missed')).toEqual([1, 3]);
    expect(filterIndexes(list, 'all')).toEqual([0, 1, 2, 3]);
  });
  it('finds the next puzzle in the filter', () => {
    expect(nextIndex([1, 3], 1)).toBe(3);
    expect(nextIndex([1, 3], 3)).toBeNull();
    expect(nextIndex([1, 3], 2)).toBe(1); // current is not in the list (filter changed): start the list
    expect(nextIndex([], 0)).toBeNull();
  });
  it('knows which rows have puzzles', () => {
    expect(hasReview({})).toBe(false);
    expect(hasReview({ puzzles: [] })).toBe(false);
    expect(hasReview({ puzzles: list })).toBe(true);
  });
  it('words the result and the page title', () => {
    expect(resultLabel('unfinished')).toBe('Not finished');
    expect(reviewTitle({ result: 'win', opponentName: 'Sam' })).toBe('Win vs Sam');
    expect(reviewTitle({ result: 'loss', opponentName: 'Club ABC', club: { place: 2, players: 5 } })).toBe('Club race · 2nd of 5');
  });
});

describe('reviewToPuzzle', () => {
  it('restores a playable Lichess puzzle', () => {
    expect(reviewToPuzzle(rp('a', 'missed'))).toMatchObject({ id: 'a', opponentFirst: true, themes: [], source: 'lichess', moves: ['a1a2'] });
    expect(reviewToPuzzle({ ...rp('a', 'missed'), opponentFirst: false }).opponentFirst).toBe(false);
  });
});
