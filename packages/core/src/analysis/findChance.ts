import { Chess, type Move, type Square } from 'chess.js';
import { uciToMove } from '../validate.ts';
import { expectedPoints, expectedPointsLoss } from './expectedPoints.ts';
import { PIECE_VALUE } from './pieceSafety.ts';
import type { AnalysedMove, GameReport, MoveClass, PositionEval, Side } from './types.ts';

/**
 * How likely a player of a given rating is to find a move as good as the engine's best in a position. A logistic
 * model on simple facts about the position and its best move, fitted by scripts/fit-find-chance.mjs on rated
 * Lichess games. "Found" means the best move itself or one that loses less than FOUND_LOSS expected points.
 */

export const FOUND_LOSS = 0.01;

/** Moves before this ply are opening knowledge, not something to find: the fit starts here too. */
const FIRST_PLY = 10;

/** The second-best move has to be this much worse (expected points): then "finding it" means one particular move. */
const ONE_GOOD_MOVE = 0.05;

/** The positions the model is fitted on and used for: one move is clearly better than all others. */
export function hasOneGoodMove(before: PositionEval, mover: Side): boolean {
  const [first, second] = before.lines;
  return !!first && !!second && expectedPointsLoss(first.score, second.score, mover) >= ONE_GOOD_MOVE;
}

export interface FindInput {
  /** Evaluation of the position before the move, with two lines. */
  before: PositionEval;
  mover: Side;
  /** Rating of the player to move, on the Lichess scale. */
  rating: number;
  /** Square of the opponent's capture on the previous move, if it was one. */
  lastCapture?: string;
}

/** Facts that matter more (or less) the stronger the player: these also get a rating product. */
const WITH_RATING = [2, 4, 5, 7, 8, 9, 10, 18] as const;

/** The model's inputs, or null when the position has no real choice. Order matters: the weights follow it. */
export function findFeatures({ before, mover, rating, lastCapture }: FindInput): number[] | null {
  const [first, second] = before.lines;
  if (!first?.pv[0] || !second) return null;
  const game = new Chess(before.fen);
  const legal = game.moves({ verbose: true });
  if (legal.length < 2) return null;
  let best: Move;
  try {
    best = new Chess(before.fen).move(uciToMove(first.pv[0]));
  } catch {
    return null;
  }
  const points = (s: PositionEval['score']) => (mover === 'w' ? expectedPoints(s) : 1 - expectedPoints(s));
  const opponent = mover === 'w' ? 'b' : 'w';
  const forward = (Number(best.to[1]) - Number(best.from[1])) * (mover === 'w' ? 1 : -1);
  const files = Math.abs(best.to.charCodeAt(0) - best.from.charCodeAt(0));
  const taken = best.captured ? PIECE_VALUE[best.captured] : 0;
  const attacked = (sq: Square) => game.attackers(sq, opponent).length > 0;
  const here = points(first.score);
  const gap = Math.log(Math.max(0, here - points(second.score)) + 0.005) + 3;
  const mates = 'mate' in first.score && here > 0.5;
  const yes = (b: boolean) => (b ? 1 : 0);
  const r = rating / 1000 - 1.5;
  const x = [
    r,
    here,
    gap,
    Math.abs(here - 0.5),
    yes(!!best.captured),
    taken,
    yes(best.san.includes('+') || best.san.includes('#')),
    yes(!!best.captured && lastCapture === best.to),
    yes(forward < 0),
    Math.max(files, Math.abs(forward)),
    attacked(best.to) && best.piece !== 'k' ? Math.max(0, PIECE_VALUE[best.piece] - taken) : 0,
    yes(game.inCheck()),
    Math.log(legal.length),
    legal.filter((m) => m.captured).length,
    yes(best.piece === 'p'),
    yes(best.piece === 'n'),
    yes(best.piece === 'q'),
    yes(best.piece === 'k'),
    yes(attacked(best.from)),
    yes(mates),
    yes(best.san.includes('#')),
  ];
  return [1, ...x, ...WITH_RATING.map((i) => x[i] * r)];
}

/**
 * From `node scripts/fit-find-chance.mjs fit` (2,168 positions). On games left out of the fit the chances are right
 * to a few points in every tenth (27% said, 29% found; 84% said, 82% found), and the same holds on 328 chess.com games.
 */
