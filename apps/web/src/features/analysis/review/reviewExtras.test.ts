import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { MoveClass, ParsedGame, PositionEval } from '@knightfall/core';
import { scoreTone, lineStepText, lineClamps, LINE_START_TEXT, engineLineRows, exploreWithLine, lineNextAction, lineStartIndex, lineTokens, linesView, nextLineSpeed, parseLineSpeed, parseLinesOn, variationTokens, barLabel, capitalise, keyMomentIndex, keyMomentLabel, keyMomentStep, keyMoments, parseKeyMomentsParam, figurineSan, formatScore, lineRows, lineSteps, reviewLine, moveHasIcon, moveLabel, provisionalMoves, soundKind, squarePos, swingOf, userSide, graphTip, phaseRows, siteAccuracyLine } from './reviewExtras.ts';

describe('formatScore / barLabel', () => {
  it('formats centipawns and mates', () => {
    expect(formatScore({ cp: 40 })).toBe('+0.4');
    expect(formatScore({ cp: -120 })).toBe('-1.2');
    expect(formatScore({ cp: 0 })).toBe('0.0');
    expect(formatScore({ mate: 3 })).toBe('M3');
    expect(formatScore({ mate: -2 })).toBe('-M2');
    expect(formatScore(undefined)).toBe('–');
    expect(barLabel({ mate: -3 })).toBe('M3');
    expect(barLabel({ cp: -250 })).toBe('2.5');
    // A checkmated final position shows '#', not 'M1'.
    expect(formatScore({ mate: 1 }, 'checkmate')).toBe('#');
    expect(formatScore({ mate: -1 }, 'checkmate')).toBe('#');
    expect(barLabel({ mate: -1 }, 'checkmate')).toBe('#');
    expect(formatScore({ cp: 0 }, 'stalemate')).toBe('0.0');
  });
});

describe('userSide', () => {
  const g = { white: { name: 'Alice' }, black: { name: 'Bob' } };
  it('matches the imported username case-insensitively', () => {
    expect(userSide({ ...g, importedFor: 'alice' })).toBe('w');
    expect(userSide({ ...g, importedFor: 'BOB' })).toBe('b');
    expect(userSide({ ...g, importedFor: 'carol' })).toBeNull();
    expect(userSide(g)).toBeNull();
    expect(userSide({ white: { name: 'x' }, black: { name: 'X' }, importedFor: 'x' })).toBeNull();
  });
});

describe('squarePos', () => {
  it('maps squares to screen cells for both orientations', () => {
    expect(squarePos('a8', 'white')).toEqual({ col: 0, row: 0 });
    expect(squarePos('h1', 'white')).toEqual({ col: 7, row: 7 });
    expect(squarePos('a8', 'black')).toEqual({ col: 7, row: 7 });
    expect(squarePos('h1', 'black')).toEqual({ col: 0, row: 0 });
  });
});

describe('provisionalMoves', () => {
  it('builds unclassified moves with colours and numbers', () => {
    const c = new Chess();
    const fens = [c.fen()];
    const sans: string[] = [];
    const ucis: string[] = [];
    for (const s of ['e4', 'e5', 'Nf3']) {
      const m = c.move(s);
      sans.push(m.san);
      ucis.push(m.from + m.to);
      fens.push(c.fen());
    }
    const parsed = { sans, ucis, fens } as unknown as ParsedGame;
    const ms = provisionalMoves(parsed);
    expect(ms.map((m) => [m.color, m.moveNumber, m.san])).toEqual([['w', 1, 'e4'], ['b', 1, 'e5'], ['w', 2, 'Nf3']]);
    expect(ms[2].fenBefore).toBe(fens[2]);
  });
});

describe('soundKind', () => {
  it('picks a sound from the SAN', () => {
    expect(soundKind('e4')).toBe('move');
    expect(soundKind('Nxe5')).toBe('capture');
    expect(soundKind('Qh5+')).toBe('check');
    expect(soundKind('O-O')).toBe('castle');
    expect(soundKind('e8=Q')).toBe('promote');
  });
});

