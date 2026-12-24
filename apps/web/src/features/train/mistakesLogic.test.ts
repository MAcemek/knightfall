import { describe, expect, it } from 'vitest';
import { defaultMistakesTab, missedByTheme, parseMistakesTab, pickMistakesTab, reviewLine } from './mistakesLogic.ts';

describe('parseMistakesTab', () => {
  it('accepts only the three tabs', () => {
    expect(parseMistakesTab('due')).toBe('due');
    expect(parseMistakesTab('games')).toBe('games');
    expect(parseMistakesTab('weak')).toBe('weak');
    expect(parseMistakesTab('other')).toBeNull();
    expect(parseMistakesTab(null)).toBeNull();
    expect(parseMistakesTab(undefined)).toBeNull();
  });
});

describe('defaultMistakesTab', () => {
  it('prefers due, then game puzzles, then weak themes', () => {
    expect(defaultMistakesTab({ due: 3, gamePuzzles: 9 })).toBe('due');
    expect(defaultMistakesTab({ due: 0, gamePuzzles: 9 })).toBe('games');
    expect(defaultMistakesTab({ due: 0, gamePuzzles: 0 })).toBe('due');
  });
});

describe('pickMistakesTab', () => {
  const base = { due: 0, gamePuzzles: 4 };
  it('the address beats the saved tab, which beats the default', () => {
    expect(pickMistakesTab({ ...base, param: 'weak', saved: 'due' })).toBe('weak');
    expect(pickMistakesTab({ ...base, param: null, saved: 'due' })).toBe('due');
    expect(pickMistakesTab({ ...base, param: null, saved: null })).toBe('games');
  });
  it('ignores junk in the address or in storage', () => {
    expect(pickMistakesTab({ ...base, param: 'x', saved: 'y' })).toBe('games');
    expect(pickMistakesTab({ ...base, param: 'x', saved: 'weak' })).toBe('weak');
  });
});

describe('reviewLine', () => {
  it('says nothing while loading', () => expect(reviewLine(undefined, '1h')).toBe(''));
  it('explains an empty queue', () => expect(reviewLine({ due: 0, total: 0 }, '1h')).toContain('land here automatically'));
  it('reports caught up with the wait', () => expect(reviewLine({ due: 0, total: 5 }, '3h')).toBe('All caught up · 5 in rotation · next in 3h'));
  it('reports what is due', () => expect(reviewLine({ due: 2, total: 5 }, '3h')).toBe('2 ready now · 5 in rotation'));
});

describe('missedByTheme', () => {
  const row = (theme: string, solved: boolean) => ({ themes: [theme, 'short'], solved });
  it('lists only trainable themes with misses, most missed first', () => {
    const out = missedByTheme([row('pin', false), row('fork', false), row('fork', false), row('fork', true), row('skewer', true)]);
    expect(out).toEqual([
      { theme: 'fork', missed: 2, attempts: 3 },
      { theme: 'pin', missed: 1, attempts: 1 },
    ]);
  });
  it('is empty with nothing missed and respects the limit', () => {
    expect(missedByTheme([])).toEqual([]);
    expect(missedByTheme([row('pin', false), row('fork', false)], 1)).toHaveLength(1);
  });
});