const WEIGHTS: readonly number[] = [
  0.3539, 0.5082, 0.1714, 0.6251, 0.524, 0.5153, 0.0876, 0.0442, 1.4629, -0.1165,
  -0.0239, -0.0921, -0.2066, -0.3009, -0.1697, -0.099, -0.3109, 0.2717, -0.2395, 0.5829,
  0.2935, 1.6236, 0.2033, -0.3399, 0.0922, -0.1331, 0.7065, 0.1762, -0.0461, -0.238,
];

/** Ratings the sample covers well. Outside it the nearest end is used. */
const MIN_RATING = 600;
const MAX_RATING = 2400;

/** Chance (0..1) that a player of this rating finds the best move or one as good; null when no move stands out. */
export function findChance(input: FindInput): number | null {
  if (!hasOneGoodMove(input.before, input.mover)) return null;
  const x = findFeatures({ ...input, rating: Math.min(MAX_RATING, Math.max(MIN_RATING, input.rating)) });
  return x && 1 / (1 + Math.exp(-x.reduce((sum, v, i) => sum + v * WEIGHTS[i], 0)));
}

const HARD = 0.35;
const WITHIN_REACH = 0.65;
const ERRORS: ReadonlySet<MoveClass> = new Set<MoveClass>(['inaccuracy', 'mistake', 'miss', 'blunder']);

export interface FindNote {
  /** found: a hard move was played. reach: a findable move was missed. hard: a hard move was missed. */
  kind: 'found' | 'reach' | 'hard';
  chance: number;
  /** One sentence for the coach. */
  text: string;
  /** A few words for tight places ("7 in 10 find it"). */
  short: string;
}

export type RatingScale = 'lichess' | 'chesscom';

/**
 * Lichess ratings run higher. 500 is the shift that best explains the moves of 328 chess.com blitz and rapid games
 * (95% range 400 to 600).
 */
const CHESSCOM_TO_LICHESS = 500;

export interface FindNoteInput {
  move: AnalysedMove;
  /** The move before it, if any. */
  previous?: AnalysedMove;
  /** Evaluation of the position before the move. */
  before: PositionEval | undefined;
  /** Rating of the player who moved, as shown on the site the game comes from. */
  rating: number | undefined;
  scale: RatingScale;
  /** The side the reader played, when known. */
  perspective: Side | null;
}

/** What to say about how hard the best move was to find, or null when there is nothing useful to say. */
export function findNote({ move, previous, before, rating, scale, perspective }: FindNoteInput): FindNote | null {
  if (!before || !rating || move.ply < FIRST_PLY || move.class === 'book' || move.class === 'forced') return null;
  if (!hasOneGoodMove(before, move.color)) return null;
  const error = ERRORS.has(move.class);
  if (!error && move.epLoss >= FOUND_LOSS) return null;
  const lastCapture = previous?.san.includes('x') ? previous.uci.slice(2, 4) : undefined;
  const chance = findChance({ before, mover: move.color, rating: scale === 'lichess' ? rating : rating + CHESSCOM_TO_LICHESS, lastCapture });
  if (chance === null) return null;
  const kind = chance <= HARD ? (error ? 'hard' : 'found') : error && chance >= WITHIN_REACH ? 'reach' : null;
  if (!kind) return null;
  const level = perspective === null ? `rated about ${Math.round(rating / 100) * 100}` : `at ${move.color === perspective ? 'your' : 'their'} level`;
  const tenths = Math.min(9, Math.round(chance * 10));
  const count = tenths < 1 ? 'fewer than 1 in 10' : `${tenths} in 10`;
  const few = tenths < 1 ? count : `only about ${count}`;
  const text = {
    found: `Hard to find: ${few} players ${level} would play it.`,
    reach: `Within reach: about ${count} players ${level} would find the best move.`,
    hard: `Hard to see: ${few} players ${level} would find the best move.`,
  }[kind];
  return { kind, chance, text, short: `${count} find it` };
}

export interface SideRatings {
  white?: number;
  black?: number;
}

/** The note of every move of a game: one entry per report.moves index. */
export function findNotes(report: GameReport, ratings: SideRatings, scale: RatingScale, perspective: Side | null): (FindNote | null)[] {
  return report.moves.map((move, i) =>
    findNote({ move, previous: report.moves[i - 1], before: report.evals[move.ply], rating: move.color === 'w' ? ratings.white : ratings.black, scale, perspective }),
  );
}
