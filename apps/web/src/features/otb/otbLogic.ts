/**
 * Over the board: the rules of one game between two people on one device. No React, no storage, no clock of its
 * own: every function that needs the time takes `now` (ms).
 *
 * The state is plain data so it can be saved as it is. The position is never stored; it is rebuilt from the moves.
 * A game can be played with or without a clock (`clock` is null without one).
 */
import { Chess, type Move } from 'chess.js';
import type { GameResult } from '@knightfall/core';
import { detectOutcome, flagOutcome, pgnClock, pgnDate, pgnTime, replay, type GameReason } from '../play/playLogic.ts';

export type Side = 'w' | 'b';
export type OtbReason = GameReason | 'agreed';
export type OtbStatus = 'playing' | 'paused' | 'over';

export interface OtbClock {
  /** Start time per side, ms. */
  base: number;
  /** Added after every move, ms. */
  inc: number;
}

export interface OtbMove {
  uci: string;
  san: string;
  /** The mover's clock after the move (increment included), ms. Only in timed games. */
  clk?: number;
}

export interface OtbGame {
  id: string;
  startedAt: number;
  /** Null: no clock. */
  clock: OtbClock | null;
  /** True: the board turns to the side to move after each move. */
  flip: boolean;
  moves: OtbMove[];
  /** Both clocks as they were when `turnStartedAt` was set. Zero in a game without a clock. */
  clocks: { w: number; b: number };
  /** When the side to move started thinking. Null while paused, before White's first move, or over. */
  turnStartedAt: number | null;
  status: OtbStatus;
  result: GameResult | null;
  reason: OtbReason | null;
}

export interface OtbClockOption {
  id: string;
  label: string;
  clock: OtbClock | null;
}

export const OTB_CLOCKS: readonly OtbClockOption[] = [
  { id: 'none', label: 'No clock', clock: null },
  { id: '1+0', label: '1 + 0', clock: { base: 60_000, inc: 0 } },
  { id: '2+1', label: '2 + 1', clock: { base: 120_000, inc: 1000 } },
  { id: '3+2', label: '3 + 2', clock: { base: 180_000, inc: 2000 } },
  { id: '5+0', label: '5 + 0', clock: { base: 300_000, inc: 0 } },
  { id: '10+0', label: '10 + 0', clock: { base: 600_000, inc: 0 } },
  { id: '15+10', label: '15 + 10', clock: { base: 900_000, inc: 10_000 } },
  { id: '30+0', label: '30 + 0', clock: { base: 1_800_000, inc: 0 } },
];

export const DEFAULT_OTB_CLOCK = 'none';

/** Limits of a clock the players set themselves: whole minutes to start with, whole seconds added per move. */
export const CUSTOM_CLOCK = { minMinutes: 1, maxMinutes: 180, maxIncrement: 180 } as const;

/**
 * A clock from what the players typed: minutes per side and seconds added after each move, both whole numbers.
 * Returns the error to show instead when either is out of range or not a number.
 */
export function customClock(minutes: string, increment: string): { clock: OtbClock } | { error: string } {
  const { minMinutes, maxMinutes, maxIncrement } = CUSTOM_CLOCK;
  const m = minutes.trim();
  const i = increment.trim();
  if (!/^\d+$/.test(m) || +m < minMinutes || +m > maxMinutes) {
    return { error: `Minutes must be a whole number from ${minMinutes} to ${maxMinutes}.` };
  }
  if (!/^\d+$/.test(i) || +i > maxIncrement) {
    return { error: `Seconds added must be a whole number from 0 to ${maxIncrement}.` };
  }
  return { clock: { base: +m * 60_000, inc: +i * 1000 } };
}

/** How fast a clock is, from the time a 40-move game would take one player: start time plus 40 increments. */
export function clockSpeed(c: OtbClock): 'Bullet' | 'Blitz' | 'Rapid' | 'Classical' {
  const s = (c.base + 40 * c.inc) / 1000;
  if (s < 180) return 'Bullet';
  if (s < 480) return 'Blitz';
  if (s < 1500) return 'Rapid';
  return 'Classical';
}

