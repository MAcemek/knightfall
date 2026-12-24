import type { Attempt } from '../../shared/db.ts';
import { TRAINABLE_THEMES } from '../../shared/themes.ts';

/** How well each training theme is going, from the attempts on record (pure). */

export type MasteryLevel = 'new' | 'learning' | 'good' | 'strong';

export interface ThemeMastery {
  theme: string;
  attempts: number;
  /** 0 to 100, rounded; 0 when nothing was attempted. */
  solvedPercent: number;
  level: MasteryLevel;
}

/** Modes whose puzzles come with themes and say something about the player. */
const MODES: ReadonlySet<string> = new Set(['rated', 'casual', 'rush', 'theme', 'review']);

const MIN_ATTEMPTS = 5;
const STRONG_ATTEMPTS = 15;

function levelOf(attempts: number, percent: number): MasteryLevel {
  if (attempts < MIN_ATTEMPTS) return 'new';
  if (percent >= 80 && attempts >= STRONG_ATTEMPTS) return 'strong';
  return percent >= 60 ? 'good' : 'learning';
}

/** One row per trainable theme, in the order of THEME_GROUPS. */
export function themeMastery(attempts: readonly Pick<Attempt, 'mode' | 'solved' | 'themes'>[]): ThemeMastery[] {
  const counts = new Map(TRAINABLE_THEMES.map((t) => [t, { attempts: 0, solved: 0 }]));
  for (const a of attempts) {
    if (!MODES.has(a.mode)) continue;
    for (const t of new Set(a.themes)) {
      const c = counts.get(t);
      if (!c) continue;
      c.attempts++;
      if (a.solved) c.solved++;
    }
  }
  return [...counts].map(([theme, c]) => {
    const solvedPercent = c.attempts ? Math.round((c.solved / c.attempts) * 100) : 0;
    return { theme, attempts: c.attempts, solvedPercent, level: levelOf(c.attempts, solvedPercent) };
  });
}
