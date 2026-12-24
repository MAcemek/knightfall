import type { AnalysedMove, MoveClass, Side } from '@knightfall/core';
import type { parseTimeControl } from '../../coach/progressLogic.ts';

/** Time used per move (no React, no storage). */

export type TimeControl = ReturnType<typeof parseTimeControl>;

/**
 * Time spent on each move in ms: the same side's previous clock (the base for its first move) plus the increment minus
 * the clock after the move. Null when something needed is missing, or the result is more than 1 s below zero.
 * Lichess does not run the clock on each side's first move, so a first clock that still reads the base says nothing.
 */
export function moveTimes(clocksMs: readonly (number | null)[], tc: TimeControl): (number | null)[] {
  return clocksMs.map((now, i) => {
    if (!tc || now === null) return null;
    const before = i < 2 ? tc.base * 1000 : clocksMs[i - 2];
    if (before === null || (i < 2 && now === before)) return null;
    const spent = before + tc.inc * 1000 - now;
    return spent < -1000 ? null : Math.max(0, spent);
  });
}

/** "0.4s", "12s", "1m 05s". */
export function formatSpent(ms: number): string {
  const tenths = Math.round(ms / 100);
  if (tenths < 100) return `${(tenths / 10).toFixed(1)}s`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

export interface TimeStats {
  average: number | null;
  onErrors: number | null;
  onOthers: number | null;
  errorCount: number;
  /** Errors played with less than 10% of the base time on the clock before the move. */
  lowClockErrors: number;
}

const ERRORS: ReadonlySet<MoveClass> = new Set<MoveClass>(['mistake', 'miss', 'blunder']);

const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** One side's times. Book moves and moves without a known time are left out. */
export function timeStats(
  moves: readonly Pick<AnalysedMove, 'ply' | 'color' | 'class'>[],
  times: readonly (number | null)[],
  clocksMs: readonly (number | null)[],
  tc: TimeControl,
  side: Side,
): TimeStats {
  const all: number[] = [];
  const errors: number[] = [];
  const others: number[] = [];
  let lowClockErrors = 0;
  for (const m of moves) {
    const t = times[m.ply] ?? null;
    if (m.color !== side || m.class === 'book' || t === null) continue;
    all.push(t);
    if (!ERRORS.has(m.class)) {
      others.push(t);
      continue;
    }
    errors.push(t);
    if (!tc) continue;
    const before = m.ply < 2 ? tc.base * 1000 : (clocksMs[m.ply - 2] ?? null);
    if (before !== null && before < tc.base * 100) lowClockErrors++;
  }
  return { average: mean(all), onErrors: mean(errors), onOthers: mean(others), errorCount: errors.length, lowClockErrors };
}

/** One plain sentence about the side's clock use, or null when the numbers show nothing clear. */
export function timeAdvice(stats: TimeStats, subject: 'you' | 'White' | 'Black'): string | null {
  const { onErrors, onOthers, errorCount, lowClockErrors } = stats;
  const whose = subject === 'you' ? 'your' : `${subject}'s`;
  if (errorCount >= 3 && onErrors !== null && onOthers !== null && onErrors < 0.6 * onOthers) {
    const start = subject === 'you' ? 'Your' : whose;
    return `${start} ${errorCount} mistakes took ${formatSpent(onErrors)} on average, ${whose} other moves ${formatSpent(onOthers)}. Slow down when the position gets sharp.`;
  }
  if (lowClockErrors >= 2 && lowClockErrors * 2 >= errorCount) {
    return `${lowClockErrors} of ${whose} ${errorCount} mistakes came with little time left. Try to keep more time for the end.`;
  }
  return null;
}
