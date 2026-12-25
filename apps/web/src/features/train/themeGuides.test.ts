import { Chess, type Color, type Square } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { THEME_GROUPS, TRAINABLE_THEMES } from '../../shared/themes.ts';
import { THEME_GUIDES } from './themeGuides.ts';

/** Plays the whole example; throws on an illegal move. */
function play(theme: string) {
  const { fen, moves } = THEME_GUIDES[theme].example;
  const chess = new Chess(fen);
  const played = moves.map((m) => chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }));
  return { chess, played };
}

describe('theme guides', () => {
  it('has a guide for every theme and no others', () => {
    expect(THEME_GROUPS.length).toBeGreaterThan(0);
    expect(Object.keys(THEME_GUIDES).sort()).toEqual([...TRAINABLE_THEMES].sort());
  });
  it.each(TRAINABLE_THEMES)('%s: text is complete and the line is legal', (theme) => {
    const guide = THEME_GUIDES[theme];
    expect(guide.tips.length).toBeGreaterThanOrEqual(2);
    expect(guide.tips.length).toBeLessThanOrEqual(3);
    expect(guide.example.why.length).toBeGreaterThan(10);
    expect(() => play(theme)).not.toThrow();
  });
  it.each(TRAINABLE_THEMES)('%s: the example is not a dead draw', (theme) => {
    expect(new Chess(THEME_GUIDES[theme].example.fen).isInsufficientMaterial()).toBe(false);
    expect(play(theme).chess.isInsufficientMaterial()).toBe(false);
  });
  it.each([1, 2, 3, 4])('mate in %i mates with exactly that many moves', (n) => {
    const { chess } = play(`mateIn${n}`);
    expect(THEME_GUIDES[`mateIn${n}`].example.moves).toHaveLength(2 * n - 1);
    expect(chess.isCheckmate()).toBe(true);
  });
  it.each(['backRankMate', 'deflection', 'capturingDefender', 'quietMove', 'sacrifice', 'kingsideAttack', 'queensideAttack'])('%s ends in mate', (theme) => {
    expect(play(theme).chess.isCheckmate()).toBe(true);
  });
  it('shows what the motif names say', () => {
    const first = (theme: string) => {
      const chess = new Chess(THEME_GUIDES[theme].example.fen);
      const m = THEME_GUIDES[theme].example.moves[0];
      chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
      return chess;
    };
    // Double check: two attackers on the king. Discovered check: the checker is not the piece that moved.
    const attackers = (c: Chess) => {
      const king = c.board().flat().find((p) => p?.type === 'k' && p.color === c.turn())!;
      return c.attackers(king.square, c.turn() === 'w' ? 'b' : 'w');
    };
    expect(attackers(first('doubleCheck'))).toHaveLength(2);
    const discovered = attackers(first('discoveredCheck'));
    expect(discovered).toHaveLength(1);
    expect(discovered[0]).not.toBe(THEME_GUIDES.discoveredCheck.example.moves[0].slice(2, 4));
    for (const t of ['fork', 'skewer', 'exposedKing', 'intermezzo', 'bishopEndgame', 'queenEndgame']) expect(first(t).isCheck()).toBe(true);
    const quiet = first('quietMove');
    expect(quiet.isCheck()).toBe(false);
    expect(play('quietMove').played[0].captured).toBeUndefined();
  });
});

/** The final position of a named mate, described from the mated king. */
function finalPosition(theme: string) {
  const { chess } = play(theme);
  const loser = chess.turn();
  const winner: Color = loser === 'w' ? 'b' : 'w';
  const pieces = chess.board().flat().filter((p) => p !== null);
  const king = pieces.find((p) => p.type === 'k' && p.color === loser)!.square;
  const file = (s: Square) => s.charCodeAt(0) - 97;
  const rank = (s: Square) => Number(s[1]) - 1;
  const neighbours: Square[] = [];
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      const f = file(king) + df;
      const r = rank(king) + dr;
      if ((df || dr) && f >= 0 && f < 8 && r >= 0 && r < 8) neighbours.push(`${'abcdefgh'[f]}${r + 1}` as Square);
    }
  }
  // Without the king, so that squares behind it on a line count as covered.
  const bare = new Chess(chess.fen());
  bare.remove(king);
  return {
    chess,
    king,
    file,
    rank,
    neighbours,
    checkers: chess.attackers(king, winner),
    type: (s: Square) => chess.get(s)?.type,
    own: (s: Square) => chess.get(s)?.color === loser,
    guards: (s: Square) => chess.attackers(s, winner),
    covers: (by: Square, s: Square) => bare.attackers(s, winner).includes(by),
    winners: (type: string) => pieces.filter((p) => p.type === type && p.color === winner).map((p) => p.square),
  };
}

