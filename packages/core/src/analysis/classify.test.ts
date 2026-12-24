import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { blunderCount, classifyMove, isRealBlunder, LABEL_GRADIENT, pointLossClass, type ClassifyContext } from './classify.ts';
import { epMoveAccuracy, expectedPoints, expectedPointsLoss, meanAccuracy, subjectiveValue } from './expectedPoints.ts';
import type { EvalScore, MoveClass, PositionEval, Side } from './types.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('expected points', () => {
  it('is the logistic of the centipawns (White view)', () => {
    expect(expectedPoints({ cp: 0 })).toBe(0.5);
    expect(expectedPoints({ cp: 100 })).toBeCloseTo(1 / (1 + Math.exp(-0.35)), 12);
    expect(expectedPoints({ cp: 100 })).toBeCloseTo(0.5866, 4);
    expect(expectedPoints({ cp: 100 }) + expectedPoints({ cp: -100 })).toBeCloseTo(1, 12);
    expect(expectedPoints({ cp: 2000 })).toBeGreaterThan(0.999);
  });
  it('maps mate scores to 1 or 0, and a terminal mate to the mover', () => {
    expect(expectedPoints({ mate: 3 })).toBe(1);
    expect(expectedPoints({ mate: -3 })).toBe(0);
    expect(expectedPoints({ mate: 0 }, 'w')).toBe(1);
    expect(expectedPoints({ mate: 0 }, 'b')).toBe(0);
    expect(expectedPoints({ mate: 0 })).toBe(1);
  });
  it('subjectiveValue flips the sign for Black', () => {
    expect(subjectiveValue({ cp: 120 }, 'w')).toBe(120);
    expect(subjectiveValue({ cp: 120 }, 'b')).toBe(-120);
    expect(subjectiveValue({ mate: -2 }, 'b')).toBe(2);
  });
  it('loss is what the mover gave away, never negative', () => {
    expect(expectedPointsLoss({ cp: 100 }, { cp: -100 }, 'w')).toBeCloseTo(0.5866 - 0.4134, 4);
    expect(expectedPointsLoss({ cp: -100 }, { cp: 100 }, 'b')).toBeCloseTo(0.5866 - 0.4134, 4);
    expect(expectedPointsLoss({ cp: 0 }, { cp: 300 }, 'w')).toBe(0);
    expect(expectedPointsLoss({ cp: 0 }, { cp: -300 }, 'b')).toBe(0);
    expect(expectedPointsLoss({ cp: 100 }, { cp: 100 }, 'w')).toBe(0);
  });
  it('loss handles mate scores', () => {
    expect(expectedPointsLoss({ mate: 2 }, { cp: 0 }, 'w')).toBe(0.5);
    expect(expectedPointsLoss({ cp: 0 }, { mate: -2 }, 'w')).toBe(0.5);
    expect(expectedPointsLoss({ mate: 2 }, { mate: -2 }, 'w')).toBe(1);
    expect(expectedPointsLoss({ mate: -2 }, { mate: 2 }, 'b')).toBe(1);
    // Giving checkmate: the mover's side scores a full point.
    expect(expectedPointsLoss({ mate: 1 }, { mate: 0 }, 'w')).toBe(0);
    expect(expectedPointsLoss({ mate: -1 }, { mate: 0 }, 'b')).toBe(0);
  });
  it('move accuracy is 101.6 - 209.4·(1 - e^(-5·loss))', () => {
    expect(epMoveAccuracy(0)).toBeCloseTo(101.6, 10);
    expect(epMoveAccuracy(0.1)).toBeCloseTo(101.6 - 209.4 * (1 - Math.exp(-0.5)), 10);
    expect(epMoveAccuracy(0.1)).toBeCloseTo(19.21, 1);
    expect(epMoveAccuracy(1)).toBeLessThan(-100);
  });
  it('a mean accuracy stays in 0..100', () => {
    expect(meanAccuracy([])).toBeNull();
    expect(meanAccuracy([epMoveAccuracy(0)])).toBe(100);
    expect(meanAccuracy([epMoveAccuracy(1), epMoveAccuracy(0.5)])).toBe(0);
    expect(meanAccuracy([epMoveAccuracy(0), epMoveAccuracy(0.1)])).toBeCloseTo(60.4, 1);
  });
});

