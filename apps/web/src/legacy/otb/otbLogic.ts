/**
 * Over the board: the rules of one game between two people on one device. No React, no storage, no clock of its
 * own: every function that needs the time takes `now` (ms).
 *
 * The state is plain data so it can be saved as it is. Positions are never stored; they are rebuilt from the start
 * position and the moves (`otbPositions`). Any of the nine variants can be played, with no clock or with one of
 * the seven kinds of clock (`clock` is null without one).
 */
import {
  afterMove,
  flagged,
  fromLegacyClock,
  initialClock,
  liveClock,
  sanitizeClockSpec,
  sanitizeClockState,
  timeToFlag,
  type ClockSpec,
  type ClockState,
} from '../clocks/clockLogic.ts';
import { canonicalUci, flagResult, gameOutcome, legacyPgn, replayGame, startFenFor, type LegacyResult } from '../game/gameLogic.ts';
import { isCapture, moveFromUi, opposite, parseFen, parseUci, play, startPosition, toSan, VARIANTS } from '../rules/index.ts';
import type { Color, Move, PocketRole, Position, Role, VariantKey } from '../rules/index.ts';

export type Side = Color;
export type OtbStatus = 'playing' | 'paused' | 'over';

export interface OtbMove {
  uci: string;
  san: string;
  /** The full clock state right after this move. Only in timed games. */
  clock?: ClockState;
}

export interface OtbNames {
  w: string;
  b: string;
}

export interface OtbGame {
  id: string;
  startedAt: number;
  variant: VariantKey;
  /** The position the moves start from (for Chess960 the shuffled start of this game). */
  startFen: string;
  /** Null: no clock. */
  clock: ClockSpec | null;
  /** True: the board turns to the side to move after each move. */
  flip: boolean;
  /** Board staying put only: after each move every piece turns to face the player to move. Missing in older saves. */
  turnPieces?: boolean;
  names: OtbNames;
  moves: OtbMove[];
  /** Both clocks as they were when `turnStartedAt` was set. All zero in a game without a clock. */
  clockState: ClockState;
  /** When the side to move started thinking. Null while paused, before White's first move, or over. */
  turnStartedAt: number | null;
  status: OtbStatus;
  result: LegacyResult | null;
}

export const NAME_MAX = 20;
export const DEFAULT_NAMES: Readonly<OtbNames> = { w: 'White', b: 'Black' };

const NO_CLOCK: ClockState = { w: 0, b: 0, stage: { w: 0, b: 0 }, movesLeft: { w: null, b: null } };
const MAX_PLIES = 800;
const MAX_FEN = 200;

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** One player name: trimmed, at most 20 characters, the default when empty or not text. */
export function cleanName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const s = raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, NAME_MAX).trim();
  return s || fallback;
}

export function cleanNames(raw: unknown): OtbNames {
  const r = isRecord(raw) ? raw : {};
  return { w: cleanName(r.w, DEFAULT_NAMES.w), b: cleanName(r.b, DEFAULT_NAMES.b) };
}

export function turnOf(g: Pick<OtbGame, 'moves'>): Side {
  return g.moves.length % 2 === 0 ? 'w' : 'b';
}

/* ---------- positions ---------- */

const cache = new WeakMap<object, { variant: VariantKey; startFen: string; positions: Position[] }>();

/** positions[0] is the start, the last one is the position now. Rebuilt from the moves and kept until the moves change. */
export function otbPositions(g: Pick<OtbGame, 'variant' | 'startFen' | 'moves'>): Position[] {
  const hit = cache.get(g.moves);
  if (hit && hit.variant === g.variant && hit.startFen === g.startFen) return hit.positions;
  const replayed = replayGame(g.variant, g.startFen, g.moves.map((m) => m.uci));
  const positions = replayed?.positions ?? [parseFen(g.variant, g.startFen) ?? startPosition('standard')];
  cache.set(g.moves, { variant: g.variant, startFen: g.startFen, positions });
  return positions;
}

/** The position after the last move. */
export function otbPosition(g: Pick<OtbGame, 'variant' | 'startFen' | 'moves'>): Position {
  const p = otbPositions(g);
  return p[p.length - 1];
}

/** The move a board gesture means (from, to and a promotion letter, as the board reports it), in its stored form. */
export function uciFromBoard(g: Pick<OtbGame, 'variant' | 'startFen' | 'moves'>, boardUci: string): string | null {
  const m = /^([a-h][1-8])([a-h][1-8])([qrbnk])?$/.exec(boardUci);
  if (!m) return null;
  const pos = otbPosition(g);
  const move = moveFromUi(pos, m[1], m[2], m[3] as Role | undefined);
  return move ? canonicalUci(g.variant, pos, move) : null;
}

