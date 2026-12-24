import { Chess, type Square } from 'chess.js';
import { analyseMove, coachMoveText, isBookPosition, moveSentence, showsBestMove, terminalEval, uciToMove, type AnalysedMove, type OpeningTable, type PositionEval, type Side } from '@knightfall/core';
import { figurineSan, sideToMoveOf } from './reviewExtras.ts';

/** A move played while exploring that was not in the game: what to evaluate and what to say about it. Pure. */

export interface VariationStep {
  san: string;
  uci: string;
  /** Position after the move. */
  fen: string;
}

/** Positions from the start of the variation to its end. */
export function variationFens(startFen: string, moves: readonly Pick<VariationStep, 'fen'>[]): string[] {
  return [startFen, ...moves.map((m) => m.fen)];
}

/**
 * The positions still to be searched for the move at the cursor: the position after it, the one before it, then the
 * earlier ones nearest first (each label needs the one before). Known and finished positions are left out.
 */
export function positionsToEvaluate(fens: readonly string[], cursor: number, known: ReadonlyMap<string, PositionEval>): string[] {
  if (cursor < 1) return [];
  const order = fens.slice(0, cursor + 1).reverse();
  return [...new Set(order)].filter((fen) => !known.has(fen) && !terminalEval(fen));
}

/** The square `uci` captures on, or undefined. */
function captureSquare(fen: string, uci: string): Square | undefined {
  const m = new Chess(fen).move(uciToMove(uci));
  return m.captured ? m.to : undefined;
}

export interface LabelInput {
  startFen: string;
  /** Plies of the game played before the variation starts. */
  basePly: number;
  moves: readonly VariationStep[];
  known: ReadonlyMap<string, PositionEval>;
  openings: OpeningTable | null;
  gameMoves: readonly AnalysedMove[];
}

/**
 * One label per variation move, with the same rules as a game move. A move is labelled once both its positions are
 * evaluated and the move before it is labelled; until then it (and everything after it) is null.
 */
export function labelVariation({ startFen, basePly, moves, known, openings, gameMoves }: LabelInput): (AnalysedMove | null)[] {
  const out: (AnalysedMove | null)[] = moves.map(() => null);
  const gamePrev = gameMoves[basePly - 1];
  let previous = gamePrev?.class;
  let lastCapture = gamePrev ? captureSquare(gamePrev.fenBefore, gamePrev.uci) : undefined;
  let fenBefore = startFen;
  for (let i = 0; i < moves.length; i++) {
    const { san, uci, fen } = moves[i];
    const before = known.get(fenBefore) ?? terminalEval(fenBefore);
    const after = known.get(fen) ?? terminalEval(fen);
    if (!before || !after) break;
    const ply = basePly + i;
    const move = analyseMove({
      ply,
      moveNumber: Number(fenBefore.split(' ')[5]) || 1,
      san,
      uci,
      fenBefore,
      fenAfter: fen,
      before,
      after,
      isBook: isBookPosition(openings, fen),
      phase: (gameMoves[ply] ?? gameMoves[gameMoves.length - 1])?.phase ?? 'opening',
      previous,
      lastCapture,
      opening: null,
    });
    out[i] = move;
    previous = move.class;
    lastCapture = captureSquare(fenBefore, uci);
    fenBefore = fen;
  }
  return out;
}

export interface VariationCoach {
  /** The labelled move at the cursor; null at the start or while it is being checked. */
  move: AnalysedMove | null;
  /** Null at the start of the variation. */
  headline: string | null;
  tip: string;
  /** SAN of the better move, when there is one to show. */
  best: string | null;
  evalAfter: PositionEval | undefined;
}

/** What the coach says about the variation move at the cursor. */
export function variationCoach(a: {
  moves: readonly VariationStep[];
  cursor: number;
  labels: readonly (AnalysedMove | null)[];
  /** The engine could not evaluate a position this move needs. */
  failed: boolean;
  perspective: Side | null;
  evalAt: (fen: string) => PositionEval | undefined;
}): VariationCoach {
  const step = a.cursor > 0 ? a.moves[a.cursor - 1] : undefined;
  const move = (step && a.labels[a.cursor - 1]) || null;
  if (!step) return { move: null, headline: null, tip: '', best: null, evalAfter: undefined };
  if (!move) {
    // The side that moved is the one not to move now.
    const san = figurineSan(step.san, sideToMoveOf(step.fen) === 'w' ? 'b' : 'w');
    return { move: null, headline: a.failed ? `Could not check ${san}.` : `Checking ${san}\u2026`, tip: '', best: null, evalAfter: undefined };
  }
  return {
    move,
    headline: moveSentence(figurineSan(move.san, move.color), move.class),
    tip: coachMoveText(move, move.insight, a.perspective),
    best: showsBestMove(move.class) && move.best && move.best.uci !== move.uci ? move.best.san : null,
    evalAfter: a.evalAt(move.fenAfter),
  };
}