describe('pointLossClass: centipawn to centipawn bands (from cp 0, White)', () => {
  // On the labels' curve, losing 0.02 / 0.05 / 0.10 / 0.20 expected points from an equal position is about
  // 14 / 34 / 68 / 142 cp.
  const cases: [number, MoveClass][] = [
    [0, 'best'], [1, 'excellent'], [13, 'excellent'], [14, 'good'], [33, 'good'], [34, 'inaccuracy'],
    [67, 'inaccuracy'], [68, 'mistake'], [141, 'mistake'], [142, 'blunder'], [900, 'blunder'],
  ];
  it.each(cases)('losing %i cp is %s', (x, cls) => {
    expect(pointLossClass({ cp: 0 }, { cp: -x }, 'w')).toBe(cls);
  });
  it('gaining ground is best, and Black is the mirror image', () => {
    expect(pointLossClass({ cp: 0 }, { cp: 80 }, 'w')).toBe('best');
    for (const [x, cls] of cases) expect(pointLossClass({ cp: 0 }, { cp: x }, 'b')).toBe(cls);
  });
  it('bands sit exactly on the documented loss thresholds', () => {
    const loss = (x: number) => expectedPointsLoss({ cp: 0 }, { cp: -x }, 'w', LABEL_GRADIENT);
    for (const [x, band] of [[13, 0.02], [33, 0.05], [67, 0.1], [141, 0.2]]) {
      expect(loss(x)).toBeLessThan(band);
      expect(loss(x + 1)).toBeGreaterThanOrEqual(band);
    }
  });
});

describe('pointLossClass: mate to mate', () => {
  it('losing the mate: a blunder, or a mistake when the opponent now mates in more than 3', () => {
    expect(pointLossClass({ mate: 3 }, { mate: -2 }, 'w')).toBe('blunder');
    expect(pointLossClass({ mate: 3 }, { mate: -3 }, 'w')).toBe('blunder');
    expect(pointLossClass({ mate: 3 }, { mate: -4 }, 'w')).toBe('mistake');
    expect(pointLossClass({ mate: -3 }, { mate: 4 }, 'b')).toBe('mistake');
    expect(pointLossClass({ mate: -3 }, { mate: 3 }, 'b')).toBe('blunder');
  });
  it('mate distance: shorter or equal-while-losing is best', () => {
    expect(pointLossClass({ mate: 5 }, { mate: 3 }, 'w')).toBe('best');
    expect(pointLossClass({ mate: -5 }, { mate: -3 }, 'b')).toBe('best');
    // Being mated either way in the same number of moves: nothing was lost.
    expect(pointLossClass({ mate: -3 }, { mate: -3 }, 'w')).toBe('best');
  });
  it('slower mates: 0-1 moves excellent, 2-6 good, 7+ inaccuracy', () => {
    expect(pointLossClass({ mate: 3 }, { mate: 3 }, 'w')).toBe('excellent');
    expect(pointLossClass({ mate: 3 }, { mate: 4 }, 'w')).toBe('excellent');
    expect(pointLossClass({ mate: 3 }, { mate: 5 }, 'w')).toBe('good');
    expect(pointLossClass({ mate: 3 }, { mate: 9 }, 'w')).toBe('good');
    expect(pointLossClass({ mate: 3 }, { mate: 10 }, 'w')).toBe('inaccuracy');
    expect(pointLossClass({ mate: -3 }, { mate: -10 }, 'b')).toBe('inaccuracy');
    expect(pointLossClass({ mate: -3 }, { mate: -5 }, 'b')).toBe('good');
  });
});

describe('pointLossClass: mate to centipawns', () => {
  const cases: [number, MoveClass][] = [
    [2000, 'good'], [400, 'good'], [399, 'inaccuracy'], [200, 'inaccuracy'],
    [199, 'mistake'], [0, 'mistake'], [-1, 'blunder'], [-900, 'blunder'],
  ];
  it.each(cases)('after a missed mate, %i cp for the mover is %s', (cp, cls) => {
    expect(pointLossClass({ mate: 2 }, { cp }, 'w')).toBe(cls);
    expect(pointLossClass({ mate: -2 }, { cp: -cp }, 'b')).toBe(cls);
  });
});

