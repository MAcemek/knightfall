/** Rules of the "My mistakes" page: its three tabs, which one opens first and what the Home-style summary line says. No DOM. */

import { isTrainableTheme } from '../../shared/themes.ts';

export type MistakesTab = 'due' | 'games' | 'weak';

export const MISTAKES_TABS: readonly { id: MistakesTab; label: string }[] = [
  { id: 'due', label: 'Due' },
  { id: 'games', label: 'From my games' },
  { id: 'weak', label: 'Weak themes' },
];

export function parseMistakesTab(raw: string | null | undefined): MistakesTab | null {
  return raw === 'due' || raw === 'games' || raw === 'weak' ? raw : null;
}

/** Due if anything is due, else the game puzzles if there are any, else Due again (its empty state explains how the page fills up). */
export function defaultMistakesTab(s: { due: number; gamePuzzles: number }): MistakesTab {
  if (s.due > 0) return 'due';
  return s.gamePuzzles > 0 ? 'games' : 'due';
}

/** The tab to show: one named in the address, else the one the player used last, else the default. */
export function pickMistakesTab(s: { param: string | null; saved: string | null; due: number; gamePuzzles: number }): MistakesTab {
  return parseMistakesTab(s.param) ?? parseMistakesTab(s.saved) ?? defaultMistakesTab(s);
}

/** The one-line review status shared by the Train hub panel and the Due tab. `waitText` is the formatted time to the next review. */
export function reviewLine(summary: { due: number; total: number } | undefined, waitText: string): string {
  if (!summary) return '';
  if (summary.total === 0) return 'Puzzles you miss in Puzzles, Rush or theme training, and mistakes from your analysed games, land here automatically.';
  if (summary.due === 0) return `All caught up · ${summary.total} in rotation · next in ${waitText}`;
  return `${summary.due} ready now · ${summary.total} in rotation`;
}

export interface ThemeMisses {
  theme: string;
  missed: number;
  attempts: number;
}

/** The trainable themes missed most often, most misses first. */
export function missedByTheme(rows: readonly { themes: readonly string[]; solved: boolean }[], limit = 4): ThemeMisses[] {
  const map = new Map<string, ThemeMisses>();
  for (const r of rows) {
    for (const theme of new Set(r.themes)) {
      if (!isTrainableTheme(theme)) continue;
      const t = map.get(theme) ?? { theme, missed: 0, attempts: 0 };
      t.attempts++;
      if (!r.solved) t.missed++;
      map.set(theme, t);
    }
  }
  return [...map.values()]
    .filter((t) => t.missed > 0)
    .sort((a, b) => b.missed - a.missed || b.missed / b.attempts - a.missed / a.attempts || a.theme.localeCompare(b.theme))
    .slice(0, limit);
}
