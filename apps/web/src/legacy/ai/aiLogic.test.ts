import { describe, expect, it } from 'vitest';
import { parseFen, VARIANTS } from '../rules/index.ts';
import type { VariantKey } from '../rules/index.ts';
import {
  AI_VARIANTS,
  aiPgn,
  aiPosition,
  applyAiMove,
  DEFAULT_AI_PREFS,
  engineName,
  isEngineTurn,
  levelHint,
  moveSoundKind,
  resignAi,
  sanitizeAiGame,
  sanitizeAiPrefs,
  startAi,
  takeBackAi,
  type AiGame,
} from './aiLogic.ts';

const mk = (variant: VariantKey = 'standard', color: 'w' | 'b' | 'random' = 'w', extra: { chess960Index?: number; random?: () => number } = {}) =>
  startAi({ id: 'g1', now: 1_700_000_000_000, variant, level: 3, color, random: extra.random ?? (() => 0.25), chess960Index: extra.chess960Index });

function playAll(g: AiGame, ucis: string[]): AiGame {
  let cur = g;
  for (const u of ucis) {
    const n = applyAiMove(cur, u);
    if (!n) throw new Error(`illegal ${u}`);
    cur = n;
  }
  return cur;
}

describe('startAi', () => {
  it('starts a standard game as white', () => {
    const g = mk();
    expect(g).toMatchObject({ id: 'g1', variant: 'standard', you: 'w', level: 3, moves: [], status: 'playing', result: null });
    expect(parseFen('standard', g.startFen)).not.toBeNull();
  });
  it('picks the colour with random()', () => {
    expect(mk('standard', 'random', { random: () => 0.1 }).you).toBe('w');
    expect(mk('standard', 'random', { random: () => 0.9 }).you).toBe('b');
    expect(mk('standard', 'b').you).toBe('b');
  });
  it('picks a Chess960 position from random() unless one is given', () => {
    const a = mk('chess960', 'w', { random: () => 0 });
    const b = mk('chess960', 'w', { random: () => 0.999999 });
    expect(a.startFen).not.toBe(b.startFen);
    expect(parseFen('chess960', a.startFen)).not.toBeNull();
    expect(parseFen('chess960', b.startFen)).not.toBeNull();
    expect(mk('chess960', 'w', { chess960Index: 518 }).startFen.startsWith('rnbqkbnr/pppppppp')).toBe(true);
  });
  it('has the engine move first when you are Black', () => {
    expect(isEngineTurn(mk('standard', 'b'))).toBe(true);
    expect(isEngineTurn(mk('standard', 'w'))).toBe(false);
  });
});

describe('AI_VARIANTS', () => {
  it('is every variant but antichess', () => {
    expect(AI_VARIANTS).toHaveLength(VARIANTS.length - 1);
    expect(AI_VARIANTS).not.toContain('antichess');
  });
});