describe('pointLossClass: centipawns to mate', () => {
  it('finding a mate is best', () => {
    expect(pointLossClass({ cp: 50 }, { mate: 4 }, 'w')).toBe('best');
    expect(pointLossClass({ cp: -50 }, { mate: -4 }, 'b')).toBe('best');
  });
  it('walking into one: mate in 1-2 blunder, 3-5 mistake, 6+ inaccuracy', () => {
    expect(pointLossClass({ cp: 0 }, { mate: -1 }, 'w')).toBe('blunder');
    expect(pointLossClass({ cp: 0 }, { mate: -2 }, 'w')).toBe('blunder');
    expect(pointLossClass({ cp: 0 }, { mate: -3 }, 'w')).toBe('mistake');
    expect(pointLossClass({ cp: 0 }, { mate: -5 }, 'w')).toBe('mistake');
    expect(pointLossClass({ cp: 0 }, { mate: -6 }, 'w')).toBe('inaccuracy');
    expect(pointLossClass({ cp: 0 }, { mate: 2 }, 'b')).toBe('blunder');
    expect(pointLossClass({ cp: 0 }, { mate: 6 }, 'b')).toBe('inaccuracy');
  });
});

/* ---------- classifyMove ---------- */

const ev = (fen: string, score: EvalScore, ...lines: [EvalScore, string][]): PositionEval => ({
  fen,
  depth: 16,
  source: 'engine',
  score,
  lines: lines.map(([s, pv]) => ({ score: s, pv: [pv] })),
});

/** Context for playing `uci` from `fenBefore` with hand-made evaluations (White's view). */
function ctx(
  fenBefore: string,
  uci: string,
  o: { before: EvalScore; lines: [EvalScore, string][]; after: EvalScore; book?: boolean; previous?: MoveClass },
): ClassifyContext {
  const chess = new Chess(fenBefore);
  const mover: Side = chess.turn();
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const fenAfter = chess.fen();
  return {
    fenBefore, fenAfter, uci, mover,
    before: ev(fenBefore, o.before, ...o.lines),
    after: ev(fenAfter, o.after),
    isBook: o.book ?? false,
    previous: o.previous,
  };
}

const E4 = 'e2e4';
const D4: [EvalScore, string] = [{ cp: 0 }, 'd2d4'];

describe('classifyMove: forced, book, checkmate, best', () => {
  const lone = 'k7/8/8/8/8/8/1q6/K7 w - - 0 1'; // only Kxb2
  it('a single legal move is forced, even in a known position', () => {
    const c = ctx(lone, 'a1b2', { before: { cp: -900 }, lines: [[{ cp: -900 }, 'a1b2']], after: { cp: 0 }, book: true });
    expect(classifyMove(c)).toBe('forced');
    expect(classifyMove({ ...c, after: ev(c.fenAfter, { cp: -900 }) })).toBe('forced');
  });
  it('a known opening position is book, whatever the engine says', () => {
    expect(classifyMove(ctx(START, E4, { before: { cp: 0 }, lines: [D4], after: { cp: -500 }, book: true }))).toBe('book');
  });
  it('checkmate is best even if the engine lines were different', () => {
    const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    const c = ctx(fen, 'h5f7', { before: { mate: 1 }, lines: [[{ mate: 1 }, 'h5e5']], after: { mate: 0 } });
    expect(classifyMove(c)).toBe('best');
  });
  it("the engine's first choice is best, whatever the numbers", () => {
    expect(classifyMove(ctx(START, E4, { before: { cp: 0 }, lines: [[{ cp: 0 }, E4]], after: { cp: -300 } }))).toBe('best');
  });
  it('falls back to the loss class when the move cannot be replayed', () => {
    const c = ctx(START, E4, { before: { cp: 0 }, lines: [D4], after: { cp: -100 } });
    expect(classifyMove({ ...c, uci: 'a1a8' })).toBe('mistake');
  });
});

describe('classifyMove: each loss band when the top move was not played', () => {
  const cases: [number, MoveClass][] = [[0, 'best'], [5, 'excellent'], [30, 'good'], [60, 'inaccuracy'], [110, 'mistake'], [200, 'blunder']];
  it.each(cases)('losing %i cp is %s', (x, cls) => {
    expect(classifyMove(ctx(START, E4, { before: { cp: 0 }, lines: [D4], after: { cp: -x } }))).toBe(cls);
  });
  it('works for Black', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    expect(classifyMove(ctx(fen, 'e7e5', { before: { cp: 0 }, lines: [[{ cp: 0 }, 'd7d5']], after: { cp: 100 } }))).toBe('mistake');
  });
});