describe('lineSteps', () => {
  it('plays a line and stops at an illegal move', () => {
    const start = new Chess().fen();
    const steps = lineSteps(start, ['e2e4', 'e7e5', 'a1a8', 'g1f3']);
    expect(steps.map((s) => s.san)).toEqual(['e4', 'e5']);
    expect(steps[0]).toMatchObject({ from: 'e2', to: 'e4' });
    expect(lineSteps(start, ['e2e4', 'e7e5', 'g1f3'], 1)).toHaveLength(1);
  });
});

describe('moveLabel / swingOf', () => {
  it('labels moves and rounds swings', () => {
    expect(moveLabel({ moveNumber: 12, color: 'w', san: 'Nf3' })).toBe('12. Nf3');
    expect(moveLabel({ moveNumber: 12, color: 'b', san: 'Nf6' })).toBe('12... Nf6');
    expect(swingOf({ winBefore: 60, winAfter: 41.2 })).toBe(-18.8);
  });
});

describe('figurineSan', () => {
  it('replaces piece letters with figurines for the mover', () => {
    expect(figurineSan('Nf3', 'w')).toBe('\u2658f3');
    expect(figurineSan('Nf6', 'b')).toBe('\u265Ef6');
    expect(figurineSan('Qxd5+', 'b')).toBe('\u265Bxd5+');
    expect(figurineSan('e4', 'w')).toBe('e4');
    expect(figurineSan('O-O', 'w')).toBe('O-O');
    expect(figurineSan('exd8=Q#', 'w')).toBe('exd8=\u2655#');
  });
});

describe('moveHasIcon', () => {
  it('marks only the notable classes', () => {
    for (const c of ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'] as const) expect(moveHasIcon(c)).toBe(true);
    for (const c of ['best', 'excellent', 'good', 'book', 'forced'] as const) expect(moveHasIcon(c)).toBe(false);
  });
});

describe('lineRows', () => {
  it('labels moves with their numbers and adds a note each', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const { steps, rows } = lineRows(fen, ['g1f3', 'b8c6', 'f1b5']);
    expect(steps).toHaveLength(3);
    expect(rows.map((r) => r.label)).toEqual(['2. \u2658f3', '2... \u265Ec6', '3. \u2657b5']);
    expect(rows[0].note).toBe('threatens the pawn on e5');
    expect(rows[1].note).toBe('defends the pawn on e5');
  });
  it('starts a Black line with dots, and stops at an illegal move', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const { rows } = lineRows(fen, ['e7e5', 'e7e5']);
    expect(rows.map((r) => r.label)).toEqual(['1... e5']);
  });
  it('keeps rows and steps the same length and caps the line', () => {
    const { steps, rows } = lineRows('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'], 4);
    expect(steps).toHaveLength(4);
    expect(rows).toHaveLength(4);
  });
});

describe('capitalise', () => {
  it('upper-cases the first letter', () => {
    expect(capitalise('takes the bishop')).toBe('Takes the bishop');
    expect(capitalise('')).toBe('');
  });
});

describe('reviewLine', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const ev = (fen: string, pv: string[]) => ({ fen, depth: 16, source: 'engine', lines: [{ score: { cp: 0 }, pv }], score: { cp: 0 } }) as PositionEval;
  const move = { ply: 0, fenBefore: start, fenAfter: afterE4 };
  const evals = [ev(start, ['d2d4', 'd7d5']), ev(afterE4, ['e7e5', 'g1f3', 'b8c6'])];

  it('Best starts from the position before the move, Explain from the one after it', () => {
    const best = reviewLine('best', move, evals);
    expect(best?.startFen).toBe(start);
    expect(best?.rows.map((r) => r.label)).toEqual(['1. d4', '1... d5']);
    const explain = reviewLine('explain', move, evals);
    expect(explain?.startFen).toBe(afterE4);
    expect(explain?.rows.map((r) => r.label)).toEqual(['1... e5', '2. \u2658f3', '2... \u265Ec6']);
    expect(explain?.steps).toHaveLength(3);
  });
  it('is null without a stored line or a playable first move', () => {
    expect(reviewLine('best', move, [])).toBeNull();
    expect(reviewLine('explain', move, [evals[0]])).toBeNull();
    expect(reviewLine('best', move, [ev(start, ['e7e5'])])).toBeNull();
  });
});