const MAX_PLIES = 800;

const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');

export function turnOf(g: Pick<OtbGame, 'moves'>): Side {
  return g.moves.length % 2 === 0 ? 'w' : 'b';
}

/** The position after the last move. */
export function otbFen(g: Pick<OtbGame, 'moves'>): string {
  return (replay(g.moves) ?? new Chess()).fen();
}

export interface OtbStartOptions {
  id: string;
  now: number;
  clock: OtbClock | null;
  flip: boolean;
}

/** A new game. White to move; with a clock, it starts running (for Black) when White has made the first move. */
export function startOtb(o: OtbStartOptions): OtbGame {
  const base = o.clock ? o.clock.base : 0;
  return {
    id: o.id,
    startedAt: o.now,
    clock: o.clock ? { base: o.clock.base, inc: o.clock.inc } : null,
    flip: o.flip,
    moves: [],
    clocks: { w: base, b: base },
    turnStartedAt: null,
    status: 'playing',
    result: null,
    reason: null,
  };
}

/** The clock of `side` right now. Always 0 in a game without a clock. */
export function clockNow(g: OtbGame, side: Side, now: number): number {
  if (!g.clock) return 0;
  const running = g.status === 'playing' && g.turnStartedAt !== null && turnOf(g) === side;
  const spent = running ? Math.max(0, now - (g.turnStartedAt as number)) : 0;
  return Math.max(0, g.clocks[side] - spent);
}

/** The side whose time has run out, or null. Never in a game without a clock or before the clock started. */
export function flaggedOtb(g: OtbGame, now: number): Side | null {
  if (!g.clock || g.status !== 'playing' || g.turnStartedAt === null) return null;
  const side = turnOf(g);
  return clockNow(g, side, now) <= 0 ? side : null;
}

function finish(g: OtbGame, result: GameResult, reason: OtbReason, clocks: { w: number; b: number }): OtbGame {
  return { ...g, clocks, turnStartedAt: null, status: 'over', result, reason };
}

/** Stops the running clock. Only timed games can pause. */
export function pauseOtb(g: OtbGame, now: number): OtbGame {
  if (!g.clock || g.status !== 'playing') return g;
  const side = turnOf(g);
  return { ...g, clocks: { ...g.clocks, [side]: clockNow(g, side, now) }, turnStartedAt: null, status: 'paused' };
}

/** Starts the clock again. Before White's first move nothing runs yet. */
export function resumeOtb(g: OtbGame, now: number): OtbGame {
  if (g.status !== 'paused') return g;
  return { ...g, turnStartedAt: g.moves.length > 0 ? now : null, status: 'playing' };
}

/** The same game as it should be saved: a running clock is paused at `now`. */
export function toSavedOtb(g: OtbGame, now: number): OtbGame {
  return g.status === 'playing' && g.clock ? pauseOtb(g, now) : g;
}

/** `side` ran out of time. The other clock stops where it was. */
export function timeOutOtb(g: OtbGame, side: Side): OtbGame {
  if (g.status === 'over') return g;
  const o = flagOutcome(replay(g.moves), side);
  return finish(g, o.result, o.reason, { ...g.clocks, [side]: 0 });
}

export function resignOtb(g: OtbGame, side: Side, now: number): OtbGame {
  if (g.status === 'over') return g;
  const p = g.status === 'playing' ? pauseOtb(g, now) : g;
  return finish(g, side === 'w' ? '0-1' : '1-0', 'resign', p.clocks);
}

export function drawOtb(g: OtbGame, now: number): OtbGame {
  if (g.status === 'over') return g;
  const p = g.status === 'playing' ? pauseOtb(g, now) : g;
  return finish(g, '1/2-1/2', 'agreed', p.clocks);
}

export type OtbApplyResult =
  | { kind: 'moved'; state: OtbGame; move: Move }
  | { kind: 'flagged'; state: OtbGame }
  | { kind: 'illegal'; state: OtbGame };

/**
 * Play `uci` for the side to move at `now`. With a clock the mover gets the increment and the other clock starts.
 * White's first move does not spend White's time (the clock was not running) and earns no increment, so White still
 * has the full base afterwards. A mover who had already run out of time does not play: the game ends on time.
 * Nothing is played in a game that is paused or over.
 */
