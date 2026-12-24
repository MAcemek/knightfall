/**
 * Computer: the rules of one game against Stockfish, offline. No React, no storage, no engine, no clock: the
 * game is plain data that is saved as it is. Positions are never stored; they are rebuilt from the moves.
 */
import { canonicalUci, gameOutcome, legacyPgn, replayGame, startFenFor } from '../game/gameLogic.ts';
import type { LegacyResult } from '../game/gameLogic.ts';
import { opposite, parseFen, parseUci, play, toSan, VARIANTS } from '../rules/index.ts';
import type { Color, Position, VariantKey } from '../rules/index.ts';

export type Side = Color;

export interface AiMove {
  uci: string;
  san: string;
}

export interface AiGame {
  id: string;
  startedAt: number;
  variant: VariantKey;
  startFen: string;
  /** The side the person plays. */
  you: Side;
  /** 1 to 8. */
  level: number;
  moves: AiMove[];
  status: 'playing' | 'over';
  result: LegacyResult | null;
}

export type AiColorChoice = Side | 'random';

export interface AiPrefs {
  variant: VariantKey;
  level: number;
  color: AiColorChoice;
}

/** Every variant an engine here can play: all but antichess. */
export const AI_VARIANTS: readonly VariantKey[] = VARIANTS.filter((v) => v.key !== 'antichess').map((v) => v.key);

export const ANTICHESS_NOTE = 'Antichess is over the board only: no engine here plays it.';

export const AI_MIN_LEVEL = 1;
export const AI_MAX_LEVEL = 8;

/** 1 to 8, for drawing the level picker. */
export const AI_LEVELS_LIST: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8];

export const DEFAULT_AI_PREFS: AiPrefs = { variant: 'standard', level: 3, color: 'w' };

/** A very long game is never a real one; this bounds what a damaged save can cost to replay. */
const MAX_MOVES = 1000;

export function isAiVariant(v: unknown): v is VariantKey {
  return typeof v === 'string' && (AI_VARIANTS as readonly string[]).includes(v);
}

function validLevel(l: unknown): l is number {
  return typeof l === 'number' && Number.isInteger(l) && l >= AI_MIN_LEVEL && l <= AI_MAX_LEVEL;
}

/** Stockfish only plays the opening of Trap Door, so the opponent there is not named after it. */
export function engineName(level: number, variant?: VariantKey): string {
  return variant === 'trapDoor' ? `Computer level ${level}` : `Stockfish level ${level}`;
}

export const TRAP_DOOR_ENGINE_NOTE =
  "Stockfish plays the opening. Knightfall's own engine takes over before the trap doors open, because Stockfish does not know this rule.";

/** The last full move Stockfish plays in a Trap Door game. */
export const STOCKFISH_TRAP_MOVES = 6;

/** True when the move now due is for Knightfall's own engine and not Stockfish. */
export function ownEngineTurn(g: AiGame): boolean {
  if (g.variant !== 'trapDoor' || !isEngineTurn(g)) return false;
  const pos = aiPosition(g);
  return !!pos && pos.fullmoves > STOCKFISH_TRAP_MOVES;
}

/** What each level feels like, in one line. */
export function levelHint(level: number): string {
  if (level <= 2) return 'Beginner';
  if (level <= 4) return 'Casual';
  if (level <= 6) return 'Club';
  return 'Strong';
}

/* ---------- starting ---------- */

export interface StartAiOptions {
  id: string;
  now: number;
  variant: VariantKey;
  level: number;
  color: AiColorChoice;
  random: () => number;
  chess960Index?: number;
}

export function startAi(o: StartAiOptions): AiGame {
  const you: Side = o.color === 'random' ? (o.random() < 0.5 ? 'w' : 'b') : o.color;
  let index: number | undefined;
  if (o.variant === 'chess960') index = o.chess960Index ?? Math.min(959, Math.floor(o.random() * 960));
  return {
    id: o.id,
    startedAt: o.now,
    variant: o.variant,
    startFen: startFenFor(o.variant, index),
    you,
    level: Math.min(AI_MAX_LEVEL, Math.max(AI_MIN_LEVEL, Math.round(o.level))),
    moves: [],
    status: 'playing',
    result: null,
  };
}

/* ---------- positions ---------- */

/** positions[0] is the start; positions[i] is the position after i moves. Null when the game cannot be replayed. */
export function aiPositions(g: AiGame): Position[] | null {
  return replayGame(g.variant, g.startFen, g.moves.map((m) => m.uci))?.positions ?? null;
}

/** The position now. */
export function aiPosition(g: AiGame): Position | null {
  const p = aiPositions(g);
  return p ? p[p.length - 1] : null;
}

/** True while it is the engine's move. */
export function isEngineTurn(g: AiGame): boolean {
  if (g.status !== 'playing') return false;
  const pos = aiPosition(g);
  return !!pos && pos.turn !== g.you;
}

