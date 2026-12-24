/**
 * Pure rules shared by the offline games (Computer and Over the board): replaying a game, its result,
 * its PGN, and how to set up the engine for a variant. No React, no timers.
 */
import { ENGINES } from '../../shared/engine/engines.ts';
import { pgnClock, pgnDate } from '../../features/play/playLogic.ts';
import {
  moveToUci,
  opposite,
  outcome,
  parseFen,
  parseUci,
  play,
  positionKey,
  reasonText,
  startPosition,
  toFen,
  toSan,
} from '../rules/index.ts';
import type { Color, Move, Position, Reason, VariantKey } from '../rules/index.ts';

export const PGN_VARIANT: Record<VariantKey, string> = {
  standard: 'Standard',
  crazyhouse: 'Crazyhouse',
  chess960: 'Chess960',
  kingOfTheHill: 'King of the Hill',
  threeCheck: 'Three-check',
  antichess: 'Antichess',
  atomic: 'Atomic',
  horde: 'Horde',
  racingKings: 'Racing Kings',
  trapDoor: 'Trap Door',
};

export function startFenFor(variant: VariantKey, chess960Index?: number): string {
  return toFen(startPosition(variant, chess960Index));
}

/** positions[0] is the start; sans[i] is the move that leads to positions[i + 1]. Null on a bad FEN or an illegal move. */
export function replayGame(
  variant: VariantKey,
  startFen: string,
  ucis: readonly string[],
): { positions: Position[]; sans: string[] } | null {
  const start = parseFen(variant, startFen);
  if (!start) return null;
  const positions: Position[] = [start];
  const sans: string[] = [];
  let pos = start;
  for (const uci of ucis) {
    const move = parseUci(pos, uci);
    if (!move) return null;
    sans.push(toSan(pos, move));
    pos = play(pos, move);
    positions.push(pos);
  }
  return { positions, sans };
}

export type LegacyReason = Reason | 'repetition' | 'timeout' | 'timeoutDraw' | 'resign' | 'agreed';

export interface LegacyResult {
  winner: Color | null;
  reason: LegacyReason;
}

/** The result of the game as it stands, or null while it goes on. Three-fold repetition is a draw. */
export function gameOutcome(positions: readonly Position[]): LegacyResult | null {
  const last = positions[positions.length - 1];
  if (!last) return null;
  const o = outcome(last);
  if (o) return o;
  const key = positionKey(last);
  let seen = 0;
  for (const p of positions) if (positionKey(p) === key) seen++;
  return seen >= 3 ? { winner: null, reason: 'repetition' } : null;
}

/** True when `side` has nothing but its king (and, in crazyhouse, an empty pocket). */
function bareKing(pos: Position, side: Color): boolean {
  for (const p of pos.board) if (p && p.color === side && p.role !== 'k') return false;
  if (pos.pockets) {
    const pk = pos.pockets[side];
    if (pk.p + pk.n + pk.b + pk.r + pk.q > 0) return false;
  }
  return true;
}

/** `flaggedSide` ran out of time: the other side wins, unless it cannot possibly mate. */
export function flagResult(pos: Position, flaggedSide: Color): LegacyResult {
  const other = opposite(flaggedSide);
  if (pos.variant !== 'antichess' && bareKing(pos, other)) return { winner: null, reason: 'timeoutDraw' };
  return { winner: other, reason: 'timeout' };
}

export function resultText(r: LegacyResult): string {
  const name = (c: Color) => (c === 'w' ? 'White' : 'Black');
  switch (r.reason) {
    case 'repetition':
      return 'Draw by repetition';
    case 'timeout':
      return r.winner ? `${name(r.winner)} won on time` : 'Draw on time';
    case 'timeoutDraw':
      return 'Draw: time ran out, but the other side cannot win';
    case 'resign':
      return r.winner ? `${name(opposite(r.winner))} resigned. ${name(r.winner)} won` : 'Resigned';
    case 'agreed':
      return 'Draw by agreement';
    default:
      return reasonText(r.reason, r.winner);
  }
}

export function pgnResult(r: LegacyResult | null): '1-0' | '0-1' | '1/2-1/2' | '*' {
  if (!r) return '*';
  return r.winner === 'w' ? '1-0' : r.winner === 'b' ? '0-1' : '1/2-1/2';
}

