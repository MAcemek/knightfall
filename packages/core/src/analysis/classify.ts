import { Chess, type Move } from 'chess.js';
import { uciToMove } from '../validate.ts';
import { expectedPoints, expectedPointsLoss, subjectiveValue } from './expectedPoints.ts';
import { PIECE_VALUE, sacrificedMaterial } from './pieceSafety.ts';
import type { AnalysedMove, GameReport, EngineLine, EvalScore, MoveClass, PositionEval, Side } from './types.ts';

/**
 * Move classification by expected-points loss.
 *
 * The bands are the ones chess.com publishes for its Game Review, and the special classes follow its published
 * descriptions. They are calibrated (2026-12) on 670 moves with known labels and on 177 reviewed games. The
 * reference site's engine scores positions about twice as steeply as Stockfish 17, so labels use their own,
 * steeper expected-points curve (LABEL_GRADIENT). With the reference's own evaluations the published bands
 * reproduce about three quarters of its labels; what is left here is mostly the difference between the engines,
 * which no threshold can remove. "miss" and "great" depend on the move before; none of the classes change accuracy.
 */

/** Slope of the expected-points curve used for labels. Everything else uses EP_GRADIENT. */
export const LABEL_GRADIENT = 0.006;
/** Loss below this is no loss at all (only then can a move that is not the engine's first choice be "best"). */
export const LOSS_BEST = 0.0005;
/** Expected-points loss bands (exclusive upper bounds). */
export const LOSS_EXCELLENT = 0.02;
export const LOSS_GOOD = 0.05;
export const LOSS_INACCURACY = 0.1;
export const LOSS_MISTAKE = 0.2;
/** "great": the second-best move would have lost at least this much... */
export const GREAT_SECOND_LOSS = 0.1;
/** ...or this much when the move punishes the opponent's mistake. */
export const GREAT_PUNISH_LOSS = 0.05;
/** "great" and "brilliant" need at least an even position afterwards (expected points). */
export const NOT_WORSE_EP = 0.5;
/** "brilliant": with another move this good (cp, mover's view) the game was won without it. */
export const STILL_WINNING_CP = 700;
/** "brilliant": material points (pawn 1 ... queen 9) the moved piece must give up. */
export const SACRIFICE_MIN = 2;
/** "miss": how good the position was that the opponent's mistake handed over (expected points). */
export const MISS_MIN_EP = 0.6;
/** "miss": throwing away a forced mate in at most this many moves, even when still winning. */
export const MISS_MATE_IN = 3;

/** Rank for "at least as good as": blunder 0 … best/great/brilliant/forced/book 5. */
export const CLASS_RANK: Record<MoveClass, number> = {
  blunder: 0, miss: 0, mistake: 1, inaccuracy: 2, good: 3, excellent: 4,
  best: 5, great: 5, brilliant: 5, forced: 5, book: 5,
};

export interface ClassifyContext {
  fenBefore: string;
  fenAfter: string;
  /** The move played (UCI). */
  uci: string;
  mover: Side;
  /** Position before the move (2 engine lines where it has two legal moves). */
  before: PositionEval;
  /** Position after the move. */
  after: PositionEval;
  /** The position after the move is a known opening position. */
  isBook: boolean;
  /** Class of the opponent's previous move (undefined for the first move). */
  previous?: MoveClass;
  /** Square on which the opponent's previous move captured something, if it did. */
  lastCapture?: string;
}

const isMate = (s: EvalScore): s is { mate: number } => 'mate' in s;

/** Expected points lost, on the curve the labels use. */
const labelLoss = (before: EvalScore, after: EvalScore, mover: Side) => expectedPointsLoss(before, after, mover, LABEL_GRADIENT);

/** The mover's expected points, on the curve the labels use. */
function labelPoints(score: EvalScore, mover: Side): number {
  const w = expectedPoints(score, mover, LABEL_GRADIENT);
  return mover === 'w' ? w : 1 - w;
}

const isError = (c: MoveClass | undefined) => c === 'mistake' || c === 'blunder' || c === 'miss';

/** The class from the loss alone (also handles positions with forced mates). */
export function pointLossClass(before: EvalScore, after: EvalScore, mover: Side): MoveClass {
  const prev = subjectiveValue(before, mover);
  const cur = subjectiveValue(after, mover);
  if (isMate(before) && isMate(after)) {
    if (prev > 0 && cur < 0) return cur < -3 ? 'mistake' : 'blunder';
    const mateLoss = (after.mate - before.mate) * (mover === 'w' ? 1 : -1);
    if (mateLoss < 0 || (mateLoss === 0 && cur < 0)) return 'best';
    if (mateLoss < 2) return 'excellent';
    if (mateLoss < 7) return 'good';
    return 'inaccuracy';
  }
  if (isMate(before)) {
    if (cur >= 400) return 'good';
    if (cur >= 200) return 'inaccuracy';
    if (cur >= 0) return 'mistake';
    return 'blunder';
  }
  if (isMate(after)) {
    if (cur > 0) return 'best';
    if (cur >= -2) return 'blunder';
    if (cur >= -5) return 'mistake';
    return 'inaccuracy';
  }
  const loss = labelLoss(before, after, mover);
  if (loss < LOSS_BEST) return 'best';
  if (loss < LOSS_EXCELLENT) return 'excellent';
  if (loss < LOSS_GOOD) return 'good';
  if (loss < LOSS_INACCURACY) return 'inaccuracy';
  if (loss < LOSS_MISTAKE) return 'mistake';
  return 'blunder';
}