const NAMED_MATES = THEME_GROUPS.find((g) => g.id === 'namedMates')!.themes;

describe('named checkmate examples', () => {
  it.each(NAMED_MATES)('%s: at most 3 player moves, every reply forced, ends in mate', (theme) => {
    const { fen, moves } = THEME_GUIDES[theme].example;
    expect(moves.length % 2).toBe(1);
    expect(moves.length).toBeLessThanOrEqual(5);
    // The side that is not to move must not be in check.
    const passed = fen.split(' ');
    passed[1] = passed[1] === 'w' ? 'b' : 'w';
    expect(new Chess(passed.join(' ')).isCheck()).toBe(false);
    const chess = new Chess(fen);
    moves.forEach((m, i) => {
      if (i % 2) expect(chess.moves()).toHaveLength(1);
      chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
    });
    expect(chess.isCheckmate()).toBe(true);
    expect(chess.isInsufficientMaterial()).toBe(false);
  });

  it('smothered: a knight mates a king walled in by its own men', () => {
    const p = finalPosition('smotheredMate');
    expect(p.checkers.map(p.type)).toEqual(['n']);
    expect(p.neighbours.every(p.own)).toBe(true);
  });
  it('Arabian: a rook beside the cornered king, guarded by a knight', () => {
    const p = finalPosition('arabianMate');
    const [rook] = p.checkers;
    expect(p.type(rook)).toBe('r');
    expect(p.neighbours).toHaveLength(3);
    expect(p.neighbours).toContain(rook);
    expect(p.guards(rook).map(p.type)).toContain('n');
  });
  it('Boden: a bishop mates and there are two of them', () => {
    const p = finalPosition('bodenMate');
    expect(p.checkers.map(p.type)).toEqual(['b']);
    const bishops = p.winners('b');
    expect(bishops).toHaveLength(2);
    const other = bishops.find((b) => b !== p.checkers[0])!;
    expect(p.neighbours.some((s) => !p.own(s) && p.covers(other, s))).toBe(true);
  });
  it('dovetail: a queen diagonally next to the king, the two other squares its own', () => {
    const p = finalPosition('dovetailMate');
    const [queen] = p.checkers;
    expect(p.type(queen)).toBe('q');
    expect(Math.abs(p.file(queen) - p.file(p.king))).toBe(1);
    expect(Math.abs(p.rank(queen) - p.rank(p.king))).toBe(1);
    const open = p.neighbours.filter((s) => s !== queen && !p.covers(queen, s));
    expect(open).toHaveLength(2);
    expect(open.every(p.own)).toBe(true);
  });
  it('epaulette: own pieces on both sides of the king', () => {
    const p = finalPosition('epauletteMate');
    const sides = p.neighbours.filter((s) => p.rank(s) === p.rank(p.king));
    expect(sides).toHaveLength(2);
    expect(sides.every(p.own)).toBe(true);
  });
  it('Opera: a rook on the back rank, guarded by a bishop', () => {
    const p = finalPosition('operaMate');
    const [rook] = p.checkers;
    expect(p.type(rook)).toBe('r');
    expect([0, 7]).toContain(p.rank(p.king));
    expect(p.rank(rook)).toBe(p.rank(p.king));
    expect(p.guards(rook).map(p.type)).toContain('b');
  });
  it('Anastasia: a king on the edge file, a rook along it and a knight taking squares', () => {
    const p = finalPosition('anastasiaMate');
    expect([0, 7]).toContain(p.file(p.king));
    const [rook] = p.checkers;
    expect(['r', 'q']).toContain(p.type(rook));
    expect(p.file(rook)).toBe(p.file(p.king));
    const [knight] = p.winners('n');
    expect(p.neighbours.some((s) => !p.own(s) && p.covers(knight, s))).toBe(true);
  });
  it('hook: a rook guarded by a knight that a pawn guards', () => {
    const p = finalPosition('hookMate');
    const [rook] = p.checkers;
    expect(p.type(rook)).toBe('r');
    expect(p.neighbours).toContain(rook);
    const knight = p.guards(rook).find((s) => p.type(s) === 'n')!;
    expect(knight).toBeDefined();
    expect(p.guards(knight).map(p.type)).toContain('p');
  });
  it('Pillsbury: a rook mates and a bishop covers an escape square', () => {
    const p = finalPosition('pillsburysMate');
    expect(p.checkers.map(p.type)).toEqual(['r']);
    const [bishop] = p.winners('b');
    expect(p.neighbours.some((s) => !p.own(s) && p.covers(bishop, s))).toBe(true);
  });
});