/* ---------- moves ---------- */

/** The game after `uci`, or null when it is illegal or the game is over. The move is stored in canonical form. */
export function applyAiMove(g: AiGame, uci: string): AiGame | null {
  if (g.status !== 'playing') return null;
  const positions = aiPositions(g);
  if (!positions) return null;
  const pos = positions[positions.length - 1];
  const move = parseUci(pos, uci);
  if (!move) return null;
  const next = play(pos, move);
  const result = gameOutcome([...positions, next]);
  return {
    ...g,
    moves: [...g.moves, { uci: canonicalUci(g.variant, pos, move), san: toSan(pos, move) }],
    status: result ? 'over' : 'playing',
    result,
  };
}

/** Back to the person's previous turn: the engine's reply and the person's own move are dropped. Null when there is none. */
export function takeBackAi(g: AiGame): AiGame | null {
  if (g.status !== 'playing') return null;
  const positions = aiPositions(g);
  if (!positions) return null;
  for (let i = g.moves.length - 1; i >= 0; i--) {
    if (positions[i].turn === g.you) return { ...g, moves: g.moves.slice(0, i), status: 'playing', result: null };
  }
  return null;
}

export function resignAi(g: AiGame): AiGame {
  if (g.status !== 'playing') return g;
  return { ...g, status: 'over', result: { winner: opposite(g.you), reason: 'resign' } };
}

/* ---------- PGN ---------- */

export function aiPgn(g: AiGame, playerName: string): string {
  const you = playerName.trim() || 'You';
  const engine = engineName(g.level, g.variant);
  return legacyPgn({
    variant: g.variant,
    startFen: g.startFen,
    sans: g.moves.map((m) => m.san),
    result: g.result,
    white: g.you === 'w' ? you : engine,
    black: g.you === 'b' ? you : engine,
    date: new Date(g.startedAt),
  });
}

/* ---------- saved data ---------- */

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * A saved game read back from storage. The moves are replayed (and written in canonical form again); a game that
 * does not replay, or whose status or result does not fit its moves, is rejected.
 */
export function sanitizeAiGame(raw: unknown): AiGame | null {
  if (!isObj(raw)) return null;
  const { id, startedAt, variant, startFen, you, level, moves, status, result } = raw;
  if (typeof id !== 'string' || !id || id.length > 100) return null;
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) return null;
  if (!isAiVariant(variant)) return null;
  if (typeof startFen !== 'string' || startFen.length > 200 || !parseFen(variant, startFen)) return null;
  if (you !== 'w' && you !== 'b') return null;
  if (!validLevel(level)) return null;
  if (!Array.isArray(moves) || moves.length > MAX_MOVES) return null;
  if (status !== 'playing' && status !== 'over') return null;

  const ucis: string[] = [];
  for (const m of moves) {
    if (!isObj(m) || typeof m.uci !== 'string') return null;
    ucis.push(m.uci);
  }
  const replay = replayGame(variant, startFen, ucis);
  if (!replay) return null;
  // Rebuild every move in canonical form from the position it was played in.
  const canon: AiMove[] = [];
  for (let i = 0; i < ucis.length; i++) {
    const pos = replay.positions[i];
    const move = parseUci(pos, ucis[i]);
    if (!move) return null;
    canon.push({ uci: canonicalUci(variant, pos, move), san: replay.sans[i] });
  }

  const natural = gameOutcome(replay.positions);
  let res: LegacyResult | null = null;
  if (status === 'playing') {
    if (natural || result !== null) return null;
  } else {
    if (isObj(result) && result.reason === 'resign' && !natural) {
      if (result.winner !== opposite(you)) return null;
      res = { winner: opposite(you), reason: 'resign' };
    } else if (natural && isObj(result) && result.reason === natural.reason && result.winner === natural.winner) {
      res = natural;
    } else return null;
  }
  return { id, startedAt, variant, startFen, you, level, moves: canon, status, result: res };
}

export function sanitizeAiPrefs(raw: unknown): AiPrefs {
  const d = DEFAULT_AI_PREFS;
  if (!isObj(raw)) return { ...d };
  return {
    variant: isAiVariant(raw.variant) ? raw.variant : d.variant,
    level: validLevel(raw.level) ? raw.level : d.level,
    color: raw.color === 'w' || raw.color === 'b' || raw.color === 'random' ? raw.color : d.color,
  };
}

/** Which sound a move makes, read from its SAN. */
export function moveSoundKind(san: string): 'move' | 'capture' | 'check' | 'castle' | 'promote' {
  if (san.startsWith('O-O')) return 'castle';
  if (san.includes('=')) return 'promote';
  if (san.endsWith('+') || san.endsWith('#')) return 'check';
  if (san.includes('x')) return 'capture';
  return 'move';
}
