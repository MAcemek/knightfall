import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { buildReport, epdOf, parsePgnGame, terminalEval, type OpeningTable, type PositionEval } from '@knightfall/core';
import { labelVariation, positionsToEvaluate, variationCoach, variationFens } from './variationLogic.ts';

/** A legal move other than `uci`: what the engine "prefers", so that the played move can be an error. */
const otherMove = (fen: string, uci: string) => new Chess(fen).moves({ verbose: true }).map((m) => m.lan).find((u) => u !== uci)!;

function game(pgn: string, scores = [30, 30, 80, 60, 70, 60, 400, -20]) {
  const r = parsePgnGame(pgn);
  if (!r.ok) throw new Error(r.error);
  const g = r.game;
  const evals: PositionEval[] = g.fens.map(
    (fen, i) =>
      terminalEval(fen) ?? {
        fen,
        depth: 16,
        source: 'engine',
        score: { cp: scores[i] },
        lines: i < g.ucis.length ? [{ score: { cp: scores[i] }, pv: [otherMove(fen, g.ucis[i])] }] : [],
      },
  );
  const moves = g.sans.map((san, i) => ({ san, uci: g.ucis[i], fen: g.fens[i + 1] }));
  const report = buildReport({ startFen: g.startFen, sans: g.sans, ucis: g.ucis, fens: g.fens, evals, openings: null });
  const known = new Map(evals.map((e) => [e.fen, e]));
  return { g, evals, moves, report, known };
}

const PGN = '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. Nf3 *';
const SCAND = game(PGN);

describe('variationFens / positionsToEvaluate', () => {
  const fens = variationFens(SCAND.g.startFen, SCAND.moves.slice(0, 3));

  it('lists the positions from the start to the end of the variation', () => {
    expect(fens).toEqual(SCAND.g.fens.slice(0, 4));
  });
  it('asks for the position after the move, the one before, then earlier ones nearest first', () => {
    expect(positionsToEvaluate(fens, 3, new Map())).toEqual([fens[3], fens[2], fens[1], fens[0]]);
    expect(positionsToEvaluate(fens, 2, new Map())).toEqual([fens[2], fens[1], fens[0]]);
  });
  it('skips known positions and needs nothing at the start', () => {
    expect(positionsToEvaluate(fens, 3, new Map([[fens[2], SCAND.evals[2]], [fens[0], SCAND.evals[0]]]))).toEqual([fens[3], fens[1]]);
    expect(positionsToEvaluate(fens, 0, new Map())).toEqual([]);
  });
  it('never asks the engine about a finished position', () => {
    const mate = game('1. f3 e5 2. g4 Qh4# 0-1');
    expect(positionsToEvaluate(mate.g.fens, 4, new Map())).toEqual(mate.g.fens.slice(0, 4).reverse());
  });
});

describe('labelVariation', () => {
  const { g, moves, report, known } = SCAND;
  const base = { startFen: g.startFen, basePly: 0, moves, known, openings: null, gameMoves: report.moves };

  it('gives the same moves as buildReport when the variation repeats the game', () => {
    expect(report.moves.map((m) => m.class)).toEqual(expect.arrayContaining(['blunder', 'miss']));
    expect(labelVariation(base)).toEqual(report.moves);
  });
  it('waits for the evaluations of the move and of every move before it', () => {
    const partial = new Map(known);
    partial.delete(g.fens[2]);
    const out = labelVariation({ ...base, known: partial });
    expect(out).toHaveLength(moves.length);
    expect(out.map((m) => m !== null)).toEqual([true, false, false, false, false, false, false]);
  });
  it('takes the previous label of the first move from the game', () => {
    // 2... Qxd5 is a blunder here, so letting the advantage go straight after it is a miss.
    const s = game(PGN, [30, 30, 0, 0, 400, 0, 0, 0]);
    expect(s.report.moves[3].class).toBe('blunder');
    const out = labelVariation({ ...base, startFen: s.g.fens[4], basePly: 4, moves: s.moves.slice(4, 5), known: s.known, gameMoves: s.report.moves });
    expect(out[0]?.class).toBe('miss');
  });
  it('takes the capture of the game move before the first move', () => {
    // The only good move, but it takes back on d5: best, not great.
    const s = game(PGN, [30, 30, 0, 0, 0, 0, 0, 0]);
    const recapture = s.g.ucis[3];
    s.known.set(s.g.fens[3], { ...s.evals[3], lines: [{ score: { cp: 0 }, pv: [recapture] }, { score: { cp: 400 }, pv: [otherMove(s.g.fens[3], recapture)] }] });
    const input = { ...base, startFen: s.g.fens[3], basePly: 3, moves: s.moves.slice(3, 4), known: s.known, gameMoves: s.report.moves };
    expect(labelVariation(input)[0]?.class).toBe('best');
    expect(labelVariation({ ...input, gameMoves: [] })[0]?.class).toBe('great');
  });
  it('scores a mating move without an engine answer for the final position', () => {
    const mate = game('1. f3 e5 2. g4 Qh4# 0-1');
    const before = new Map(mate.evals.slice(0, 4).map((e) => [e.fen, e]));
    const out = labelVariation({ startFen: mate.g.startFen, basePly: 0, moves: mate.moves, known: before, openings: null, gameMoves: mate.report.moves });
    expect(out[3]).toEqual(mate.report.moves[3]);
  });
  it('marks a book move', () => {
    const openings: OpeningTable = { [epdOf(g.fens[1])]: ['B00', "King's Pawn"] };
    const out = labelVariation({ ...base, openings });
    expect(out[0]?.class).toBe('book');
    expect(out[1]?.class).not.toBe('book');
  });
  it('numbers moves from the FEN when Black is to move, past the end of the game', () => {
    const out = labelVariation({ ...base, startFen: g.fens[3], basePly: 3, moves: moves.slice(3, 5), gameMoves: report.moves.slice(0, 3) });
    expect(out.map((m) => [m?.ply, m?.color, m?.moveNumber])).toEqual([[3, 'b', 2], [4, 'w', 3]]);
    expect(out[1]?.phase).toBe(report.moves[2].phase);
  });
});

describe('variationCoach', () => {
  const { g, moves, report, known } = SCAND;
  const labels = labelVariation({ startFen: g.startFen, basePly: 0, moves, known, openings: null, gameMoves: report.moves });
  const evalAt = (fen: string) => known.get(fen);
  const coach = (cursor: number, l = labels, failed = false) => variationCoach({ moves, cursor, labels: l, failed, perspective: 'w', evalAt });

  it('says nothing at the start of the variation', () => {
    expect(coach(0)).toEqual({ move: null, headline: null, tip: '', best: null, evalAfter: undefined });
  });
  it('says it is checking until the label exists', () => {
    expect(coach(1, moves.map(() => null)).headline).toBe('Checking e4\u2026');
    expect(coach(1, moves.map(() => null), true).headline).toBe('Could not check e4.');
  });
  it('gives the sentence and the evaluation after the move', () => {
    const c = coach(2);
    expect(c.move).toBe(labels[1]);
    expect(c.headline).toContain('d5');
    expect(c.evalAfter).toBe(known.get(g.fens[2]));
  });
  it('offers the best move only when the move was not it', () => {
    const worse = labels.map((m) => m && { ...m, class: 'mistake' as const, best: { uci: 'g1f3', san: 'Nf3' } });
    expect(coach(1, worse).best).toBe('Nf3');
    expect(coach(1).best).toBeNull();
  });
});
