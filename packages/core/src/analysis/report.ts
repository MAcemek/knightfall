import { Chess, type Square } from 'chess.js';
import type { Puzzle } from '../types.ts';
import { uciToMove, validateLine } from '../validate.ts';
import { classifyMove } from './classify.ts';
import { moveInsight } from './insight.ts';
import { epMoveAccuracy, expectedPointsLoss, meanAccuracy, NEAR_BEST_LOSS } from './expectedPoints.ts';
import { pieceMaterial } from './pieceSafety.ts';
import { estimateGameRating } from './rating.ts';
import type { AnalysedMove, GamePhase, GameReport, MoveClass, OpeningTable, PositionEval, Side, SideNumbers } from './types.ts';
import { MOVE_CLASSES, REPORT_VERSION } from './types.ts';
import { averageCpLoss, centipawnLoss, gameAccuracy, winPercent, winPercentFor } from './winning.ts';

/** Turns a move list plus one evaluation per position into the report the review page shows. Pure. */

/** EPD = the first four FEN fields (placement, side, castling, en passant). */
export function epdOf(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

/** Piece placement only (first FEN field): how known opening positions are looked up. */
export function placementOf(fen: string): string {
  return fen.split(' ')[0];
}

/** Opening table keyed by piece placement (first hit wins), cached per table. */
const placementCache = new WeakMap<OpeningTable, Map<string, [string, string]>>();
export function openingByPlacement(openings: OpeningTable): Map<string, [string, string]> {
  let m = placementCache.get(openings);
  if (!m) {
    m = new Map();
    for (const [epd, hit] of Object.entries(openings)) {
      const key = placementOf(epd);
      if (!m.has(key)) m.set(key, hit);
    }
    placementCache.set(openings, m);
  }
  return m;
}

export function sideToMove(fen: string): Side {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

/** Evaluation of a finished position, or null when the game goes on (then the engine must be asked). */
export function terminalEval(fen: string): PositionEval | null {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  if (chess.isCheckmate()) {
    // The side to move is mated.
    return { fen, depth: 0, source: 'terminal', lines: [], score: { mate: chess.turn() === 'w' ? -1 : 1 }, terminal: 'checkmate' };
  }
  if (chess.isStalemate()) return { fen, depth: 0, source: 'terminal', lines: [], score: { cp: 0 }, terminal: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { fen, depth: 0, source: 'terminal', lines: [], score: { cp: 0 }, terminal: 'draw' };
  return null;
}

/** The opening ends after 8 full moves or with the last book move, whichever is later (at most 15 full moves). */
const OPENING_MIN_PLIES = 16;
const OPENING_MAX_PLIES = 30;
/** The endgame starts when both sides together have at most this much piece material (pawns excluded). */
const ENDGAME_MATERIAL = 13;
/** Advanced stats: a position is tactical when the second-best move loses at least this much (expected points). */
const TACTICAL_SECOND_LOSS = 0.1;

function emptyCounts(): Record<MoveClass, number> {
  return Object.fromEntries(MOVE_CLASSES.map((c) => [c, 0])) as Record<MoveClass, number>;
}

function sanOf(fen: string, uci: string): string | null {
  try {
    return new Chess(fen).move(uciToMove(uci)).san;
  } catch {
    return null;
  }
}

/** A position is a book position when its piece placement is in the opening table. */
export function isBookPosition(openings: OpeningTable | null, fen: string): boolean {
  return !!openings && openingByPlacement(openings).has(placementOf(fen));
}

export interface AnalyseMoveInput {
  ply: number;
  moveNumber: number;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  /** Evaluations of the two positions, `score` White-POV. */
  before: PositionEval;
  after: PositionEval;
  isBook: boolean;
  phase: GamePhase;
  /** Label of the move before this one. */
  previous?: MoveClass;
  /** Square the move before this one captured on. */
  lastCapture?: Square;
  /** Opening name for the coach's tip. */
  opening: string | null;
}

/** One move labelled, scored and explained. Game moves and variation moves both go through here. */
export function analyseMove(input: AnalyseMoveInput): AnalysedMove {
  const { ply, moveNumber, san, uci, fenBefore, fenAfter, before, after, isBook, phase, previous, opening } = input;
  const color = sideToMove(fenBefore);
  const lastCapture = input.lastCapture ? { lastCapture: input.lastCapture } : {};
  const cls = classifyMove({ ...lastCapture, fenBefore, fenAfter, uci, mover: color, before, after, isBook, previous });
  const epLoss = expectedPointsLoss(before.score, after.score, color);
  const bestUci = before.lines[0]?.pv[0];
  const bestSan = bestUci ? sanOf(fenBefore, bestUci) : null;
  const move: AnalysedMove = {
    ply,
    color,
    moveNumber,
    san,
    uci,
    fenBefore,
    fenAfter,
    class: cls,
    phase,
    winBefore: winPercentFor(before.score, color),
    winAfter: winPercentFor(after.score, color),
    epLoss,
    accuracy: epMoveAccuracy(epLoss),
    cpLoss: centipawnLoss(before.score, after.score, color),
    ...(bestUci && bestSan ? { best: { uci: bestUci, san: bestSan } } : {}),
  };
  const insight = moveInsight({ ...lastCapture, fenBefore, fenAfter, uci, mover: color, class: cls, evalBefore: before, evalAfter: after, opening });
  if (insight.motif !== 'none' || insight.best) move.insight = insight;
  return move;
}

export interface ReportInput {
  startFen: string;
  sans: string[];
  ucis: string[];
  /** sans.length + 1 positions (as produced by parsePgnGame). */
  fens: string[];
  /** One evaluation per entry of `fens`, each with `score` White-POV. */
  evals: PositionEval[];
  /** Opening table, or null to skip book detection. */
  openings: OpeningTable | null;
  /** Players' known ratings (anchor the game-rating estimate). */
  ratings?: { white?: number | null; black?: number | null };
}

/**
 * Accuracy per side worked out from the stored losses. For lists of saved reviews: a review made by an older version
 * shows today's number at once, without waiting to be rebuilt.
 */
export function reportAccuracy(report: Pick<GameReport, 'moves'>): SideNumbers {
  const of = (c: Side) => meanAccuracy(report.moves.filter((m) => m.color === c).map((m) => epMoveAccuracy(m.epLoss)));
  return { white: of('w'), black: of('b') };
}

/** Build the full report. Throws if the array lengths do not line up. */
export function buildReport(input: ReportInput): GameReport {
  const { startFen, sans, ucis, fens, evals, openings, ratings } = input;
  const n = sans.length;
  if (ucis.length !== n || fens.length !== n + 1 || evals.length !== n + 1) throw new Error('buildReport: array lengths do not match');

  // Book: the position after the move (piece placement) is a known opening position, at any ply.
  // The opening name is the last hit of the unbroken run from the start.
  const byPlacement = openings ? openingByPlacement(openings) : null;
  const isBook = fens.slice(1).map((f) => isBookPosition(openings, f));
  let bookPlies = 0;
  let opening: GameReport['opening'] = null;
  if (byPlacement) {
    for (let i = 0; i < n && i < OPENING_MAX_PLIES; i++) {
      const hit = openings![epdOf(fens[i + 1])] ?? byPlacement.get(placementOf(fens[i + 1]));
      if (!hit) break;
      bookPlies = i + 1;
      opening = { eco: hit[0], name: hit[1], ply: i + 1 };
    }
  }
  const openingEnd = Math.min(OPENING_MAX_PLIES, Math.max(OPENING_MIN_PLIES, bookPlies));
  let endgameStart = n;
  for (let i = 0; i < n; i++) {
    if (pieceMaterial(fens[i]) <= ENDGAME_MATERIAL) {
      endgameStart = i;
      break;
    }
  }

  const firstMover = sideToMove(startFen);
  const startMoveNo = Number(startFen.split(' ')[5]) || 1;
  const moves: AnalysedMove[] = [];
  for (let i = 0; i < n; i++) {
    const prev = i > 0 ? new Chess(fens[i - 1]).move(uciToMove(ucis[i - 1])) : null;
    const phase: GamePhase = i >= endgameStart ? 'endgame' : i < openingEnd ? 'opening' : 'middlegame';
    moves.push(
      analyseMove({
        ply: i,
        moveNumber: startMoveNo + Math.floor((i + (firstMover === 'b' ? 1 : 0)) / 2),
        san: sans[i],
        uci: ucis[i],
        fenBefore: fens[i],
        fenAfter: fens[i + 1],
        before: evals[i],
        after: evals[i + 1],
        isBook: isBook[i],
        phase,
        previous: moves[i - 1]?.class,
        lastCapture: prev?.captured ? prev.to : undefined,
        opening: opening?.name ?? null,
      }),
    );
  }

  const whiteWin = evals.map((e) => winPercent(e.score));
  const of = (side: Side) => moves.filter((m) => m.color === side);
  const perSide = (f: (ms: AnalysedMove[]) => number | null): SideNumbers => ({ white: f(of('w')), black: f(of('b')) });
  const acpl = perSide((ms) => averageCpLoss(ms.map((m) => m.cpLoss)));
  const counts = { white: emptyCounts(), black: emptyCounts() };
  for (const m of moves) counts[m.color === 'w' ? 'white' : 'black'][m.class]++;
  const phaseAcc = (phase: GamePhase): SideNumbers => perSide((ms) => meanAccuracy(ms.filter((m) => m.phase === phase).map((m) => m.accuracy)));

  // Advanced stats. Tactics: positions with one clearly best move, or a chance the opponent just handed over.
  const tactical = (m: AnalysedMove): boolean => {
    const ev = evals[m.ply];
    const second = ev.lines[1];
    if (second && expectedPointsLoss(ev.score, second.score, m.color) >= TACTICAL_SECOND_LOSS) return true;
    const prev = m.ply > 0 ? moves[m.ply - 1].class : undefined;
    return prev === 'mistake' || prev === 'blunder' || prev === 'miss';
  };
  const meanAcc = (ms: AnalysedMove[]) => meanAccuracy(ms.map((m) => m.accuracy));
  const advanced = {
    opening: perSide((ms) => meanAcc(ms.filter((m) => m.phase === 'opening'))),
    tactics: perSide((ms) => meanAcc(ms.filter((m) => m.phase !== 'opening' && tactical(m)))),
    strategy: perSide((ms) => meanAcc(ms.filter((m) => m.phase !== 'opening' && !tactical(m)))),
    endgame: perSide((ms) => meanAcc(ms.filter((m) => m.phase === 'endgame'))),
  };
  const accuracy = perSide(meanAcc);
  const ratingAccuracy: SideNumbers = { white: gameAccuracy(whiteWin, 'w', firstMover), black: gameAccuracy(whiteWin, 'b', firstMover) };

  const keyMoments = moves
    .map((m) => ({ ply: m.ply, swing: Math.abs(whiteWin[m.ply + 1] - whiteWin[m.ply]) }))
    .filter((x) => x.swing > 10)
    .sort((a, b) => b.swing - a.swing || a.ply - b.ply)
    .slice(0, 3)
    .map((x) => x.ply)
    .sort((a, b) => a - b);

  return {
    version: REPORT_VERSION,
    startFen,
    moves,
    evals,
    accuracy,
    ratingAccuracy,
    estimatedRating: {
      white: estimateGameRating(accuracy.white, ratings?.white, ratings?.black),
      black: estimateGameRating(accuracy.black, ratings?.black, ratings?.white),
    },
    advanced,
    acpl,
    counts,
    phases: { opening: phaseAcc('opening'), middlegame: phaseAcc('middlegame'), endgame: phaseAcc('endgame') },
    keyMoments,
    opening,
  };
}

/* ---------- "Practice your mistakes" ---------- */

/** Classes that become practice puzzles. */
export const PRACTICE_CLASSES: ReadonlySet<MoveClass> = new Set<MoveClass>(['blunder', 'mistake', 'miss']);
/**
 * A move must lose at least this many expected points (about 1.2 pawns from an equal position) to become an exercise
 * for a puzzle or the Blunder check drill. The labels are stricter: a "mistake" can be a small slip that nobody should
 * be asked to find.
 */
export const CLEAR_ERROR_LOSS = 0.1;
/** Longest solution taken from the engine line (solver, reply, solver, reply, solver). */
const PRACTICE_MAX_PLIES = 5;
/** Ids of puzzles made from games start with this (shared/puzzleSource.ts resolves them from customPuzzles). */
export const GAME_PUZZLE_PREFIX = 'game-';

export interface PracticeOptions {
  /** Stable key of the game (StoredGame.key). */
  gameKey: string;
  /** Whose mistakes to turn into puzzles. */
  side: Side;
  /** Puzzle rating to store (the player's game rating when known). */
  rating: number;
  /** e.g. "vs Night-King96". Used in the title. */
  label: string;
}

/**
 * One puzzle per clear blunder / mistake / miss of `side`: "find the move you should have played".
 * The puzzle starts one ply earlier with the opponent's move as the setup move (Lichess convention,
 * opponentFirst = true) when there is one, then follows the engine's best line for up to 5 plies,
 * always ending on a solver move. Positions without a usable engine line are skipped.
 */
export function mistakePuzzles(report: GameReport, opts: PracticeOptions): Puzzle[] {
  const out: Puzzle[] = [];
  for (const m of report.moves) {
    if (m.color !== opts.side || !PRACTICE_CLASSES.has(m.class) || m.epLoss < CLEAR_ERROR_LOSS) continue;
    const pv = report.evals[m.ply]?.lines[0]?.pv ?? [];
    if (!pv.length || pv[0] === m.uci) continue;
    let line = pv.slice(0, PRACTICE_MAX_PLIES);
    if (line.length % 2 === 0) line = line.slice(0, -1);
    const setup = m.ply > 0 ? report.moves[m.ply - 1] : null;
    const fen = setup ? setup.fenBefore : m.fenBefore;
    const moves = setup ? [setup.uci, ...line] : line;
    if (validateLine(fen, moves) !== null) continue;
    // Engine line 2 is an equally good first move when it loses under NEAR_BEST_LOSS (same rule as judgeRetry in coach.ts).
    const ev = report.evals[m.ply];
    const second = ev?.lines[1];
    const alt = ev && second && second.pv[0] && second.pv[0] !== pv[0] && expectedPointsLoss(ev.lines[0].score, second.score, m.color) < NEAR_BEST_LOSS ? second.pv[0] : null;
    const firstIdx = setup ? 1 : 0;
    const alts = alt && validateLine(fen, [...(setup ? [setup.uci] : []), alt]) === null ? { [firstIdx]: [alt] } : null;
    out.push({
      id: `${GAME_PUZZLE_PREFIX}${opts.gameKey}-${m.ply}`,
      fen,
      moves,
      opponentFirst: !!setup,
      rating: Math.round(opts.rating),
      themes: ['from-game', m.class],
      source: 'custom',
      title: `Your game ${opts.label} · move ${m.moveNumber}`,
      ...(alts ? { alts } : {}),
    });
  }
  return out;
}
