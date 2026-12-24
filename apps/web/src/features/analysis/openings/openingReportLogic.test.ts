import { describe, expect, it } from 'vitest';
import { REPORT_VERSION, type AnalysedMove, type GameReport, type MoveClass } from '@knightfall/core';
import type { InsightGameInfo, InsightInput, KnownUsers } from '../insights/insightsLogic.ts';
import type { OpeningData } from '../../openings/openingLogic.ts';
import {
  buildOpeningReport, costText, headline, leaveText, openingFamily, points, practiceFor, shownSide, spotText, standingText, topSpots,
  MAX_SPOTS, type OpeningSpot, type OpeningSummaryRow,
} from './openingReportLogic.ts';

const NO_USERS: KnownUsers = { lichessUser: '', chesscomUser: '' };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FEN_A = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
/** The same position as FEN_A with other move counters. */
const FEN_A2 = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 6 5';

interface MoveOpts {
  san?: string;
  uci?: string;
  fen?: string;
  cls?: MoveClass;
  loss?: number;
  best?: string | null;
  winAfter?: number;
}

function mv(ply: number, o: MoveOpts = {}): AnalysedMove {
  const best = o.best === undefined ? 'Nf6' : o.best;
  return {
    ply, color: ply % 2 === 0 ? 'w' : 'b', moveNumber: Math.floor(ply / 2) + 1, san: o.san ?? `m${ply}`, uci: o.uci ?? 'a1a2',
    fenBefore: o.fen ?? `pos${ply} ${ply % 2 === 0 ? 'w' : 'b'} - - 0 1`, fenAfter: '', class: o.cls ?? 'good', phase: 'opening',
    winBefore: 50, winAfter: o.winAfter ?? 50, epLoss: o.loss ?? 0, accuracy: 50, cpLoss: 0,
    ...(best === null ? {} : { best: { uci: `u-${best}`, san: best } }),
  };
}

interface GameOpts {
  moves?: AnalysedMove[];
  opening?: { eco: string; name: string; ply: number } | null;
  version?: number;
  startFen?: string;
}

function input(key: string, o: GameOpts = {}, g: Partial<InsightGameInfo> = {}): InsightInput {
  const none = { white: null, black: null };
  const report = {
    version: o.version ?? REPORT_VERSION,
    startFen: o.startFen ?? START,
    moves: o.moves ?? [mv(0), mv(1)],
    evals: [],
    accuracy: none,
    opening: o.opening === undefined ? { eco: 'C50', name: 'Italian Game', ply: 2 } : o.opening,
  } as unknown as GameReport;
  const game: InsightGameInfo = { key, source: 'lichess', white: { name: 'Me' }, black: { name: 'Them' }, result: '1-0', playedAt: 1000, importedFor: 'me', ...g };
  return { game, report };
}

const asBlack: Partial<InsightGameInfo> = { white: { name: 'Them' }, black: { name: 'Me' } };
const build = (inputs: InsightInput[]) => buildOpeningReport(inputs, NO_USERS, REPORT_VERSION);

describe('openingFamily', () => {
  it('cuts at the colon, else at a comma', () => {
    expect(openingFamily('Sicilian Defense: Najdorf, English Attack')).toBe('Sicilian Defense');
    expect(openingFamily('Italian Game, Rousseau Gambit')).toBe('Italian Game');
    expect(openingFamily('London System')).toBe('London System');
  });
});