describe('classifyMove: great', () => {
  const top = (cp: number, second: number, more: Partial<Parameters<typeof ctx>[2]> = {}) =>
    ctx(START, E4, { before: { cp }, lines: [[{ cp }, E4], [{ cp: second }, 'd2d4']], after: { cp }, ...more });
  it('the top move whose alternative loses at least 0.10', () => {
    // On the labels' curve: P(100) = 0.646, P(33) = 0.549, P(31) = 0.546.
    expect(classifyMove(top(100, 33))).toBe('best');
    expect(classifyMove(top(100, 30))).toBe('great');
  });
  it("0.05 is enough when it punishes the opponent's mistake", () => {
    expect(classifyMove(top(100, 60))).toBe('best');
    for (const previous of ['mistake', 'blunder', 'miss'] as MoveClass[]) expect(classifyMove(top(100, 60, { previous }))).toBe('great');
    expect(classifyMove(top(100, 60, { previous: 'inaccuracy' }))).toBe('best');
    expect(classifyMove(top(100, 90, { previous: 'blunder' }))).toBe('best');
  });
  it('not without a second line, not when the mover is worse afterwards, not for a queen promotion', () => {
    expect(classifyMove(ctx(START, E4, { before: { cp: 100 }, lines: [[{ cp: 100 }, E4]], after: { cp: 100 } }))).toBe('best');
    expect(classifyMove(top(-50, -400))).toBe('best');
    const promo = '8/P6k/8/8/8/8/8/K7 w - - 0 1';
    expect(classifyMove(ctx(promo, 'a7a8q', { before: { cp: 100 }, lines: [[{ cp: 100 }, 'a7a8q'], [{ cp: -300 }, 'a1b2']], after: { cp: 100 } }))).toBe('best');
  });
  it('taking back is automatic: never great on the square the opponent just captured on', () => {
    const fen = '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1';
    const c = ctx(fen, 'd1d5', { before: { cp: 300 }, lines: [[{ cp: 300 }, 'd1d5'], [{ cp: -100 }, 'e1e2']], after: { cp: 300 } });
    expect(classifyMove({ ...c, lastCapture: 'd5' })).toBe('best');
    expect(classifyMove({ ...c, lastCapture: 'a1' })).toBe('great');
  });
});

describe('classifyMove: brilliant', () => {
  // Two moves of one real game: a bishop that cannot be taken because of mate on g7, and a queen for two rooks.
  const offer = '1r3rk1/5pb1/3p2np/p2P4/1pp1Pp2/8/PPPB2Q1/1NK3R1 w - - 0 30';
  const trade = '1r4k1/5p2/3p2nB/p2P4/2p1P3/2P5/PrQ5/2K3R1 w - - 3 36';
  const bxf4 = (o: Partial<Parameters<typeof ctx>[2]> = {}) =>
    ctx(offer, 'd2f4', { before: { cp: 379 }, lines: [[{ cp: 379 }, 'd2f4'], [{ cp: 290 }, 'g2f3']], after: { cp: 348 }, ...o });

  it('the best move that offers a piece is brilliant', () => {
    expect(classifyMove(bxf4())).toBe('brilliant');
  });
  it('winning two rooks for the queen is not (it used to be)', () => {
    const c = ctx(trade, 'c2b2', { before: { cp: 300 }, lines: [[{ cp: 300 }, 'c2b2'], [{ cp: -500 }, 'h6d2']], after: { cp: 300 } });
    expect(classifyMove(c)).not.toBe('brilliant');
  });
  it('nearly best is enough, clearly worse is not', () => {
    const lines: [EvalScore, string][] = [[{ cp: 379 }, 'g2f3']];
    expect(classifyMove(bxf4({ lines, after: { cp: 360 } }))).toBe('brilliant');
    expect(classifyMove(bxf4({ lines, after: { cp: 300 } }))).toBe('good');
  });
  it('not when the game was won without it, or the mover is worse afterwards', () => {
    expect(classifyMove(bxf4({ before: { cp: 900 }, lines: [[{ cp: 900 }, 'd2f4'], [{ cp: 700 }, 'g2f3']], after: { cp: 900 } }))).toBe('best');
    expect(classifyMove(bxf4({ before: { cp: -30 }, lines: [[{ cp: -30 }, 'd2f4'], [{ cp: -50 }, 'g2f3']], after: { cp: -30 } }))).toBe('best');
  });
  it('not when it gives up a forced mate', () => {
    const c = bxf4({ before: { mate: 9 }, lines: [[{ mate: 9 }, 'g2f3']], after: { cp: 900 } });
    expect(classifyMove(c)).not.toBe('brilliant');
  });
  it('not when it slows down a forced mate', () => {
    const slow = (mate: number) => bxf4({ before: { mate: 6 }, lines: [[{ mate: 6 }, 'g2f3']], after: { mate } });
    expect(classifyMove(slow(6))).toBe('brilliant');
    expect(classifyMove(slow(10))).toBe('good');
  });
  it('not when the material comes straight back', () => {
    // Nxd6+ Qxd6 Bxf5: a knight for a pawn and a bishop.
    const fen = 'r2qkb1r/ppp2pp1/2np4/4pb1p/4N3/3B1N2/PPPP1PPP/R1BQ1RK1 w kq - 0 8';
    const c = ctx(fen, 'e4d6', { before: { cp: 396 }, lines: [[{ cp: 396 }, 'e4d6'], [{ cp: 380 }, 'f1e1']], after: { cp: 396 } });
    const line = (...pv: string[]) => ({ ...c, after: { ...c.after, lines: [{ score: { cp: 396 }, pv }] } });
    expect(classifyMove(line('d8d6', 'd3f5'))).toBe('best');
    expect(classifyMove(line('d8d6', 'f1e1'))).toBe('brilliant');
  });
  it('not for a promotion, or a piece that steps out of danger', () => {
    const promo = '8/P6k/8/8/8/8/8/K7 w - - 0 1';
    expect(classifyMove(ctx(promo, 'a7a8n', { before: { cp: 100 }, lines: [[{ cp: 100 }, 'a7a8n'], [{ cp: 90 }, 'a1b1']], after: { cp: 100 } }))).toBe('best');
    const danger = '4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1';
    expect(classifyMove(ctx(danger, 'e4g3', { before: { cp: 300 }, lines: [[{ cp: 300 }, 'e4g3'], [{ cp: 290 }, 'e1e2']], after: { cp: 300 } }))).toBe('best');
  });
});