describe('engine lines with the number', () => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

  it('numbers White to move and Black to move', () => {
    const w = lineTokens(START, [{ san: 'e4' }, { san: 'e5' }, { san: 'Nf3' }]);
    expect(w.map((t) => t.prefix)).toEqual(['1.', '', '2.']);
    const b = lineTokens(AFTER_E4, [{ san: 'Nf6' }, { san: 'Nc3' }, { san: 'd5' }]);
    expect(b.map((t) => t.prefix)).toEqual(['1...', '2.', '']);
    expect(b[0].san).toBe('\u265Ef6');
    expect(variationTokens(START, ['d4']).map((t) => t.san)).toEqual(['d4']);
  });

  it('builds rows with the chip from White view and drops lines that cannot be played', () => {
    const rows = engineLineRows(
      START,
      [
        { score: { cp: 30 }, pv: ['e2e4', 'e7e5'] },
        { score: { cp: -120 }, pv: ['d2d4'] },
        { score: { mate: -3 }, pv: ['a1a5'] },
      ],
      3,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].chip).toBe('+0.3');
    expect(rows[0].tone).toBe('white');
    expect(rows[0].steps.map((s) => s.san)).toEqual(['e4', 'e5']);
    expect(rows[1].chip).toBe('-1.2');
    expect(rows[1].tone).toBe('black');
    expect(engineLineRows(START, [{ score: { mate: -3 }, pv: ['e2e4'] }, { score: { cp: 0 }, pv: ['d2d4'] }], 1)[0].tone).toBe('black');
  });

  it('decides what the lines area shows', () => {
    const e: PositionEval = { lines: [{ score: { cp: 10 }, pv: ['e2e4'] }], depth: 12 } as PositionEval;
    expect(linesView({ retry: true, line: false, exploring: false, stored: e, live: null })).toEqual({ kind: 'hidden', reason: 'retry' });
    expect(linesView({ retry: false, line: true, exploring: false, stored: e, live: null })).toEqual({ kind: 'hidden', reason: 'line' });
    expect(linesView({ retry: false, line: false, exploring: false, stored: undefined, live: null })).toEqual({ kind: 'empty' });
    expect(linesView({ retry: false, line: false, exploring: true, stored: e, live: null })).toEqual({ kind: 'thinking' });
    expect(linesView({ retry: false, line: false, exploring: true, stored: undefined, live: e })).toEqual({ kind: 'rows', e });
    expect(linesView({ retry: false, line: false, exploring: false, stored: e, live: null })).toEqual({ kind: 'rows', e });
    expect(linesView({ retry: false, line: false, exploring: false, stored: { ...e, lines: [] }, live: null })).toEqual({ kind: 'empty' });
  });

  it('turns a tapped line move into a variation', () => {
    const steps = ['a', 'b', 'c'];
    expect(exploreWithLine(null, { fen: 'F', ply: 7 }, steps, 1)).toEqual({ startFen: 'F', basePly: 7, moves: steps, cursor: 2 });
    const ex = { startFen: 'S', basePly: 4, moves: ['x', 'y', 'z'], cursor: 2 };
    expect(exploreWithLine(ex, { fen: 'F', ply: 4 }, steps, 0)).toEqual({ startFen: 'S', basePly: 4, moves: ['x', 'y', 'a', 'b', 'c'], cursor: 3 });
  });
});