describe('applyAiMove', () => {
  it('stores the move and its SAN', () => {
    const g = playAll(mk(), ['e2e4', 'e7e5']);
    expect(g.moves).toEqual([
      { uci: 'e2e4', san: 'e4' },
      { uci: 'e7e5', san: 'e5' },
    ]);
  });
  it('rejects an illegal move and a move after the end', () => {
    expect(applyAiMove(mk(), 'e2e5')).toBeNull();
    expect(applyAiMove(mk(), 'zz')).toBeNull();
    expect(applyAiMove(resignAi(mk()), 'e2e4')).toBeNull();
  });
  it('does not change the game it was given', () => {
    const g = mk();
    applyAiMove(g, 'e2e4');
    expect(g.moves).toHaveLength(0);
  });
  it('stores castling in its canonical form', () => {
    const g = playAll(mk(), ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1e2', 'g8f6', 'e1h1']);
    expect(g.moves[6]).toEqual({ uci: 'e1g1', san: 'O-O' });
  });
  it('accepts the engine castling in Chess960 (king onto rook)', () => {
    const g = playAll(mk('chess960', 'w', { chess960Index: 518 }), ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1e2', 'g8f6', 'e1h1']);
    expect(g.moves[6]).toEqual({ uci: 'e1h1', san: 'O-O' });
    // and the same move survives a save and a load
    expect(sanitizeAiGame(JSON.parse(JSON.stringify(g)))?.moves[6].uci).toBe('e1h1');
  });
  it('accepts a drop in crazyhouse', () => {
    const g = playAll(mk('crazyhouse'), ['e2e4', 'd7d5', 'e4d5', 'g8f6', 'P@e5']);
    expect(g.moves[4]).toEqual({ uci: 'P@e5', san: 'P@e5' });
    expect(applyAiMove(g, 'P@e6')).toBeNull();
  });
});

describe('game endings', () => {
  it('ends on checkmate', () => {
    const g = playAll(mk(), ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(g.status).toBe('over');
    expect(g.result).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(g.moves[3].san).toBe('Qh4#');
    expect(applyAiMove(g, 'a2a3')).toBeNull();
  });
  it('ends on an atomic explosion', () => {
    const g = playAll(mk('atomic'), ['g1f3', 'b8c6', 'f3e5', 'a7a6', 'e5f7']);
    expect(g.status).toBe('over');
    expect(g.result).toEqual({ winner: 'w', reason: 'explosion' });
  });
  it('ends when a king reaches the centre in King of the Hill', () => {
    const g = playAll(mk('kingOfTheHill'), ['e2e4', 'a7a6', 'e1e2', 'a6a5', 'e2e3', 'a5a4', 'e3d4']);
    expect(g.result).toEqual({ winner: 'w', reason: 'kingInCenter' });
    expect(g.status).toBe('over');
  });
  it('ends on the third check in Three-check', () => {
    const g = playAll(mk('threeCheck'), ['e2e4', 'd7d6', 'f1b5', 'c7c6', 'b5c6', 'b8d7', 'c6d7']);
    expect(g.result).toEqual({ winner: 'w', reason: 'threeChecks' });
    expect(g.status).toBe('over');
  });
  it('ends on resignation, the engine winning', () => {
    const g = resignAi(playAll(mk('standard', 'b'), ['e2e4']));
    expect(g.status).toBe('over');
    expect(g.result).toEqual({ winner: 'w', reason: 'resign' });
    const w = resignAi(mk());
    expect(w.result).toEqual({ winner: 'b', reason: 'resign' });
  });
  it('draws on threefold repetition', () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const g = playAll(mk(), [...shuffle, ...shuffle]);
    expect(g.result).toEqual({ winner: null, reason: 'repetition' });
  });
});

describe('takeBackAi', () => {
  it('as White, on your turn: drops the reply and your move', () => {
    const g = playAll(mk(), ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    const b = takeBackAi(g)!;
    expect(b.moves.map((m) => m.uci)).toEqual(['e2e4', 'e7e5']);
    expect(aiPosition(b)?.turn).toBe('w');
  });
  it('as White, while the engine thinks: drops your move', () => {
    const g = playAll(mk(), ['e2e4']);
    expect(takeBackAi(g)!.moves).toHaveLength(0);
  });
  it('as White with nothing played: null', () => {
    expect(takeBackAi(mk())).toBeNull();
  });
  it('as Black: null while you have not moved', () => {
    expect(takeBackAi(mk('standard', 'b'))).toBeNull();
    expect(takeBackAi(playAll(mk('standard', 'b'), ['e2e4']))).toBeNull();
  });
  it('as Black, on your turn', () => {
    const g = playAll(mk('standard', 'b'), ['e2e4', 'e7e5', 'd2d4', 'd7d5', 'c2c4']);
    const b = takeBackAi(g)!;
    expect(b.moves.map((m) => m.uci)).toEqual(['e2e4', 'e7e5', 'd2d4']);
    expect(aiPosition(b)?.turn).toBe('b');
    expect(isEngineTurn(b)).toBe(false);
  });
  it('as Black, while the engine thinks: back to your previous turn', () => {
    const g = playAll(mk('standard', 'b'), ['e2e4', 'e7e5', 'd2d4', 'd7d5']);
    expect(takeBackAi(g)!.moves.map((m) => m.uci)).toEqual(['e2e4', 'e7e5', 'd2d4']);
  });
  it('is null once the game is over', () => {
    expect(takeBackAi(resignAi(playAll(mk(), ['e2e4', 'e7e5'])))).toBeNull();
  });
});

describe('aiPgn', () => {
  it('names the engine and the player and carries the result', () => {
    const g = playAll(mk('standard', 'b'), ['e2e4', 'e7e5']);
    const pgn = aiPgn(resignAi(g), 'Sam');
    expect(pgn).toContain('[White "Stockfish level 3"]');
    expect(pgn).toContain('[Black "Sam"]');
    expect(pgn).toContain('[Result "1-0"]');
    expect(pgn).toContain('1. e4 e5 1-0');
  });
  it('names a variant', () => {
    expect(aiPgn(mk('atomic'), '')).toContain('[Variant "Atomic"]');
    expect(aiPgn(mk('standard'), '  ')).toContain('[Black "Stockfish level 3"]');
    expect(aiPgn(mk('standard'), '  ')).toContain('[White "You"]');
  });
  it('is named for its level', () => {
    expect(engineName(7)).toBe('Stockfish level 7');
    expect(levelHint(1)).toBe('Beginner');
    expect(levelHint(4)).toBe('Casual');
    expect(levelHint(6)).toBe('Club');
    expect(levelHint(8)).toBe('Strong');
  });
});

describe('sanitizeAiGame', () => {
  const roundTrip = (g: AiGame) => sanitizeAiGame(JSON.parse(JSON.stringify(g)));
  it('keeps a good game', () => {
    const g = playAll(mk('standard', 'b'), ['e2e4', 'e7e5', 'g1f3']);
    expect(roundTrip(g)).toEqual(g);
  });
  it('keeps finished games that fit', () => {
    const mate = playAll(mk(), ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(roundTrip(mate)).toEqual(mate);
    const resigned = resignAi(playAll(mk(), ['e2e4']));
    expect(roundTrip(resigned)).toEqual(resigned);
  });
  it('rebuilds the SAN from the moves', () => {
    const g = playAll(mk(), ['e2e4']);
    const bad = JSON.parse(JSON.stringify(g));
    bad.moves[0].san = 'Zz9';
    expect(sanitizeAiGame(bad)?.moves[0].san).toBe('e4');
  });
  it('rejects junk', () => {
    expect(sanitizeAiGame(null)).toBeNull();
    expect(sanitizeAiGame('x')).toBeNull();
    expect(sanitizeAiGame([])).toBeNull();
    expect(sanitizeAiGame({})).toBeNull();
  });
  it('rejects anything inconsistent', () => {
    const g = playAll(mk(), ['e2e4', 'e7e5']);
    const clone = () => JSON.parse(JSON.stringify(g));
    const cases: Record<string, (o: any) => void> = {
      antichess: (o) => (o.variant = 'antichess'),
      unknownVariant: (o) => (o.variant = 'bughouse'),
      badFen: (o) => (o.startFen = 'nonsense'),
      badSide: (o) => (o.you = 'x'),
      level0: (o) => (o.level = 0),
      level9: (o) => (o.level = 9),
      levelFraction: (o) => (o.level = 2.5),
      illegalMove: (o) => (o.moves[1].uci = 'e2e4'),
      movesNotArray: (o) => (o.moves = 'e2e4'),
      moveNotObject: (o) => (o.moves = ['e2e4']),
      noId: (o) => (o.id = ''),
      badTime: (o) => (o.startedAt = 'now'),
      badStatus: (o) => (o.status = 'paused'),
      overWithoutResult: (o) => (o.status = 'over'),
      playingWithResult: (o) => (o.result = { winner: 'w', reason: 'resign' }),
      wrongResignWinner: (o) => {
        o.status = 'over';
        o.result = { winner: 'w', reason: 'resign' };
      },
      resultMismatch: (o) => {
        o.status = 'over';
        o.result = { winner: 'w', reason: 'checkmate' };
      },
    };
    for (const [name, mutate] of Object.entries(cases)) {
      const o = clone();
      mutate(o);
      expect(sanitizeAiGame(o), name).toBeNull();
    }
  });
  it('rejects a game that is playing but already ended on the board', () => {
    const mate = playAll(mk(), ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    const o = JSON.parse(JSON.stringify(mate));
    o.status = 'playing';
    o.result = null;
    expect(sanitizeAiGame(o)).toBeNull();
  });
});

describe('sanitizeAiPrefs', () => {
  it('gives the defaults for nothing', () => {
    expect(sanitizeAiPrefs(null)).toEqual({ variant: 'standard', level: 3, color: 'w' });
    expect(sanitizeAiPrefs(undefined)).toEqual(DEFAULT_AI_PREFS);
    expect(sanitizeAiPrefs({})).toEqual(DEFAULT_AI_PREFS);
  });
  it('keeps good values', () => {
    expect(sanitizeAiPrefs({ variant: 'atomic', level: 8, color: 'random' })).toEqual({ variant: 'atomic', level: 8, color: 'random' });
    expect(sanitizeAiPrefs({ variant: 'horde', level: 1, color: 'b' })).toEqual({ variant: 'horde', level: 1, color: 'b' });
  });
  it('replaces bad values one by one', () => {
    expect(sanitizeAiPrefs({ variant: 'antichess', level: 99, color: 'green' })).toEqual(DEFAULT_AI_PREFS);
    expect(sanitizeAiPrefs({ variant: 'atomic', level: 'x', color: 'b' })).toEqual({ variant: 'atomic', level: 3, color: 'b' });
  });
  it('returns a fresh object', () => {
    expect(sanitizeAiPrefs(null)).not.toBe(DEFAULT_AI_PREFS);
  });
});

describe('moveSoundKind', () => {
  it('reads the sound from the SAN', () => {
    expect(moveSoundKind('e4')).toBe('move');
    expect(moveSoundKind('Nxf7')).toBe('capture');
    expect(moveSoundKind('Qh4#')).toBe('check');
    expect(moveSoundKind('Bb5+')).toBe('check');
    expect(moveSoundKind('O-O-O')).toBe('castle');
    expect(moveSoundKind('e8=Q')).toBe('promote');
    expect(moveSoundKind('P@e5')).toBe('move');
  });
});