describe('isRealBlunder', () => {
  const at = (before: number, after: number, cls: MoveClass) => {
    const evals = [ev(START, { cp: before }), ev(START, { cp: after })];
    return { evals, moves: [{ ply: 0, color: 'w', class: cls }] } as unknown as Parameters<typeof blunderCount>[0];
  };
  it('counts blunders, and misses that turn a good position into a worse one', () => {
    for (const [r, want] of [[at(0, -300, 'blunder'), 1], [at(300, -200, 'miss'), 1], [at(500, 100, 'miss'), 0], [at(0, -100, 'mistake'), 0]] as const) {
      expect(blunderCount(r, 'w')).toBe(want);
      expect(blunderCount(r, 'b')).toBe(0);
      expect(isRealBlunder(r, r.moves[0])).toBe(want === 1);
    }
  });
});

describe('classifyMove: miss', () => {
  const play = (before: EvalScore, after: EvalScore, previous?: MoveClass) =>
    classifyMove(ctx(START, E4, { before, lines: [[before, 'd2d4']], after, previous }));
  it('the opponent just erred and the chance is let go', () => {
    for (const previous of ['mistake', 'blunder', 'miss'] as MoveClass[]) expect(play({ cp: 200 }, { cp: 100 }, previous)).toBe('miss');
  });
  it('even when the mover is worse afterwards', () => {
    expect(play({ cp: 200 }, { cp: -150 }, 'blunder')).toBe('miss');
  });
  it('not after an ordinary move, from a level position, or for a good move', () => {
    for (const previous of ['best', 'good', 'inaccuracy', 'book', undefined] as (MoveClass | undefined)[]) expect(play({ cp: 200 }, { cp: 100 }, previous)).toBe('mistake');
    expect(play({ cp: 0 }, { cp: -100 }, 'blunder')).toBe('mistake');
    expect(play({ cp: 200 }, { cp: 190 }, 'blunder')).toBe('excellent');
  });
  it('a short forced mate thrown away is a miss while still fine, a blunder when it loses', () => {
    expect(play({ mate: 2 }, { cp: 600 })).toBe('miss');
    expect(play({ mate: 2 }, { cp: -400 })).toBe('blunder');
    expect(play({ mate: 8 }, { cp: 600 })).toBe('good');
  });
  it('works for Black', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    expect(classifyMove(ctx(fen, 'e7e5', { before: { cp: -200 }, lines: [[{ cp: -200 }, 'd7d5']], after: { cp: -100 }, previous: 'blunder' }))).toBe('miss');
  });
});
