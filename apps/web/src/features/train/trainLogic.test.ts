import { describe, expect, it } from 'vitest';
import type { ReviewItem } from '../../shared/db.ts';
import { difficultyOffset, EMPTY_TALLY, MAX_THEMES, parseDifficulty, parseThemeParam, reviewOutcomeLine, tally, tallyAccuracy, themeParam, toggleTheme, trainTargetRating, trainGroups, allSeen } from './trainLogic.ts';

describe('parseThemeParam / themeParam', () => {
  it('keeps valid themes, drops junk and duplicates', () => {
    expect(parseThemeParam('fork+pin')).toEqual(['fork', 'pin']);
    expect(parseThemeParam('fork+nonsense+fork+middlegame')).toEqual(['fork']);
    expect(parseThemeParam('')).toEqual([]);
    expect(parseThemeParam(undefined)).toEqual([]);
  });
  it('caps the number of themes', () => {
    expect(parseThemeParam('fork+pin+skewer+sacrifice+mateIn2')).toHaveLength(MAX_THEMES);
  });
  it('round-trips', () => {
    expect(parseThemeParam(themeParam(['mateIn2', 'backRankMate']))).toEqual(['mateIn2', 'backRankMate']);
  });
});

describe('toggleTheme', () => {
  it('adds, removes, and drops the oldest beyond the cap', () => {
    expect(toggleTheme([], 'fork')).toEqual(['fork']);
    expect(toggleTheme(['fork', 'pin'], 'fork')).toEqual(['pin']);
    expect(toggleTheme(['fork', 'pin', 'skewer'], 'sacrifice')).toEqual(['pin', 'skewer', 'sacrifice']);
  });
});

describe('difficulty', () => {
  it('parses with a normal fallback', () => {
    expect(parseDifficulty('easier')).toBe('easier');
    expect(parseDifficulty('harder')).toBe('harder');
    expect(parseDifficulty('easiest')).toBe('easiest');
    expect(parseDifficulty('hardest')).toBe('hardest');
    expect(parseDifficulty('wat')).toBe('normal');
    expect(parseDifficulty(null)).toBe('normal');
  });
  it('shifts and clamps the target rating', () => {
    expect(difficultyOffset('easier')).toBe(-300);
    expect(difficultyOffset('hardest')).toBe(600);
    expect(trainTargetRating(1500.4, 'harder')).toBe(1800);
    expect(trainTargetRating(450, 'easier')).toBe(400);
    expect(trainTargetRating(2850, 'harder')).toBe(2900);
  });
});

describe('tally', () => {
  it('tracks accuracy and streaks', () => {
    let t = EMPTY_TALLY;
    expect(tallyAccuracy(t)).toBe('–');
    for (const s of [true, true, false, true]) t = tally(t, s);
    expect(t).toEqual({ attempted: 4, solved: 3, streak: 1, bestStreak: 2 });
    expect(tallyAccuracy(t)).toBe('75%');
  });
});

describe('reviewOutcomeLine', () => {
  const item = { due: 1_000_000 + 2 * 24 * 3600_000 } as ReviewItem;
  it('announces graduation, the next review or the comeback', () => {
    expect(reviewOutcomeLine({ item: null, graduated: true }, true, 0)).toBe('Mastered — removed from your queue');
    expect(reviewOutcomeLine({ item: null, graduated: false }, true, 0)).toBeNull();
    expect(reviewOutcomeLine({ item, graduated: false }, true, 1_000_000)).toMatch(/^Next review in /);
    expect(reviewOutcomeLine({ item, graduated: false }, false, 1_000_000)).toMatch(/^Back in /);
  });
});

describe('allSeen', () => {
  it('is true only when a puzzle comes round again', () => {
    const seen = new Set(['a']);
    expect(allSeen({ id: 'a' }, seen)).toBe(true);
    expect(allSeen({ id: 'b' }, seen)).toBe(false);
    expect(allSeen(null, seen)).toBe(false);
  });
});

describe('trainGroups', () => {
  it('keeps Club last when nothing is assigned', () => expect(trainGroups(0)).toEqual(['mistakes', 'learn', 'club']));
  it('puts Club first when assignments are to do', () => expect(trainGroups(2)).toEqual(['club', 'mistakes', 'learn']));
});
