import { Chess } from 'chess.js';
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
