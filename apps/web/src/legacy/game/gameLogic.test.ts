import { describe, expect, it } from 'vitest';
import { ENGINES } from '../../shared/engine/engines.ts';
import { parseFen, startPosition, VARIANTS } from '../rules/index.ts';
import type { VariantKey } from '../rules/index.ts';
import {
  AI_LEVELS,
  canonicalUci,
  engineSetup,
  engineStart,
  flagResult,
  gameOutcome,
  legacyPgn,
  levelSettings,
  pgnResult,
  PGN_VARIANT,
  replayGame,
  resultText,
  reviewable,
  startFenFor,
} from './gameLogic.ts';

const STD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const SHUFFLE = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];

describe('replayGame', () => {
  it('replays moves and gives SAN', () => {
    const r = replayGame('standard', STD, ['e2e4', 'e7e5', 'g1f3']);
    expect(r?.sans).toEqual(['e4', 'e5', 'Nf3']);
    expect(r?.positions).toHaveLength(4);
  });
  it('is null for a bad FEN or an illegal move', () => {
    expect(replayGame('standard', 'nonsense', [])).toBeNull();
    expect(replayGame('standard', STD, ['e2e5'])).toBeNull();
  });
});

describe('gameOutcome', () => {
  it('is null while the game goes on', () => {
    expect(gameOutcome(replayGame('standard', STD, ['e2e4'])!.positions)).toBeNull();
  });
  it('detects checkmate', () => {
    const r = replayGame('standard', STD, ['f2f3', 'e7e5', 'g2g4', 'd8h4'])!;
    expect(gameOutcome(r.positions)).toEqual({ winner: 'b', reason: 'checkmate' });
  });
  it('draws on the third occurrence of a position', () => {
    const twice = replayGame('standard', STD, SHUFFLE)!;
    expect(gameOutcome(twice.positions)).toBeNull();
    const thrice = replayGame('standard', STD, [...SHUFFLE, ...SHUFFLE])!;
    expect(gameOutcome(thrice.positions)).toEqual({ winner: null, reason: 'repetition' });
  });
});

describe('flagResult', () => {
  const pos = (v: VariantKey, fen: string) => parseFen(v, fen)!;
  it('gives the other side the win', () => {
    expect(flagResult(pos('standard', STD), 'w')).toEqual({ winner: 'b', reason: 'timeout' });
  });
  it('draws when the other side has only a king', () => {
    const p = pos('standard', '4k3/8/8/8/8/8/PPPP4/4K3 w - - 0 1');
    expect(flagResult(p, 'w')).toEqual({ winner: null, reason: 'timeoutDraw' });
    expect(flagResult(p, 'b')).toEqual({ winner: 'w', reason: 'timeout' });
  });
  it('counts a crazyhouse pocket as material', () => {
    const bare = pos('crazyhouse', '4k3/8/8/8/8/8/PPPP4/4K3[] w - - 0 1');
    expect(flagResult(bare, 'w').reason).toBe('timeoutDraw');
    // a lower-case n in the pocket is Black's: Black can still drop it, so White flagging loses
    const held = pos('crazyhouse', '4k3/8/8/8/8/8/PPPP4/4K3[n] w - - 0 1');
    expect(flagResult(held, 'w')).toEqual({ winner: 'b', reason: 'timeout' });
  });
  it('never draws in antichess', () => {
    const p = pos('antichess', '4k3/8/8/8/8/8/PPPP4/4K3 w - - 0 1');
    expect(flagResult(p, 'w').reason).toBe('timeout');
  });
});

describe('resultText and pgnResult', () => {
  it('words every extra reason', () => {
    expect(resultText({ winner: null, reason: 'repetition' })).toBe('Draw by repetition');
    expect(resultText({ winner: 'w', reason: 'timeout' })).toBe('White won on time');
    expect(resultText({ winner: 'b', reason: 'timeout' })).toBe('Black won on time');
    expect(resultText({ winner: null, reason: 'timeoutDraw' })).toBe('Draw: time ran out, but the other side cannot win');
    expect(resultText({ winner: 'b', reason: 'resign' })).toBe('White resigned. Black won');
    expect(resultText({ winner: 'w', reason: 'resign' })).toBe('Black resigned. White won');
    expect(resultText({ winner: null, reason: 'agreed' })).toBe('Draw by agreement');
  });
  it('reuses the rule texts', () => {
    expect(resultText({ winner: 'w', reason: 'checkmate' }).length).toBeGreaterThan(0);
  });
  it('maps to PGN results', () => {
    expect(pgnResult({ winner: 'w', reason: 'checkmate' })).toBe('1-0');
    expect(pgnResult({ winner: 'b', reason: 'resign' })).toBe('0-1');
    expect(pgnResult({ winner: null, reason: 'agreed' })).toBe('1/2-1/2');
    expect(pgnResult(null)).toBe('*');
  });
});