/** The stored form of dropping a pocket piece on a square (crazyhouse). */
export function dropUci(role: PocketRole, square: string): string {
  return `${role.toUpperCase()}@${square}`;
}

/* ---------- starting ---------- */

export interface OtbStartOptions {
  id: string;
  now: number;
  variant: VariantKey;
  clock: ClockSpec | null;
  flip: boolean;
  /** With `flip` off: every piece turns to face the player to move. */
  turnPieces?: boolean;
  names?: Partial<OtbNames>;
  /** Chess960 only: which of the 960 starts. Random when missing. */
  chess960Index?: number;
  /** Overrides the start position (tests, and games set up elsewhere). */
  startFen?: string;
}

/** A new game. White to move; with a clock, it starts running (for Black) when White has made the first move. */
export function startOtb(o: OtbStartOptions): OtbGame {
  return {
    id: o.id,
    startedAt: o.now,
    variant: o.variant,
    startFen: o.startFen ?? startFenFor(o.variant, o.chess960Index),
    clock: o.clock,
    flip: o.flip,
    ...(o.turnPieces && !o.flip ? { turnPieces: true } : {}),
    names: cleanNames(o.names),
    moves: [],
    clockState: o.clock ? initialClock(o.clock) : NO_CLOCK,
    turnStartedAt: null,
    status: 'playing',
    result: null,
  };
}

/* ---------- the clocks ---------- */

function runningSide(g: OtbGame): Side | null {
  return g.clock && g.status === 'playing' && g.turnStartedAt !== null ? turnOf(g) : null;
}

/** What both clocks show at `now`, and how much of the delay is left this turn. All zero without a clock. */
export function otbLive(g: OtbGame, now: number): { w: number; b: number; delayLeft: number } {
  if (!g.clock) return { w: 0, b: 0, delayLeft: 0 };
  const running = runningSide(g);
  return liveClock(g.clock, g.clockState, running, running ? now - (g.turnStartedAt as number) : 0);
}

/** The side whose time has run out, or null. Never in a game without a clock or before the clock started. */
export function flaggedOtb(g: OtbGame, now: number): Side | null {
  if (!g.clock || g.status !== 'playing' || g.turnStartedAt === null) return null;
  return flagged(g.clock, g.clockState, turnOf(g), now - g.turnStartedAt);
}

/** Ms from `now` until the running side flags if they do not move; null when no clock is running. */
export function otbTimeToFlag(g: OtbGame, now: number): number | null {
  if (!g.clock || g.status !== 'playing' || g.turnStartedAt === null) return null;
  return timeToFlag(g.clock, g.clockState, turnOf(g), now - g.turnStartedAt);
}

/** The clock state with the running clock's time spent so far taken out, so no clock needs to be running. */
function settled(g: OtbGame, now: number): ClockState {
  if (!g.clock || runningSide(g) === null) return g.clockState;
  const live = otbLive(g, now);
  return { ...g.clockState, w: live.w, b: live.b };
}

function finish(g: OtbGame, result: LegacyResult, clockState: ClockState): OtbGame {
  return { ...g, clockState, turnStartedAt: null, status: 'over', result };
}

/** Stops the running clock. Only timed games can pause. */
export function pauseOtb(g: OtbGame, now: number): OtbGame {
  if (!g.clock || g.status !== 'playing') return g;
  return { ...g, clockState: settled(g, now), turnStartedAt: null, status: 'paused' };
}

/** Starts the clock again. Before White's first move nothing runs yet. */
export function resumeOtb(g: OtbGame, now: number): OtbGame {
  if (g.status !== 'paused') return g;
  return { ...g, turnStartedAt: g.clock && g.moves.length > 0 ? now : null, status: 'playing' };
}

/** The same game as it should be saved: a running clock is paused at `now`. */
export function toSavedOtb(g: OtbGame, now: number): OtbGame {
  return g.status === 'playing' && g.clock ? pauseOtb(g, now) : g;
}

/** `side` ran out of time. The other clock stops where it was. */
export function timeOutOtb(g: OtbGame, side: Side, now: number): OtbGame {
  if (g.status === 'over') return g;
  const pos = otbPosition(g);
  return finish(g, flagResult(pos, side), { ...settled(g, now), [side]: 0 });
}

export function resignOtb(g: OtbGame, side: Side, now: number): OtbGame {
  if (g.status === 'over') return g;
  return finish(g, { winner: opposite(side), reason: 'resign' }, settled(g, now));
}

export function drawOtb(g: OtbGame, now: number): OtbGame {
  if (g.status === 'over') return g;
  return finish(g, { winner: null, reason: 'agreed' }, settled(g, now));
}

/**
 * White's first move spends no time and earns no increment (the clock was not running), so White still has the
 * full time afterwards. It does count as a move for a stage clock.
 */
