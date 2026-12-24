import { describe, expect, it } from 'vitest';
import type { AttemptMode } from '../../shared/db.ts';
import { TRAINABLE_THEMES } from '../../shared/themes.ts';
import { themeMastery } from './themeMastery.ts';

const rows = (n: number, solved: number, theme = 'fork', mode: AttemptMode = 'theme') =>
  Array.from({ length: n }, (_, i) => ({ mode, solved: i < solved, themes: [theme, 'short'] }));
const of = (list: ReturnType<typeof themeMastery>, theme: string) => list.find((r) => r.theme === theme);

describe('themeMastery', () => {
  it('has one row for every trainable theme, in order', () => {
    const all = themeMastery([]);
    expect(all.map((r) => r.theme)).toEqual(TRAINABLE_THEMES);
    expect(all[0]).toEqual({ theme: 'fork', attempts: 0, solvedPercent: 0, level: 'new' });
  });
  it('stays new below five puzzles', () => {
    expect(of(themeMastery(rows(4, 4)), 'fork')).toEqual({ theme: 'fork', attempts: 4, solvedPercent: 100, level: 'new' });
  });
  it('grades by share solved', () => {
    expect(of(themeMastery(rows(10, 5)), 'fork')?.level).toBe('learning');
    expect(of(themeMastery(rows(10, 6)), 'fork')?.level).toBe('good');
    expect(of(themeMastery(rows(10, 9)), 'fork')?.level).toBe('good');
    expect(of(themeMastery(rows(15, 12)), 'fork')?.level).toBe('strong');
    expect(of(themeMastery(rows(3, 2, 'pin')), 'pin')?.solvedPercent).toBe(67);
  });
  it('counts casual and rated puzzles, skips other modes and rows without themes', () => {
    const list = themeMastery([...rows(3, 3, 'fork', 'casual'), ...rows(2, 0, 'fork', 'rated'), ...rows(9, 9, 'fork', 'custom'), { mode: 'theme', solved: true }]);
    expect(of(list, 'fork')).toEqual({ theme: 'fork', attempts: 5, solvedPercent: 60, level: 'good' });
  });
});