function tag(v: string): string {
  return v.replace(/[\r\n]+/g, ' ').replace(/\\/g, '').replace(/"/g, "'").trim();
}

/** clocks[i] is the mover's time left (ms) after move i; shown as an h:mm:ss comment. */
function clk(ms: number): string {
  return pgnClock(ms).replace(/\.\d$/, '');
}

export function legacyPgn(g: {
  variant: VariantKey;
  startFen: string;
  sans: readonly string[];
  result: LegacyResult | null;
  white: string;
  black: string;
  date: Date;
  timeControl?: string;
  clocks?: readonly (number | undefined)[];
}): string {
  const res = pgnResult(g.result);
  const headers: [string, string][] = [
    ['Event', 'Offline game'],
    ['Site', 'Knightfall'],
    ['Date', pgnDate(g.date)],
    ['White', g.white],
    ['Black', g.black],
    ['Result', res],
  ];
  if (g.variant !== 'standard') headers.push(['Variant', PGN_VARIANT[g.variant]]);
  if (g.variant === 'chess960' || g.startFen !== startFenFor(g.variant)) {
    headers.push(['SetUp', '1'], ['FEN', g.startFen]);
  }
  if (g.timeControl) headers.push(['TimeControl', g.timeControl]);

  const start = parseFen(g.variant, g.startFen);
  let ply = start ? (start.turn === 'w' ? 0 : 1) : 0;
  let fullmove = start ? start.fullmoves : 1;
  const parts: string[] = [];
  g.sans.forEach((san, i) => {
    const white = ply % 2 === 0;
    if (white) parts.push(`${fullmove}.`);
    else if (i === 0) parts.push(`${fullmove}...`);
    parts.push(san);
    const c = g.clocks?.[i];
    if (typeof c === 'number') parts.push(`{[%clk ${clk(c)}]}`);
    if (!white) fullmove++;
    ply++;
  });
  parts.push(res);
  const head = headers.map(([k, v]) => `[${k} "${tag(v)}"]`).join('\n');
  return `${head}\n\n${parts.join(' ')}\n`;
}

/** Only standard chess can be opened in Game Review. */
export function reviewable(variant: VariantKey): boolean {
  return variant === 'standard';
}

export const AI_LEVELS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8];

const DEPTHS = [5, 5, 5, 5, 5, 8, 13, 22];

export function levelSettings(level: number): { skill: number; moveTimeMs: number; depth: number } {
  const l = Math.min(8, Math.max(1, Math.round(level)));
  return { skill: Math.round(((l - 1) * 20) / 7), moveTimeMs: l * 625, depth: DEPTHS[l - 1] };
}

const VARIANT_ENGINE_URL = '/engine/variants/stockfish.wasm.js';

const UCI_VARIANT: Partial<Record<VariantKey, string>> = {
  crazyhouse: 'crazyhouse',
  kingOfTheHill: 'kingofthehill',
  threeCheck: '3check',
  atomic: 'atomic',
  horde: 'horde',
  racingKings: 'racingkings',
};

/** Which engine file plays this variant, and its UCI options. Null when no engine can (antichess). */
export function engineSetup(variant: VariantKey): { url: string; options: [string, string][] } | null {
  // Trap Door opens as ordinary chess; the engine for it takes over before the ring falls.
  if (variant === 'standard' || variant === 'trapDoor') return { url: ENGINES.lite.url, options: [] };
  if (variant === 'chess960') return { url: ENGINES.lite.url, options: [['UCI_Chess960', 'true']] };
  const v = UCI_VARIANT[variant];
  return v ? { url: VARIANT_ENGINE_URL, options: [['UCI_Variant', v]] } : null;
}

const NORMAL_START: readonly VariantKey[] = ['standard', 'crazyhouse', 'kingOfTheHill', 'threeCheck', 'atomic', 'trapDoor'];

/** What to hand the engine as the position the move list starts from. */
export function engineStart(variant: VariantKey, startFen: string): string {
  if (NORMAL_START.includes(variant) && startFen === startFenFor(variant)) return 'startpos';
  const pos = parseFen(variant, startFen);
  return pos ? toFen(pos) : startFen;
}

/** Every move is stored in this form; it is also what the engine expects and returns. */
export function canonicalUci(variant: VariantKey, pos: Position, move: Move): string {
  return moveToUci(pos, move, variant === 'chess960');
}