export function applyOtbMove(g: OtbGame, uci: string, now: number): OtbApplyResult {
  if (g.status !== 'playing') return { kind: 'illegal', state: g };
  const late = flaggedOtb(g, now);
  if (late) return { kind: 'flagged', state: timeOutOtb(g, late) };
  if (g.moves.length >= MAX_PLIES) return { kind: 'illegal', state: g };
  const chess = replay(g.moves);
  if (!chess) return { kind: 'illegal', state: g };
  let move: Move;
  try {
    move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return { kind: 'illegal', state: g };
  }
  const side = turnOf(g);
  let next: OtbGame;
  if (g.clock) {
    const first = g.moves.length === 0;
    const clk = first ? g.clocks[side] : clockNow(g, side, now) + g.clock.inc;
    next = {
      ...g,
      moves: [...g.moves, { uci: move.lan, san: move.san, clk }],
      clocks: { ...g.clocks, [side]: clk },
      turnStartedAt: now,
    };
  } else {
    next = { ...g, moves: [...g.moves, { uci: move.lan, san: move.san }], turnStartedAt: null };
  }
  const outcome = detectOutcome(chess);
  return { kind: 'moved', state: outcome ? finish(next, outcome.result, outcome.reason, next.clocks) : next, move };
}

/**
 * Take back the last move (a game that is not over, with at least one move). With a clock: the player who took
 * the move back gets their clock from before it (the clock after their previous move, or the full base), the
 * other clock keeps what it shows now, and the clock of the player to move starts again at `now`.
 */
export function takeBackOtb(g: OtbGame, now: number): OtbGame {
  if (g.status === 'over' || g.moves.length === 0) return g;
  const moves = g.moves.slice(0, -1);
  const mover = turnOf({ moves: g.moves.slice(0, -1) });
  if (!g.clock) return { ...g, moves, turnStartedAt: null };
  const clocks = { w: clockNow(g, 'w', now), b: clockNow(g, 'b', now) };
  const before = g.moves.length - 3;
  clocks[mover] = before >= 0 ? (g.moves[before].clk ?? g.clock.base) : g.clock.base;
  // Back at the start the clock has not started yet, so both sides have the full time again.
  if (moves.length === 0) return { ...g, moves, clocks: { w: g.clock.base, b: g.clock.base }, turnStartedAt: null };
  const running = g.status === 'playing';
  return { ...g, moves, clocks, turnStartedAt: running ? now : null };
}

/* ---------- words ---------- */

const NAMES: Record<Side, string> = { w: 'White', b: 'Black' };

export function sideName(s: Side): string {
  return NAMES[s];
}

/** "White won by checkmate", "Black won on time", "White resigned. Black won", "Draw by agreement". */
export function otbResultText(g: Pick<OtbGame, 'result' | 'reason'>): string {
  if (!g.result || !g.reason) return 'The game is over';
  if (g.reason === 'timeDraw') return 'Draw. The time ran out, but the other side could not have mated';
  const winner: Side | null = g.result === '1-0' ? 'w' : g.result === '0-1' ? 'b' : null;
  if (g.reason === 'resign' && winner) return `${NAMES[other(winner)]} resigned. ${NAMES[winner]} won`;
  if (g.result === '1/2-1/2') {
    const draw: Partial<Record<OtbReason, string>> = {
      agreed: 'by agreement',
      stalemate: 'by stalemate',
      repetition: 'by threefold repetition',
      fifty: 'by the 50-move rule',
      material: 'because neither side can mate',
    };
    return `Draw ${draw[g.reason] ?? ''}`.trim();
  }
  if (!winner) return 'The game is over';
  return `${NAMES[winner]} won ${g.reason === 'time' ? 'on time' : 'by checkmate'}`;
}

/**
 * Which side sits at the bottom. With the board turning, the side to move (so the phone is handed over and the
 * mover plays from their own side); otherwise White. `manualFlip` turns it the other way round.
 */
