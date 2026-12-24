import { describe, expect, it } from 'vitest';
import { findChance, findFeatures, findNote, findNotes, hasOneGoodMove, type FindNoteInput } from './findChance.ts';
import type { AnalysedMove, EvalScore, GameReport, MoveClass, PositionEval, Side } from './types.ts';

/** A quiet middlegame position, White to move. */
const MIDDLE = 'r1bq1rk1/ppp2ppp/2np1n2/4p1B1/2B1P3/2NP1N2/PPP2PPP/R2Q1RK1 w - - 0 8';
/** Black has just taken on d4; White takes back. */
const RECAPTURE = 'rnbqkb1r/pppp1ppp/8/8/3n4/8/PPP2PPP/RNBQKB1R w KQkq - 0 5';
const PINNED = 'r2q1rk1/ppp1bppp/2np1n2/1B2p1B1/3PP1b1/2N2N2/PPPQ1PPP/R4RK1 w - - 0 10';
/** Black has one legal move. */
const ONLY_MOVE = 'k7/8/1K6/8/8/8/8/7R b - - 0 1';

function ev(fen: string, first: string, second: string | null, s1: EvalScore = { cp: 150 }, s2: EvalScore = { cp: 0 }): PositionEval {
  const lines = [{ score: s1, pv: [first] }, ...(second ? [{ score: s2, pv: [second] }] : [])];
  return { fen, depth: 16, source: 'engine', lines, score: s1 };
}

/** A quiet move backwards (Ne1), a bishop sacrifice (Bxf7+), a central knight move (Nd5) and a recapture (Qxd4). */
const quietBack = ev(MIDDLE, 'f3e1', 'h2h3');
const sacrifice = ev(MIDDLE, 'c4f7', 'h2h3');
const central = ev(MIDDLE, 'c3d5', 'h2h3');
const recapture = ev(RECAPTURE, 'd1d4', 'b1c3', { cp: 300 }, { cp: -300 });

const chance = (before: PositionEval, rating: number, lastCapture?: string) => findChance({ before, mover: 'w', rating, lastCapture })!;

const move = (cls: MoveClass, extra: Partial<AnalysedMove> = {}): AnalysedMove => ({
  ply: 14, color: 'w', moveNumber: 8, san: 'Ne1', uci: 'f3e1', fenBefore: MIDDLE, fenAfter: MIDDLE, class: cls, phase: 'middlegame',
  winBefore: 60, winAfter: 60, epLoss: 0, accuracy: 100, cpLoss: 0, ...extra,
});

const note = (extra: Partial<FindNoteInput> = {}) =>
  findNote({ move: move('best'), before: quietBack, rating: 1500, scale: 'lichess', perspective: 'w', ...extra });

describe('findChance', () => {
  it('gives a probability when one move stands out', () => {
    expect(findFeatures({ before: central, mover: 'w', rating: 1500 })).not.toBeNull();
    const c = chance(central, 1500);
    expect(Number.isFinite(c)).toBe(true);
    expect(c).toBeGreaterThan(0);
    expect(c).toBeLessThan(1);
  });
  it('is nothing with one line, one legal move, or a second move nearly as good', () => {
    expect(findChance({ before: ev(MIDDLE, 'c3d5', null), mover: 'w', rating: 1500 })).toBeNull();
    const only = ev(ONLY_MOVE, 'a8b8', 'a8a7', { cp: 0 }, { cp: 500 });
    expect(hasOneGoodMove(only, 'b')).toBe(true);
    expect(findChance({ before: only, mover: 'b', rating: 1500 })).toBeNull();
    expect(findChance({ before: ev(MIDDLE, 'c3d5', 'h2h3', { cp: 20 }, { cp: 10 }), mover: 'w', rating: 1500 })).toBeNull();
  });
  it('finds a recapture easier than a quiet backwards move or a sacrifice', () => {
    const easy = chance(recapture, 1500, 'd4');
    expect(easy).toBeGreaterThan(chance(quietBack, 1500));
    expect(easy).toBeGreaterThan(chance(sacrifice, 1500));
  });
  it('rises with the rating and stops at 600 and 2400', () => {
    expect(chance(central, 2000)).toBeGreaterThan(chance(central, 1000));
    expect(chance(central, 200)).toBe(chance(central, 600));
    expect(chance(central, 3000)).toBe(chance(central, 2400));
  });
});

describe('findNote', () => {
  it('calls a hard move that was played found', () => {
    const n = note()!;
    expect(n.kind).toBe('found');
    expect(n.chance).toBeCloseTo(0.277, 3);
    expect(n.text).toBe('Hard to find: only about 3 in 10 players at your level would play it.');
    expect(n.short).toBe('3 in 10 find it');
  });
  it('calls a missed move within reach or hard to see', () => {
    const reach = note({ move: move('blunder', { epLoss: 0.4 }), before: recapture, previous: move('good', { san: 'Nxd4', uci: 'c6d4' }) })!;
    expect(reach.kind).toBe('reach');
    expect(reach.text).toBe('Within reach: about 9 in 10 players at your level would find the best move.');
    const hard = note({ move: move('mistake', { epLoss: 0.2 }) })!;
    expect(hard.kind).toBe('hard');
    expect(hard.text).toBe('Hard to see: only about 3 in 10 players at your level would find the best move.');
  });
  it('words it for the other side, or for a rating when the side is unknown', () => {
    expect(note({ perspective: 'b' })!.text).toContain('at their level');
    expect(note({ perspective: null, rating: 1480 })!.text).toContain('players rated about 1500 would');
  });
  it('says fewer than 1 in 10 for the hardest moves', () => {
    const n = note({ before: ev(PINNED, 'c3b1', 'h2h3', { cp: 0 }, { cp: -75 }), rating: 600 })!;
    expect(n.text).toBe('Hard to find: fewer than 1 in 10 players at your level would play it.');
    expect(n.short).toBe('fewer than 1 in 10 find it');
  });
  it('reads chess.com ratings 500 points higher', () => {
    expect(note({ rating: 1000, scale: 'chesscom' })!.chance).toBe(note({ rating: 1500, scale: 'lichess' })!.chance);
  });
  it('says nothing when there is nothing useful to say', () => {
    expect(note({ move: move('book') })).toBeNull();
    expect(note({ move: move('forced') })).toBeNull();
    expect(note({ move: move('best', { ply: 9 }) })).toBeNull();
    expect(note({ rating: undefined })).toBeNull();
    expect(note({ before: undefined })).toBeNull();
    // A chance in the middle is neither hard nor within reach.
    expect(note({ before: sacrifice })).toBeNull();
    expect(note({ before: sacrifice, move: move('mistake', { epLoss: 0.2 }) })).toBeNull();
    // Not an error, but not the best move or as good either.
    expect(note({ move: move('good', { epLoss: 0.02 }) })).toBeNull();
  });
});

describe('findNotes', () => {
  it('gives one entry per move, using the mover\'s rating', () => {
    const moves = [10, 11].map((ply) => move('best', { ply, color: (ply % 2 === 0 ? 'w' : 'b') as Side }));
    const report = { moves: [...Array.from({ length: 10 }, (_, ply) => move('book', { ply })), ...moves], evals: Array.from({ length: 13 }, () => quietBack) } as unknown as GameReport;
    const notes = findNotes(report, { white: 1500 }, 'lichess', 'w');
    expect(notes).toHaveLength(12);
    expect(notes[10]?.kind).toBe('found');
    // Black has no rating.
    expect(notes[11]).toBeNull();
    expect(notes[0]).toBeNull();
  });
});