/**
 * A blunder by its loss, whatever the label says: "miss" is also given to moves that turn a gift from the opponent
 * into a worse position. For counts and drills that are about blunders.
 */
export function isRealBlunder(report: Pick<GameReport, 'evals'>, m: Pick<AnalysedMove, 'ply' | 'color' | 'class'>): boolean {
  if (m.class !== 'miss') return m.class === 'blunder';
  const before = report.evals[m.ply]?.score;
  const after = report.evals[m.ply + 1]?.score;
  return !!before && !!after && pointLossClass(before, after, m.color) === 'blunder' && labelPoints(after, m.color) < NOT_WORSE_EP;
}

/** Blunders of one side, by isRealBlunder. */
export function blunderCount(report: Pick<GameReport, 'evals' | 'moves'>, side: Side): number {
  return report.moves.filter((m) => m.color === side && isRealBlunder(report, m)).length;
}

function play(fen: string, uci: string): { before: Chess; after: Chess; move: Move } | null {
  try {
    const before = new Chess(fen);
    const after = new Chess(fen);
    const move = after.move(uciToMove(uci));
    return { before, after, move };
  } catch {
    return null;
  }
}

function secondLine(ev: PositionEval): EngineLine | undefined {
  return ev.lines[1];
}

/**
 * "great": the engine's first choice where the alternative is clearly worse, or that punishes the opponent's
 * mistake. Taking back on the square where the opponent just captured is automatic, never great.
 */
function isGreat(ctx: ClassifyContext, move: Move): boolean {
  const second = secondLine(ctx.before);
  if (!second || move.promotion === 'q') return false;
  if (move.captured && ctx.lastCapture === move.to) return false;
  if (labelPoints(ctx.after.score, ctx.mover) < NOT_WORSE_EP) return false;
  return labelLoss(ctx.before.score, second.score, ctx.mover) >= (isError(ctx.previous) ? GREAT_PUNISH_LOSS : GREAT_SECOND_LOSS);
}

/**
 * "brilliant": a sound sacrifice. The piece that just moved can be taken for a real loss of material (a full
 * exchange on its square, net of what it captured), yet the move is the best or nearly the best one.
 */
function isBrilliant(ctx: ClassifyContext, p: { before: Chess; move: Move }): boolean {
  if (p.move.promotion || p.before.isCheck()) return false;
  const after = ctx.after.score;
  if (labelPoints(after, ctx.mover) < NOT_WORSE_EP) return false;
  // Giving up a forced mate is not brilliant, whatever it offers.
  if (isMate(ctx.before.score) && !isMate(after)) return false;
  const second = secondLine(ctx.before);
  if (second && !isMate(second.score) && subjectiveValue(second.score, ctx.mover) >= STILL_WINNING_CP) return false;
  const offered = sacrificedMaterial(ctx.fenAfter, p.move);
  return offered >= SACRIFICE_MIN && !wonStraightBack(ctx.after, p.move.to, offered);
}

/** The engine's line takes the offered piece and the very next move captures as much back: a trade, not a sacrifice. */
function wonStraightBack(after: PositionEval, square: string, offered: number): boolean {
  const [reply, next] = after.lines[0]?.pv ?? [];
  if (!reply || !next || reply.slice(2, 4) !== square) return false;
  const taken = play(after.fen, reply);
  const back = taken && play(taken.after.fen(), next);
  return !!back?.move.captured && PIECE_VALUE[back.move.captured] >= offered;
}

/**
 * Classify one move. In order:
 *  1. forced     the only legal move
 *  2. book       the position after the move is a known opening position
 *  3. best       it gives checkmate
 *  4. best       the engine's first choice, otherwise the expected-points-loss bands
 *                (< 0.02 excellent, < 0.05 good, < 0.10 inaccuracy, < 0.20 mistake, else blunder; mate scores use
 *                mate-distance rules)
 *  5. great      the first choice, when the second-best loses >= 0.10 (>= 0.05 right after the opponent's mistake)
 *  6. brilliant  at least nearly best (loss < 0.02) and a sound sacrifice of the piece that moved
 *  7. miss       the opponent just erred, that gave the mover a clearly better position, and this move (an
 *                inaccuracy or worse) lets it go; or a short forced mate thrown away
 */
export function classifyMove(ctx: ClassifyContext): MoveClass {
  const p = play(ctx.fenBefore, ctx.uci);
  const { score: before } = ctx.before;
  const { score: after } = ctx.after;
  if (!p) return pointLossClass(before, after, ctx.mover);
  if (p.before.moves().length <= 1) return 'forced';
  if (ctx.isBook) return 'book';
  if (p.after.isCheckmate()) return 'best';

  const top = ctx.before.lines[0];
  const topPlayed = !!top && top.pv[0] === ctx.uci;
  const cls: MoveClass = topPlayed ? 'best' : pointLossClass(before, after, ctx.mover);
  // `cls` also counts mate distance: slowing down a forced mate is not "nearly best".
  if (CLASS_RANK[cls] >= CLASS_RANK.excellent && isBrilliant(ctx, p)) return 'brilliant';
  if (topPlayed) return isGreat(ctx, p.move) ? 'great' : 'best';

  const mateIn = isMate(before) ? subjectiveValue(before, ctx.mover) : 0;
  if (mateIn > 0 && mateIn <= MISS_MATE_IN && !isMate(after) && labelPoints(after, ctx.mover) >= NOT_WORSE_EP) return 'miss';
  if (isError(ctx.previous) && CLASS_RANK[cls] <= CLASS_RANK.inaccuracy && labelPoints(before, ctx.mover) >= MISS_MIN_EP) return 'miss';
  return cls;
}