describe('buildOpeningReport: rows', () => {
  it('groups by family and side', () => {
    const r = build([
      input('a', { opening: { eco: 'C50', name: 'Italian Game: Giuoco Piano', ply: 2 } }),
      input('b', { opening: { eco: 'C54', name: 'Italian Game', ply: 2 } }, { playedAt: 2000, result: '1/2-1/2' }),
      input('c', {}, { ...asBlack, result: '1-0' }),
      input('d', { opening: null }, { opening: { eco: 'B01', name: 'Scandinavian Defense: Main' } }),
      input('e', { opening: null }, { result: '*' }),
    ]);
    expect(r.games).toBe(5);
    const row = (family: string, side: 'w' | 'b') => r.rows.find((x) => x.family === family && x.side === side)!;
    expect(row('Italian Game', 'w')).toMatchObject({ games: 2, wins: 1, draws: 1, losses: 0, score: 0.75, eco: 'C50' });
    expect(row('Italian Game', 'b')).toMatchObject({ games: 1, losses: 1, score: 0 });
    expect(row('Scandinavian Defense', 'w')).toMatchObject({ games: 1, eco: 'B01' });
    expect(row('Other openings', 'w')).toMatchObject({ games: 1, score: null, eco: null });
  });

  it('skips unknown sides, old versions, custom starts and empty games', () => {
    const r = build([
      input('ok'),
      input('unknown', {}, { importedFor: undefined }),
      input('old', { version: 2 }),
      input('custom', { startFen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1' }),
      input('empty', { moves: [] }),
    ]);
    expect([r.games, r.unknownSide, r.outdated, r.custom]).toEqual([1, 1, 1, 1]);
  });

  it('sums the user loss before ply 24 and averages the standing', () => {
    const r = build([
      input('a', { moves: [mv(0, { loss: 0.1 }), mv(1, { loss: 0.5 }), mv(22, { loss: 0.2 }), mv(23, { winAfter: 30 }), mv(24, { loss: 0.9, winAfter: 1 })] }),
      input('b', { moves: [mv(0, { loss: 0.3, cls: 'book', winAfter: 40 })] }),
    ]);
    const [row] = r.rows;
    expect(row!.totalLoss).toBeCloseTo(0.6);
    expect(row!.lossPerGame).toBeCloseTo(0.3);
    // Game a ends the window on Black's move (100 - 30), game b on the user's (40).
    expect(row!.standing).toBeCloseTo(55);
  });

  it('knows who left the known moves first, for both colours', () => {
    const moves = [0, 1, 2, 3, 4].map((p) => mv(p));
    const op = (ply: number) => ({ eco: 'C50', name: 'Italian Game', ply });
    const white = build([
      input('you', { moves, opening: op(2) }), // ply 2: White, move 2
      input('them', { moves, opening: op(3) }), // ply 3: Black, move 2
      input('you2', { moves, opening: op(4) }), // ply 4: White, move 3
      input('end', { moves, opening: op(5) }), // no unknown move
      input('none', { moves, opening: null }, { opening: { eco: 'C50', name: 'Italian Game' } }),
    ]);
    expect(white.rows[0]!.leave).toEqual({ you: 2, them: 1, avgMove: 2.3 });
    const black = build([input('a', { moves, opening: op(3) }, asBlack), input('b', { moves, opening: op(2) }, asBlack)]);
    expect(black.rows[0]!.leave).toEqual({ you: 1, them: 1, avgMove: 2 });
    expect(build([input('n', { moves, opening: null })]).rows[0]!.leave).toEqual({ you: 0, them: 0, avgMove: null });
  });

  it('sorts by total loss, then games, then name', () => {
    const g = (key: string, name: string, loss: number) => input(key, { opening: { eco: 'A00', name, ply: 1 }, moves: [mv(0, { loss })] });
    const r = build([g('a', 'Zeta', 0.1), g('b', 'Beta', 0.1), g('c', 'Alpha', 0.1), g('d', 'Alpha', 0), g('e', 'Worst', 0.5)]);
    expect(r.rows.map((x) => x.family)).toEqual(['Worst', 'Alpha', 'Beta', 'Zeta']);
  });
});

describe('buildOpeningReport: spots', () => {
  const miss = (o: MoveOpts = {}) => mv(4, { fen: FEN_A, loss: 0.06, san: 'h3', uci: 'h2h3', ...o });

  it('merges transpositions and keeps the most recent best move and link', () => {
    const r = build([
      input('new', { moves: [miss({ fen: FEN_A2, san: 'a3', best: 'Bb5', loss: 0.08 })] }, { playedAt: 3000 }),
      input('old', { moves: [miss()] }, { playedAt: 1000 }),
      input('mid', { moves: [miss()] }, { playedAt: 2000 }),
      input('fine', { moves: [miss({ cls: 'best', loss: 0 })] }, { playedAt: 4000 }),
    ]);
    expect(r.spots).toHaveLength(1);
    const s = r.spots[0]!;
    expect(s).toMatchObject({ side: 'w', family: 'Italian Game', fen: FEN_A2, moveNumber: 3, visits: 4, misses: 3, best: 'Bb5', href: '/analysis/new?ply=5' });
    expect(s.played).toEqual([{ san: 'h3', count: 2 }, { san: 'a3', count: 1 }]);
    expect(s.totalLoss).toBeCloseTo(0.2);
    expect(s.avgLoss).toBeCloseTo(0.2 / 3);
  });

  it('needs two misses, or one of at least 0.1', () => {
    expect(build([input('a', { moves: [miss({ loss: 0.09 })] })]).spots).toHaveLength(0);
    expect(build([input('a', { moves: [miss({ loss: 0.1 })] })]).spots).toHaveLength(1);
    expect(build([input('a', { moves: [miss({ loss: 0.05 })] }), input('b', { moves: [miss({ loss: 0.05 })] })]).spots).toHaveLength(1);
    expect(build([input('a', { moves: [miss({ loss: 0.04 })] }), input('b', { moves: [miss({ loss: 0.04 })] })]).spots).toHaveLength(0);
  });

  it('ignores book moves, the best move, moves with no best, late moves and the opponent', () => {
    const big = { loss: 0.3 };
    const r = build([
      input('a', { moves: [miss({ ...big, cls: 'book' })] }),
      input('b', { moves: [mv(6, { ...big, uci: 'u-Nf6' })] }),
      input('c', { moves: [mv(8, { ...big, best: null })] }),
      input('d', { moves: [mv(24, big), mv(9, big)] }),
    ]);
    expect(r.spots).toHaveLength(0);
  });

  it('keeps the sides apart, sorts and caps per side', () => {
    const moves = Array.from({ length: 8 }, (_, i) => mv(i * 2, { loss: 0.1 + i / 100 }));
    const r = build([input('a', { moves }), input('b', { moves: [mv(1, { loss: 0.2 })] }, asBlack)]);
    expect(r.spots).toHaveLength(9);
    const white = topSpots(r.spots, 'w');
    expect(white).toHaveLength(MAX_SPOTS);
    expect(white[0]!.moveNumber).toBe(8);
    expect(topSpots(r.spots, 'b').map((s) => s.side)).toEqual(['b']);
  });
});

describe('headline and texts', () => {
  const row = (family: string, games: number, totalLoss: number): OpeningSummaryRow => ({
    family, eco: null, side: 'w', games, wins: 0, draws: 0, losses: 0, score: null, totalLoss, lossPerGame: totalLoss / games, standing: 50, leave: { you: 0, them: 0, avgMove: null },
  });

  it('picks the costliest and the steadiest with enough games', () => {
    const rows = [row('A', 4, 1), row('B', 3, 0.3), row('C', 2, 5)];
    const h = headline(rows);
    expect([h.costliest?.family, h.strongest?.family]).toEqual(['A', 'B']);
    expect(headline([row('A', 4, 1)])).toMatchObject({ costliest: { family: 'A' }, strongest: null });
    expect(headline([row('A', 3, 0)])).toMatchObject({ costliest: null, strongest: { family: 'A' } });
    expect(headline([row('A', 2, 1)])).toEqual({ costliest: null, strongest: null });
  });

  it('writes plain sentences', () => {
    expect(points(0.1234)).toBe('0.12');
    expect(leaveText({ you: 0, them: 0, avgMove: null })).toBeNull();
    expect(leaveText({ you: 5, them: 3, avgMove: 5.6 })).toBe('You leave known moves first in 5 of 8 games, around move 6');
    expect(leaveText({ you: 0, them: 1, avgMove: 3 })).toBe('Your opponent left the known moves first, around move 3');
    expect(leaveText({ you: 0, them: 2, avgMove: 3 })).toBe('Your opponents left the known moves first, around move 3');
    expect(leaveText({ you: 1, them: 0, avgMove: 4 })).toBe('You leave known moves first in 1 of 1 game, around move 4');
    expect(standingText(55)).toBe('You usually come out better');
    expect(standingText(45)).toBe('You usually come out worse');
    expect(standingText(50)).toBe('You usually come out level');
    expect(costText({ misses: 1, avgLoss: 0.5 })).toBe('Cost you about 0.50 points');
    expect(costText({ misses: 3, avgLoss: 0.141 })).toBe('Costs you about 0.14 points each time');
    expect(spotText({ misses: 1, visits: 1 } as OpeningSpot)).toBe('Reached once');
    expect(spotText({ misses: 3, visits: 5 } as OpeningSpot)).toBe('Went wrong 3 of the 5 times you reached it');
  });

  it('shows the side from the URL, else White, or Black when only Black has openings', () => {
    const w = row('A', 1, 0);
    const b = { ...w, side: 'b' as const };
    expect(shownSide('b', [w])).toBe('b');
    expect(shownSide('w', [b])).toBe('w');
    expect(shownSide(null, [w, b])).toBe('w');
    expect(shownSide(null, [b])).toBe('b');
    expect(shownSide(null, [])).toBe('w');
  });
});

describe('practiceFor', () => {
  const data: OpeningData = { families: [{ name: 'Italian Game', eco: 'C50', lines: [{ id: 'x', name: 'Italian Game', eco: 'C50', uci: ['e2e4', 'e7e5', 'g1f3'] }] }] };

  it('finds the lesson and whether there is something to drill', () => {
    expect(practiceFor('Italian Game', 'w', data)).toEqual({ lesson: { id: 'italian-game', title: 'Italian Game' }, drill: true });
    // Black has only one move in that line; the Italian lesson for Black is the Two Knights.
    expect(practiceFor('Italian Game', 'b', data)).toEqual({ lesson: { id: 'two-knights', title: 'Two Knights Defense' }, drill: false });
    expect(practiceFor('Italian Game', 'w', null).drill).toBe(false);
    expect(practiceFor('Nothing', 'w', data)).toEqual({ lesson: null, drill: false });
  });
});