describe('legacyPgn', () => {
  const date = new Date(Date.UTC(2026, 11, 5));
  it('writes a standard game with clocks', () => {
    const r = replayGame('standard', STD, ['e2e4', 'e7e5'])!;
    const pgn = legacyPgn({
      variant: 'standard', startFen: STD, sans: r.sans, result: null, white: 'A', black: 'B', date,
      timeControl: '300+3', clocks: [299000, undefined],
    });
    expect(pgn).toContain('[Event "Offline game"]');
    expect(pgn).toContain('[Site "Knightfall"]');
    expect(pgn).toContain('[Date "2026.12.05"]');
    expect(pgn).toContain('[Result "*"]');
    expect(pgn).toContain('[TimeControl "300+3"]');
    expect(pgn).not.toContain('[Variant');
    expect(pgn).not.toContain('[FEN');
    expect(pgn).toContain('1. e4 {[%clk 0:04:59]} e5 *');
  });
  it('names a variant but leaves out a normal start', () => {
    const fen = startFenFor('atomic');
    const pgn = legacyPgn({ variant: 'atomic', startFen: fen, sans: ['e4'], result: { winner: 'w', reason: 'resign' }, white: 'A', black: 'B', date });
    expect(pgn).toContain('[Variant "Atomic"]');
    expect(pgn).not.toContain('[SetUp');
    expect(pgn.trim().endsWith('1. e4 1-0')).toBe(true);
  });
  it('records the start of a Chess960 game', () => {
    const fen = toFenOf960();
    const pgn = legacyPgn({ variant: 'chess960', startFen: fen, sans: [], result: null, white: 'A', black: 'B', date });
    expect(pgn).toContain('[Variant "Chess960"]');
    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain(`[FEN "${fen}"]`);
  });
  it('starts a black-to-move custom position with move dots', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 7';
    const pgn = legacyPgn({ variant: 'standard', startFen: fen, sans: ['Kd7', 'e4'], result: null, white: 'A', black: 'B', date });
    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain('7... Kd7 8. e4 *');
  });
});

function toFenOf960(): string {
  return startFenFor('chess960', 518);
}

describe('variants and the engine', () => {
  it('names every variant for PGN', () => {
    for (const v of VARIANTS) expect(PGN_VARIANT[v.key]).toBeTruthy();
  });
  it('only standard can be reviewed', () => {
    expect(reviewable('standard')).toBe(true);
    expect(reviewable('atomic')).toBe(false);
  });
  it('level settings', () => {
    expect(AI_LEVELS).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(levelSettings(1)).toEqual({ skill: 0, moveTimeMs: 625, depth: 5 });
    expect(levelSettings(8)).toEqual({ skill: 20, moveTimeMs: 5000, depth: 22 });
    expect(levelSettings(4).skill).toBe(9);
  });
  it('engine setup for every variant', () => {
    expect(engineSetup('standard')).toEqual({ url: ENGINES.lite.url, options: [] });
    expect(engineSetup('chess960')).toEqual({ url: ENGINES.lite.url, options: [['UCI_Chess960', 'true']] });
    const web: [VariantKey, string][] = [
      ['crazyhouse', 'crazyhouse'], ['kingOfTheHill', 'kingofthehill'], ['threeCheck', '3check'],
      ['atomic', 'atomic'], ['horde', 'horde'], ['racingKings', 'racingkings'],
    ];
    for (const [v, name] of web) {
      expect(engineSetup(v)).toEqual({ url: '/engine/variants/stockfish.wasm.js', options: [['UCI_Variant', name]] });
    }
    expect(engineSetup('antichess')).toBeNull();
  });
  it('engine start', () => {
    for (const v of ['standard', 'crazyhouse', 'kingOfTheHill', 'threeCheck', 'atomic'] as const) {
      expect(engineStart(v, startFenFor(v))).toBe('startpos');
    }
    const fen = startFenFor('chess960', 100);
    expect(engineStart('chess960', fen)).toBe(fen);
    expect(engineStart('horde', startFenFor('horde'))).toBe(startFenFor('horde'));
    expect(engineStart('racingKings', startFenFor('racingKings'))).toBe(startFenFor('racingKings'));
    expect(engineStart('standard', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')).toBe('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
  });
  it('canonical UCI writes Chess960 castling as king takes rook', () => {
    const pos = parseFen('chess960', 'rkr5/8/8/8/8/8/8/RKR5 w KQkq - 0 1')!;
    const castle = { from: 1, to: 0 };
    expect(canonicalUci('chess960', pos, castle)).toBe('b1a1');
    const std = startPosition('standard');
    expect(canonicalUci('standard', std, { from: 12, to: 28 })).toBe('e2e4');
  });
});