function firstMoveState(spec: ClockSpec, state: ClockState, mover: Side): ClockState {
  const next = afterMove(spec, state, mover, 0);
  const added = spec.kind === 'increment' || spec.kind === 'stage' ? spec.inc : spec.kind === 'handicap' ? spec[mover].inc : 0;
  next[mover] = Math.max(0, next[mover] - added);
  return next;
}

export type OtbApplyResult =
  | { kind: 'moved'; state: OtbGame; move: Move; san: string; capture: boolean }
  | { kind: 'flagged'; state: OtbGame }
  | { kind: 'illegal'; state: OtbGame };

/**
 * Play `uci` for the side to move at `now`. With a clock the mover's clock is settled by the clock kind and the
 * other clock starts. A mover who had already run out of time does not play: the game ends on time. Nothing is
 * played in a game that is paused or over.
 */
export function applyOtbMove(g: OtbGame, uci: string, now: number): OtbApplyResult {
  if (g.status !== 'playing') return { kind: 'illegal', state: g };
  const late = flaggedOtb(g, now);
  if (late) return { kind: 'flagged', state: timeOutOtb(g, late, now) };
  if (g.moves.length >= MAX_PLIES) return { kind: 'illegal', state: g };
  const positions = otbPositions(g);
  const pos = positions[positions.length - 1];
  const move = parseUci(pos, uci);
  if (!move) return { kind: 'illegal', state: g };
  const san = toSan(pos, move);
  const mover = pos.turn;
  let clockState = g.clockState;
  const entry: OtbMove = { uci: canonicalUci(g.variant, pos, move), san };
  if (g.clock) {
    clockState =
      g.moves.length === 0
        ? firstMoveState(g.clock, g.clockState, mover)
        : afterMove(g.clock, g.clockState, mover, g.turnStartedAt === null ? 0 : Math.max(0, now - g.turnStartedAt));
    entry.clock = clockState;
  }
  const moves = [...g.moves, entry];
  const after = [...positions, play(pos, move)];
  cache.set(moves, { variant: g.variant, startFen: g.startFen, positions: after });
  const next: OtbGame = { ...g, moves, clockState, turnStartedAt: g.clock ? now : null };
  const result = gameOutcome(after);
  return {
    kind: 'moved',
    state: result ? finish(next, result, clockState) : next,
    move,
    san,
    capture: isCapture(pos, move),
  };
}

/**
 * Take back the last move (a game that is not over, with at least one move). With a clock, both clocks go back to
 * exactly what they were when the player who took the move back started thinking about it (delay, stage, moves
 * left and hourglass included), and that player's clock starts again at `now`. Back at the start no clock runs.
 */
export function takeBackOtb(g: OtbGame, now: number): OtbGame {
  if (g.status === 'over' || g.moves.length === 0) return g;
  const moves = g.moves.slice(0, -1);
  if (!g.clock) return { ...g, moves, turnStartedAt: null };
  if (moves.length === 0) return { ...g, moves, clockState: initialClock(g.clock), turnStartedAt: null };
  const clockState = moves[moves.length - 1].clock ?? initialClock(g.clock);
  return { ...g, moves, clockState, turnStartedAt: g.status === 'playing' ? now : null };
}

/* ---------- words ---------- */

export function sideName(g: Pick<OtbGame, 'names'>, s: Side): string {
  return g.names[s];
}

/**
 * Which side sits at the bottom. With the board turning, the side to move (so the phone is handed over and the
 * mover plays from their own side); otherwise White. `manualFlip` turns it the other way round.
 */
export function orientationFor(g: Pick<OtbGame, 'flip' | 'moves'>, manualFlip: boolean): 'white' | 'black' {
  const white = g.flip ? turnOf(g) === 'w' : true;
  return white !== manualFlip ? 'white' : 'black';
}

/**
 * Which pieces are drawn upside down. None when the board turns. With the phone flat between the players: the top
 * player's pieces, or, when the pieces turn, every piece while the top player is to move (so the pieces always face
 * whoever moves next).
 */
export function upsideDownFor(g: Pick<OtbGame, 'flip' | 'turnPieces' | 'moves'>, bottom: Side): Side | 'all' | undefined {
  if (g.flip) return undefined;
  const top = opposite(bottom);
  if (g.turnPieces) return turnOf(g) === top ? 'all' : undefined;
  return top;
}

/* ---------- saving ---------- */

const SAVED_UCI = /^(?:[a-h][1-8][a-h][1-8][qrbnk]?|[pnbrqPNBRQ]@[a-h][1-8])$/;

/**
 * Read a saved game. Null unless everything in it is usable: the moves must be legal from the start position, the
 * numbers finite and the game not over. A timed game comes back paused, with the clocks as they were saved.
 * Understands the current shape and the one before variants and the seven clocks existed (no `variant`, a clock
 * `{ base, inc }`, clocks `{ w, b }`, and `clk` on each move).
 */
