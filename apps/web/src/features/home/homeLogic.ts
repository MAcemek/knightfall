/** Rules for the Home page: new vs returning player and the daily goal. No DOM, no database. */

/** Rush writes attempts; Battle and Daily do not, so all three counts decide. */
export function isReturning(c: { attempts: number; battles: number; dailies: number }): boolean {
  return c.attempts > 0 || c.battles > 0 || c.dailies > 0;
}

/** Midnight at the start of the device's local day, as epoch ms. */
export function startOfLocalDay(now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Puzzles solved today. Attempts cover every mode that writes them (rated, rush, train, custom, review...).
 * Battles and the Daily write their own tables, not attempts, so adding them counts nothing twice.
 */
export function solvedToday(input: {
  attempts: readonly { solved: boolean; at: number }[];
  battles: readonly { at: number; you: { solved: number } }[];
  daily: { solved: boolean; at: number } | undefined;
  now: number;
}): number {
  const start = startOfLocalDay(input.now);
  const fromAttempts = input.attempts.filter((a) => a.solved && a.at >= start).length;
  const fromBattles = input.battles.filter((b) => b.at >= start).reduce((n, b) => n + Math.max(0, b.you.solved), 0);
  const fromDaily = input.daily && input.daily.solved && input.daily.at >= start ? 1 : 0;
  return fromAttempts + fromBattles + fromDaily;
}

/** Fraction of the goal done, clamped to 0..1; null when the goal is off (0). */
export function goalProgress(count: number, goal: number): number | null {
  if (!(goal > 0)) return null;
  return Math.min(1, Math.max(0, count / goal));
}

export type SavedKind = 'bot' | 'computer' | 'otb';
export interface SavedGame {
  kind: SavedKind;
  startedAt: number;
}
export interface NextStep {
  kind: SavedKind | 'review' | 'coach' | 'daily' | 'puzzles';
  title: string;
  sub: string;
  to: string;
  button: string;
}

const RESUME: Record<SavedKind, { title: string; sub: string; to: string }> = {
  bot: { title: 'Finish your bot game', sub: 'It is saved where you left it.', to: '/play/bot' },
  computer: { title: 'Finish your game with the computer', sub: 'It is saved where you left it.', to: '/legacy/computer' },
  otb: { title: 'Finish your over the board game', sub: 'It is saved where you left it.', to: '/legacy/otb' },
};
const SAVED_ORDER: SavedKind[] = ['bot', 'computer', 'otb'];

/**
 * The one thing a returning player should do next. An undefined field is still loading: the answer is null until
 * everything that could outrank it is known, so a wrong step never flashes.
 */
export function nextStep(input: {
  saved: readonly SavedGame[] | undefined;
  reviewsDue: number | undefined;
  coach: { title: string; sub: string; to: string } | null | undefined;
  dailyAttempted: boolean | undefined;
}): NextStep | null {
  const { saved, reviewsDue, coach, dailyAttempted } = input;
  if (!saved) return null;
  if (saved.length) {
    const [latest] = [...saved].sort((a, b) => b.startedAt - a.startedAt || SAVED_ORDER.indexOf(a.kind) - SAVED_ORDER.indexOf(b.kind));
    return { kind: latest.kind, ...RESUME[latest.kind], button: 'Resume game' };
  }
  if (reviewsDue === undefined) return null;
  if (reviewsDue > 0) {
    const title = `${reviewsDue} puzzle${reviewsDue === 1 ? '' : 's'} ready for review`;
    return { kind: 'review', title, sub: 'Puzzles you missed, back at the right time.', to: '/train/review', button: 'Review now' };
  }
  if (coach === undefined) return null;
  if (coach) return { kind: 'coach', title: coach.title, sub: `Coach: ${coach.sub}`, to: coach.to, button: 'Open task' };
  if (dailyAttempted === undefined) return null;
  if (!dailyAttempted) return { kind: 'daily', title: "Today's Daily puzzle", sub: 'One puzzle, the same for everyone.', to: '/daily', button: 'Solve the Daily' };
  return { kind: 'puzzles', title: 'Solve rated puzzles', sub: 'Tactics matched to your level.', to: '/puzzles', button: 'Solve puzzles' };
}