describe('line pace', () => {
  it('cycles and parses the speed and the toggle', () => {
    expect(nextLineSpeed('slow')).toBe('normal');
    expect(nextLineSpeed('normal')).toBe('fast');
    expect(nextLineSpeed('fast')).toBe('slow');
    expect(parseLineSpeed('fast')).toBe('fast');
    expect(parseLineSpeed('x')).toBe('normal');
    expect(parseLineSpeed(null)).toBe('normal');
    expect(parseLinesOn(null)).toBe(true);
    expect(parseLinesOn('off')).toBe(false);
  });

  it('Next steps through the line and closes it on the last step', () => {
    expect(lineNextAction(-1, 3)).toBe('step');
    expect(lineNextAction(1, 3)).toBe('step');
    expect(lineNextAction(2, 3)).toBe('close');
    expect(lineStartIndex('explain')).toBe(-1);
    expect(lineStartIndex('best')).toBe(0);
  });
});

describe('phone bubble text for an open line', () => {
  it('scoreTone follows who is ahead', () => {
    expect(scoreTone({ cp: 30 })).toBe('white');
    expect(scoreTone({ cp: 0 })).toBe('white');
    expect(scoreTone({ cp: -30 })).toBe('black');
    expect(scoreTone({ mate: 2 })).toBe('white');
    expect(scoreTone({ mate: -2 })).toBe('black');
    expect(scoreTone(undefined)).toBe('white');
  });

  it('adds the Next hint on the first step only, and only when it fits', () => {
    expect(lineStepText(0, 8, '14. Qxg2', 'takes the bishop')).toBe('1 of 8: 14. Qxg2 takes the bishop. Tap Next to step through.');
    expect(lineStepText(1, 8, '14... Rd8', null)).toBe('2 of 8: 14... Rd8.');
    expect(lineStepText(0, 8, '14. Qxg2', 'takes the bishop on g2 and threatens mate')).not.toContain('Tap Next');
    expect(lineStepText(0, 1, '14. Qxg2', null)).toBe('1 of 1: 14. Qxg2.');
    expect(LINE_START_TEXT.length).toBeLessThan(41);
  });

  it('gives the explanation two lines when the step note is short', () => {
    expect(lineClamps('2 of 8: 14... Rd8.')).toEqual({ tip: 2, step: 1 });
    expect(lineClamps('1 of 8: 14. Qxg2 takes the bishop.')).toEqual({ tip: 2, step: 1 });
    expect(lineClamps('1 of 8: 14. Qxg2 takes the bishop. Tap Next to step through.')).toEqual({ tip: 1, step: 2 });
  });
});