export function sanitizeOtbGame(raw: unknown): OtbGame | null {
  if (!isRecord(raw)) return null;
  const r = raw;
  if (typeof r.id !== 'string' || !r.id || r.id.length > 64) return null;
  if (!isNum(r.startedAt) || typeof r.flip !== 'boolean') return null;
  if (r.status === 'over' || r.result) return null;
  if (!Array.isArray(r.moves) || r.moves.length > MAX_PLIES) return null;

  let variant: VariantKey = 'standard';
  if (r.variant !== undefined) {
    const v = VARIANTS.find((x) => x.key === r.variant);
    if (!v) return null;
    variant = v.key;
  }
  let startFen: string;
  if (r.startFen === undefined) {
    if (variant === 'chess960') return null;
    startFen = startFenFor(variant);
  } else {
    if (typeof r.startFen !== 'string' || r.startFen.length > MAX_FEN) return null;
    startFen = r.startFen;
  }
  const start = parseFen(variant, startFen);
  if (!start) return null;

  let clock: ClockSpec | null = null;
  if (r.clock !== null && r.clock !== undefined) {
    if (!isRecord(r.clock)) return null;
    if (typeof r.clock.kind === 'string') {
      clock = sanitizeClockSpec(r.clock);
      if (!clock) return null;
    } else {
      const { base, inc } = r.clock;
      if (!isNum(base) || !isNum(inc) || base <= 0 || inc < 0 || base > 36_000_000 || inc > 3_600_000) return null;
      clock = fromLegacyClock({ base, inc });
    }
  }

  let clockState: ClockState = NO_CLOCK;
  if (clock) {
    if (isRecord(r.clockState)) {
      const s = sanitizeClockState(r.clockState, clock);
      if (!s) return null;
      clockState = s;
    } else {
      const k = r.clocks;
      if (!isRecord(k) || !isNum(k.w) || !isNum(k.b) || k.w < 0 || k.b < 0) return null;
      clockState = { ...initialClock(clock), w: k.w, b: k.b };
    }
  }

  // The last time each side's clock was known, for rebuilding the clock state of older moves.
  const known = clock ? { w: initialClock(clock).w, b: initialClock(clock).b } : { w: 0, b: 0 };
  let pos = start;
  const positions: Position[] = [start];
  const moves: OtbMove[] = [];
  for (const m of r.moves) {
    if (!isRecord(m) || typeof m.uci !== 'string' || !SAVED_UCI.test(m.uci)) return null;
    const move = parseUci(pos, m.uci);
    if (!move) return null;
    const entry: OtbMove = { uci: canonicalUci(variant, pos, move), san: toSan(pos, move) };
    if (clock) {
      if (isRecord(m.clock)) {
        const s = sanitizeClockState(m.clock, clock);
        if (!s) return null;
        entry.clock = s;
        known.w = s.w;
        known.b = s.b;
      } else if (isNum(m.clk) && m.clk >= 0) {
        known[pos.turn] = m.clk;
        entry.clock = { ...initialClock(clock), w: known.w, b: known.b };
      } else {
        return null;
      }
    }
    moves.push(entry);
    pos = play(pos, move);
    positions.push(pos);
  }
  if (gameOutcome(positions)) return null;
  cache.set(moves, { variant, startFen, positions });
  return {
    id: r.id,
    startedAt: r.startedAt,
    variant,
    startFen,
    clock,
    flip: r.flip,
    ...(r.turnPieces === true && !r.flip ? { turnPieces: true } : {}),
    names: cleanNames(r.names),
    moves,
    clockState,
    turnStartedAt: null,
    status: clock ? 'paused' : 'playing',
    result: null,
  };
}

/* ---------- PGN ---------- */

function timeControl(spec: ClockSpec | null): string | undefined {
  if (!spec) return undefined;
  if (spec.kind === 'sudden') return `${Math.round(spec.base / 1000)}+0`;
  if (spec.kind === 'increment') return `${Math.round(spec.base / 1000)}+${Math.round(spec.inc / 1000)}`;
  return undefined;
}

/** The game as PGN. Clock comments only in a timed game: each mover's time after their move. */
export function otbPgn(g: OtbGame, date: Date): string {
  const positions = otbPositions(g);
  return legacyPgn({
    variant: g.variant,
    startFen: g.startFen,
    sans: g.moves.map((m) => m.san),
    result: g.result,
    white: g.names.w,
    black: g.names.b,
    date,
    timeControl: timeControl(g.clock),
    clocks: g.clock ? g.moves.map((m, i) => m.clock?.[positions[i].turn]) : undefined,
  });
}