export function orientationFor(g: Pick<OtbGame, 'flip' | 'moves'>, manualFlip: boolean): 'white' | 'black' {
  const white = g.flip ? turnOf(g) === 'w' : true;
  return white !== manualFlip ? 'white' : 'black';
}

/* ---------- saving ---------- */

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/**
 * Read a saved game. Null unless everything in it is usable: the moves must be legal from the start position, the
 * numbers finite and the game not over. A timed game comes back paused, with the clocks as they were saved.
 */
export function sanitizeOtbGame(raw: unknown): OtbGame | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id || r.id.length > 64) return null;
  if (!isNum(r.startedAt) || typeof r.flip !== 'boolean') return null;
  if (r.status === 'over' || r.result) return null;
  if (!Array.isArray(r.moves) || r.moves.length > MAX_PLIES) return null;

  let clock: OtbClock | null = null;
  if (r.clock !== null && r.clock !== undefined) {
    const c = r.clock as Record<string, unknown>;
    if (typeof c !== 'object' || !isNum(c.base) || !isNum(c.inc)) return null;
    if (c.base <= 0 || c.inc < 0 || c.base > 36_000_000 || c.inc > 3_600_000) return null;
    clock = { base: c.base, inc: c.inc };
  }
  const k = r.clocks as Record<string, unknown> | null | undefined;
  if (!k || typeof k !== 'object' || !isNum(k.w) || !isNum(k.b) || k.w < 0 || k.b < 0) return null;

  const chess = new Chess();
  const moves: OtbMove[] = [];
  for (const m of r.moves) {
    if (typeof m !== 'object' || m === null) return null;
    const mm = m as Record<string, unknown>;
    if (typeof mm.uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(mm.uci)) return null;
    if (clock && (!isNum(mm.clk) || mm.clk < 0)) return null;
    try {
      const mv = chess.move({ from: mm.uci.slice(0, 2), to: mm.uci.slice(2, 4), promotion: mm.uci[4] });
      moves.push(clock ? { uci: mv.lan, san: mv.san, clk: mm.clk as number } : { uci: mv.lan, san: mv.san });
    } catch {
      return null;
    }
  }
  if (detectOutcome(chess)) return null;
  return {
    id: r.id,
    startedAt: r.startedAt,
    clock,
    flip: r.flip,
    moves,
    clocks: clock ? { w: k.w, b: k.b } : { w: 0, b: 0 },
    turnStartedAt: null,
    status: clock ? 'paused' : 'playing',
    result: null,
    reason: null,
  };
}

/* ---------- PGN ---------- */

/** A tag value that cannot break the header line. */
function tag(v: string): string {
  return v.replace(/[\r\n]+/g, ' ').replace(/\\/g, '').replace(/"/g, "'").trim();
}

/** The game as PGN. Clock comments only in a timed game. */
export function otbPgn(g: OtbGame, date: Date): string {
  const result: GameResult = g.result ?? '*';
  const termination = g.reason === 'time' || g.reason === 'timeDraw' ? 'Time forfeit' : 'Normal';
  const headers: [string, string][] = [
    ['Event', 'Over the board'],
    ['Site', 'Knightfall'],
    ['Date', pgnDate(date)],
    ['UTCDate', pgnDate(date)],
    ['UTCTime', pgnTime(date)],
    ['White', tag('White')],
    ['Black', tag('Black')],
    ['Result', result],
    ['TimeControl', g.clock ? `${Math.round(g.clock.base / 1000)}+${Math.round(g.clock.inc / 1000)}` : '-'],
    ['Termination', termination],
  ];
  const text: string[] = [];
  g.moves.forEach((m, i) => {
    // Black's move after a comment needs its number written out ("1...").
    if (i % 2 === 0) text.push(`${i / 2 + 1}. ${m.san}`);
    else text.push(g.clock ? `${Math.floor(i / 2) + 1}... ${m.san}` : m.san);
    if (g.clock && m.clk !== undefined) text.push(`{ [%clk ${pgnClock(m.clk)}] }`);
  });
  text.push(result);
  return `${headers.map(([k, v]) => `[${k} "${v}"]`).join('\n')}\n\n${text.join(' ')}\n`;
}