describe('key moments', () => {
  const mv = (ply: number, cls: MoveClass) => ({ ply, color: (ply % 2 === 0 ? 'w' : 'b') as 'w' | 'b', class: cls });
  const moves = [mv(0, 'book'), mv(1, 'blunder'), mv(2, 'brilliant'), mv(3, 'good'), mv(4, 'miss'), mv(5, 'inaccuracy'), mv(6, 'mistake'), mv(7, 'great'), mv(8, 'best')];

  it('lists the moments of both sides when the side is unknown', () => {
    expect(keyMoments(moves, null)).toEqual([1, 2, 4, 6, 7]);
  });

  it('keeps only the moves of the player\'s side', () => {
    expect(keyMoments(moves, 'w')).toEqual([2, 4, 6]);
    expect(keyMoments(moves, 'b')).toEqual([1, 7]);
  });

  it('is empty for a quiet game', () => {
    expect(keyMoments([mv(0, 'best'), mv(1, 'good'), mv(2, 'inaccuracy')], null)).toEqual([]);
  });

  it('steps forward to the next moment and says done after the last one', () => {
    const list = [2, 4, 6];
    expect(keyMomentStep(list, -1, 1)).toBe(2);
    expect(keyMomentStep(list, 2, 1)).toBe(4);
    expect(keyMomentStep(list, 3, 1)).toBe(4);
    expect(keyMomentStep(list, 6, 1)).toBe('done');
    expect(keyMomentStep(list, 8, 1)).toBe('done');
  });

  it('steps back to the previous moment and stays when there is none', () => {
    const list = [2, 4, 6];
    expect(keyMomentStep(list, 6, -1)).toBe(4);
    expect(keyMomentStep(list, 5, -1)).toBe(4);
    expect(keyMomentStep(list, 2, -1)).toBeNull();
    expect(keyMomentStep(list, -1, -1)).toBeNull();
    expect(keyMomentStep([], 3, 1)).toBe('done');
  });

  it('numbers the shown moment and labels it', () => {
    expect(keyMomentIndex([2, 4, 6], 4)).toBe(2);
    expect(keyMomentIndex([2, 4, 6], 5)).toBe(0);
    expect(keyMomentLabel(2, 5)).toBe('Key moment 2 of 5');
    expect(keyMomentLabel(0, 5)).toBe('5 key moments');
    expect(keyMomentLabel(0, 1)).toBe('1 key moment');
  });

  it('reads the URL flag', () => {
    expect(parseKeyMomentsParam('1')).toBe(true);
    expect(parseKeyMomentsParam(null)).toBe(false);
    expect(parseKeyMomentsParam('0')).toBe(false);
  });
});

describe('graphTip', () => {
  const moves = [{ moveNumber: 12, color: 'w' as const, san: 'Nf3', class: 'blunder' as const }];
  const evals = [undefined, { fen: '', depth: 1, source: 'engine' as const, lines: [], score: { cp: -150 } }];

  it('names the move, its evaluation and its class', () => {
    expect(graphTip(1, moves, evals, true)).toEqual({ move: '12. Nf3', score: '-1.5', cls: 'blunder' });
  });
  it('has no class before the game is analysed, and no move at the start', () => {
    expect(graphTip(1, moves, evals, false)).toEqual({ move: '12. Nf3', score: '-1.5', cls: null });
    expect(graphTip(0, moves, evals, true)).toEqual({ move: 'Start', score: '–', cls: null });
  });
});

describe('phaseRows', () => {
  const n = (white: number | null, black: number | null) => ({ white, black });
  it('lists phases, tactics and strategy, without rows neither side has', () => {
    const rows = phaseRows({
      phases: { opening: n(90, 80), middlegame: n(70, null), endgame: n(null, null) },
      advanced: { opening: n(1, 1), tactics: n(null, null), strategy: n(60, 65), endgame: n(1, 1) },
    });
    expect(rows).toEqual([{ label: 'Opening', white: 90, black: 80 }, { label: 'Middlegame', white: 70, black: null }, { label: 'Strategy', white: 60, black: 65 }]);
  });
});

describe('siteAccuracyLine', () => {
  const siteAccuracy = { white: 66.4, black: 58.2 };
  it('names the site the game came from', () => {
    expect(siteAccuracyLine({ source: 'chesscom', siteAccuracy })).toBe('chess.com: 66.4 / 58.2');
    expect(siteAccuracyLine({ source: 'lichess', siteAccuracy: { white: 84, black: 79 } })).toBe('Lichess: 84.0 / 79.0');
  });
  it('is null without numbers, for other sources or out of range', () => {
    expect(siteAccuracyLine({ source: 'lichess' })).toBeNull();
    expect(siteAccuracyLine({ source: 'pgn', siteAccuracy })).toBeNull();
    expect(siteAccuracyLine({ source: 'chesscom', siteAccuracy: { white: 101, black: 50 } })).toBeNull();
    expect(siteAccuracyLine({ source: 'chesscom', siteAccuracy: { white: 50, black: -1 } })).toBeNull();
  });
});
