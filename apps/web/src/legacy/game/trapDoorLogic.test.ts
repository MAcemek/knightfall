import { describe, expect, it } from 'vitest';
import { applyAiMove, engineName, ownEngineTurn, sanitizeAiGame, startAi, takeBackAi, type AiGame } from '../ai/aiLogic.ts';
import { applyOtbMove, otbPgn, otbPosition, sanitizeOtbGame, startOtb, takeBackOtb, type OtbGame } from '../otb/otbLogic.ts';
import { startPosition } from '../rules/index.ts';
import { engineSetup, engineStart, reviewable, startFenFor } from './gameLogic.ts';
import { countdownText, fallenPieces, trapDoorState, variantParam, voidSquares, warnTints } from './trapDoorLogic.ts';

/** Eleven full moves and White's twelfth: both kings step off the edge, Black's still to do so. */
const NEAR_DROP = (
  'a2a3 a7a6 b2b3 b7b6 c2c3 c7c6 d2d3 d7d6 e2e3 e7e6 f2f3 f7f6 g2g3 g7g6 h2h3 h7h6 ' +
  'b1d2 b8d7 c1b2 c8b7 d1c2 d8c7 e1f2'
).split(' ');

function otb(ucis: readonly string[]): OtbGame {
  let g = startOtb({ id: 'x', now: 0, variant: 'trapDoor', clock: null, flip: true });
  for (const u of ucis) {
    const r = applyOtbMove(g, u, 0);
    if (r.kind !== 'moved') throw new Error(`illegal ${u}`);
    g = r.state;
  }
  return g;
}

describe('trap door games', () => {
  it('counts down, warns, and reports what fell', () => {
    expect(countdownText(trapDoorState(startPosition('trapDoor'))!)).toBe('Trap doors open in 12 moves');
    expect(trapDoorState(startPosition('standard'))).toBeNull();
    const g = otb(NEAR_DROP);
    const before = otbPosition(g);
    const state = trapDoorState(before)!;
    expect(countdownText(state)).toBe('Trap doors open in 1 move');
    expect(state.soon).toBe(true);
    expect(Object.keys(warnTints(state)!)).toHaveLength(28);
    expect(voidSquares(state)).toBeUndefined();
    expect(fallenPieces(before, 'e8f7')!.map((f) => f.square).sort()).toEqual(['a1', 'a3', 'a6', 'a8', 'f1', 'f8', 'g1', 'g8', 'h1', 'h3', 'h6', 'h8']);
    const after = otb([...NEAR_DROP, 'e8f7']);
    const gone = trapDoorState(otbPosition(after))!;
    expect(countdownText(gone)).toBe('Trap doors are open');
    expect(voidSquares(gone)!.size).toBe(28);
  });

  it('takes back over the drop, and reloads a saved game on either side of it', () => {
    const dropped = otb([...NEAR_DROP, 'e8f7']);
    const back = takeBackOtb(dropped, 0);
    expect(otbPosition(back)).toEqual(otbPosition(otb(NEAR_DROP)));
    for (const g of [back, dropped, otb([...NEAR_DROP, 'e8f7', 'd2c4'])]) {
      const loaded = sanitizeOtbGame(JSON.parse(JSON.stringify(g)));
      expect(loaded?.moves.map((m) => m.san)).toEqual(g.moves.map((m) => m.san));
      expect(otbPosition(loaded!)).toEqual(otbPosition(g));
    }
    const pgn = otbPgn(dropped, new Date(0));
    expect(pgn).toContain('[Variant "Trap Door"]');
    expect(pgn).not.toContain('[FEN');
    expect(pgn).toContain('12. Kf2 Kf7');
    expect(reviewable('trapDoor')).toBe(false);
  });

  it('plays the computer with Stockfish up to move 6 and its own engine after', () => {
    let g: AiGame = startAi({ id: 'x', now: 0, variant: 'trapDoor', level: 3, color: 'w', random: () => 0 });
    const turns: boolean[] = [];
    for (const u of NEAR_DROP) {
      g = applyAiMove(g, u)!;
      if (g.moves.length % 2 === 1) turns.push(ownEngineTurn(g));
    }
    expect(turns).toEqual([false, false, false, false, false, false, true, true, true, true, true, true]);
    g = applyAiMove(g, 'e8f7')!;
    expect(sanitizeAiGame(JSON.parse(JSON.stringify(g)))).toEqual(g);
    const back = takeBackAi(g)!;
    expect(back.moves).toHaveLength(22);
    expect(engineName(3, 'trapDoor')).toBe('Computer level 3');
    expect(engineSetup('trapDoor')).toEqual(engineSetup('standard'));
    expect(engineStart('trapDoor', startFenFor('trapDoor'))).toBe('startpos');
  });

  it('validates the variant in the address', () => {
    expect(variantParam('trapDoor')).toBe('trapDoor');
    expect(variantParam('nope')).toBeNull();
    expect(variantParam(null)).toBeNull();
  });
});
