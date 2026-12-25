/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs';
import { rowToPuzzle, type PuzzleRow } from '@knightfall/core';
import { describe, expect, it } from 'vitest';
import { themeLabel } from '../../shared/themes.ts';
import type { MotifRow } from '../analysis/insights/insightsLogic.ts';
import { THEME_GUIDES } from '../train/themeGuides.ts';
import {
  confusable, gamePatterns, level, nextPattern, options, PATTERN_SETS, PATTERNS, puzzleRatingFor, recordPattern, resultLine, sanitizePatternStats, usable,
  type PatternSet, type PatternStats,
} from './patternLogic.ts';

const SETS: PatternSet[] = ['tactics', 'mates'];
const dir = new URL('../../../public/puzzles/', import.meta.url);
const puzzles = readdirSync(dir)
  .filter((f) => f.startsWith('bucket-'))
  .flatMap((f) => (JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as PuzzleRow[]).map(rowToPuzzle));

/** A small repeatable random source. */
const seeded = (seed = 1) => () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};

describe('the pattern sets', () => {
  it('have text for every id', () => {
    for (const id of [...PATTERN_SETS.tactics, ...PATTERN_SETS.mates]) {
      const x = PATTERNS[id];
      for (const s of [x.label, x.name, x.what, x.clue]) expect(s.length).toBeGreaterThan(0);
      expect(`${x.label} ${x.what} ${x.clue}`).not.toMatch(/[\u2014!]/);
    }
  });
  it('takes a named mate from the theme label and guide', () => {
    for (const id of PATTERN_SETS.mates.filter((x) => x !== 'backRankMate')) {
      expect(PATTERNS[id]).toMatchObject({ label: themeLabel(id), what: THEME_GUIDES[id].what, clue: THEME_GUIDES[id].tips[0] });
    }
  });
  it('writes the result line', () => {
    expect(resultLine('fork', true)).toBe('Right. It is a fork.');
    expect(resultLine('anastasiaMate', false)).toBe("Not quite. It is Anastasia's mate.");
    expect(resultLine('capturingDefender', true)).toBe('Right. It is removing the defender.');
    expect(resultLine('intermezzo', true)).toBe('Right. It is an in-between move.');
  });
  it('have at least 20 usable bundled puzzles for every pattern', () => {
    for (const set of SETS) {
      const counts = new Map<string, number>();
      for (const q of puzzles) {
        const id = usable(q, set);
        if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      for (const id of PATTERN_SETS[set]) expect(counts.get(id) ?? 0, `${set} ${id}`).toBeGreaterThanOrEqual(20);
    }
  });
});

describe('usable', () => {
  it('needs exactly one pattern of the set', () => {
    expect(usable({ themes: ['fork', 'short'] }, 'tactics')).toBe('fork');
    expect(usable({ themes: ['fork', 'pin'] }, 'tactics')).toBeNull();
    expect(usable({ themes: ['backRankMate', 'fork'] }, 'tactics')).toBeNull();
    expect(usable({ themes: ['backRankMate', 'fork'] }, 'mates')).toBe('backRankMate');
    expect(usable({ themes: ['mate'] }, 'mates')).toBeNull();
  });
});

describe('options', () => {
  it('gives the answer and three others that are not on the puzzle and not alike', () => {
    const rng = seeded(7);
    let asked = 0;
    for (const set of SETS) {
      for (let i = 0; i < puzzles.length; i += 11) {
        const q = puzzles[i];
        const answer = usable(q, set);
        if (!answer) continue;
        asked++;
        const four = options(answer, q, set, rng);
        expect(new Set(four).size).toBe(4);
        expect(four.filter((id) => q.themes.includes(id))).toEqual([answer]);
        for (const id of four) {
          expect(PATTERN_SETS[set]).toContain(id);
          if (id !== answer) expect(confusable(answer, id)).toBe(false);
        }
      }
    }
    expect(asked).toBeGreaterThan(500);
  });
});

describe('pattern results', () => {
  const empty: PatternStats = { stats: {}, days: {} };
  it('cleans stored values', () => {
    expect(sanitizePatternStats(null)).toEqual(empty);
    expect(
      sanitizePatternStats({ stats: { fork: '111111111100', pin: 'x1', nope: '1', toString: '1' }, days: { '2026-11-24': 3, today: 1, '2026-11-25': -1 } }),
    ).toEqual({ stats: { fork: '1111111100' }, days: { '2026-11-24': 3 } });
  });
  it('keeps the last ten results and the last 60 days', () => {
    let s: PatternStats = { stats: {}, days: { '2026-01-01': 4, '2026-10-26': 2, '2026-10-25': 1 } };
    s = recordPattern(s, 'fork', true, '2026-12-23');
    for (let i = 0; i < 10; i++) s = recordPattern(s, 'fork', false, '2026-12-24');
    expect(s.stats.fork).toBe('0000000000');
    expect(s.days).toEqual({ '2026-10-26': 2, '2026-12-23': 1, '2026-12-24': 10 });
  });
  it('names a level', () => {
    expect(level(undefined)).toBe('new');
    expect(level('1111')).toBe('learning');
    expect(level('11110')).toBe('known');
    expect(level('11100')).toBe('learning');
  });
  it('asks unknown patterns and the focus more often, never the previous one', () => {
    const known: PatternStats = { stats: Object.fromEntries(PATTERN_SETS.tactics.filter((id) => id !== 'pin').map((id) => [id, '11111'])), days: {} };
    const count = (focus: string | null) => {
      const rng = seeded(3);
      const n: Record<string, number> = {};
      for (let i = 0; i < 6000; i++) {
        const id = nextPattern(known, 'tactics', focus, 'fork', rng);
        n[id] = (n[id] ?? 0) + 1;
      }
      return n;
    };
    const plain = count(null);
    expect(plain.fork).toBeUndefined();
    expect(plain.pin).toBeGreaterThan(plain.skewer * 2);
    expect(count('skewer').skewer).toBeGreaterThan(plain.skewer * 1.5);
    expect(nextPattern(empty, 'mates', null, null, () => 0.999999)).toBe('dovetailMate');
  });
  it('picks an easier puzzle rating', () => {
    expect(puzzleRatingFor(1500)).toBe(1300);
    expect(puzzleRatingFor(400)).toBe(500);
    expect(puzzleRatingFor(2600)).toBe(1800);
  });
});

describe('gamePatterns', () => {
  const row = (motif: MotifRow['motif'], label: string, count: number, theme: string | null, href: string): MotifRow => ({
    motif, label, count, games: 1, theme,
    examples: [{ gameKey: 'g', ply: 1, href, moveNumber: 1, color: 'w', san: 'e4', class: 'blunder', opponent: 'x' }],
  });
  it('leaves out mistakes that are no pattern to learn', () => {
    expect(gamePatterns([row('drifts', 'Drifted off course', 33, null, '/d'), row('lets-off-hook', 'Let the opponent off the hook', 9, null, '/e')], [])).toEqual([]);
  });
  it('keeps the top three made twice, with the latest game to look at', () => {
    const motifs = [
      row('hangs-piece', 'Left a piece hanging', 5, 'hangingPiece', '/old'),
      row('loses-material', 'Lost material to a tactic', 4, null, '/b'),
      row('misses-material', 'Missed a chance to win material', 3, null, '/c'),
      row('drifts', 'Drifted off course', 2, null, '/d'),
    ];
    const got = gamePatterns(motifs, [
      { playedAt: 1, motifs: [motifs[0]] },
      { playedAt: 2, motifs: [row('hangs-piece', 'Left a piece hanging', 1, 'hangingPiece', '/new')] },
    ]);
    expect(got.map((g) => [g.label, g.href, g.practise])).toEqual([
      ['You left a piece hanging', '/new', '/train/theme/hangingPiece'],
      ['You lost material to a tactic', '/b', '/train/blunder-check'],
      ['You missed a chance to win material', '/c', '/train/blunder-check'],
    ]);
    expect(gamePatterns([row('drifts', 'Drifted off course', 1, null, '/d')], [])).toEqual([]);
  });
});
