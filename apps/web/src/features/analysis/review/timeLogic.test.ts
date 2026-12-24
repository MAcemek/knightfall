import { describe, expect, it } from 'vitest';
import type { MoveClass } from '@knightfall/core';
import { formatSpent, moveTimes, timeAdvice, timeStats, type TimeStats } from './timeLogic.ts';

const TC = { base: 100, inc: 2 };
const mv = (ply: number, cls: MoveClass = 'good') => ({ ply, color: ply % 2 === 0 ? ('w' as const) : ('b' as const), class: cls });

describe('moveTimes', () => {
  it('is the previous clock of the same side plus the increment minus the clock now', () => {
    expect(moveTimes([97_000, 92_000, 90_000, 93_000], TC)).toEqual([5_000, 10_000, 9_000, 1_000]);
  });
  it('is null when a clock or the time control is missing', () => {
    expect(moveTimes([null, 92_000, 90_000, 93_000], TC)).toEqual([null, 10_000, null, 1_000]);
    expect(moveTimes([97_000, 92_000], null)).toEqual([null, null]);
  });
  it('has no time for a first move played before the clock ran (Lichess)', () => {
    expect(moveTimes([100_000, 100_000, 97_000, 95_000], TC)).toEqual([null, null, 5_000, 7_000]);
  });
  it('clamps small negatives to 0 and drops large ones', () => {
    expect(moveTimes([102_500, 103_500], TC)).toEqual([0, null]);
  });
});

describe('formatSpent', () => {
  it('uses one decimal under 10 s, whole seconds, then minutes', () => {
    expect(formatSpent(400)).toBe('0.4s');
    expect(formatSpent(9_940)).toBe('9.9s');
    expect(formatSpent(9_960)).toBe('10s');
    expect(formatSpent(12_200)).toBe('12s');
    expect(formatSpent(59_600)).toBe('1m 00s');
    expect(formatSpent(65_000)).toBe('1m 05s');
  });
});

describe('timeStats', () => {
  const moves = [mv(0, 'book'), mv(1), mv(2, 'blunder'), mv(3), mv(4), mv(5), mv(6, 'mistake')];
  const times = [50_000, 1_000, 4_000, 1_000, 10_000, 1_000, null];
  const clocks = [60_000, 90_000, 8_000, 80_000, 5_000, 70_000, null];

  it('averages one side without book moves or unknown times', () => {
    expect(timeStats(moves, times, clocks, TC, 'w')).toEqual({ average: 7_000, onErrors: 4_000, onOthers: 10_000, errorCount: 1, lowClockErrors: 0 });
    expect(timeStats(moves, times, clocks, TC, 'b')).toEqual({ average: 1_000, onErrors: null, onOthers: 1_000, errorCount: 0, lowClockErrors: 0 });
  });
  it('counts errors played with under a tenth of the base on the clock before the move', () => {
    const list = [mv(2, 'miss'), mv(4, 'blunder')];
    expect(timeStats(list, times, clocks, TC, 'w').lowClockErrors).toBe(1);
    expect(timeStats(list, times, clocks, null, 'w').lowClockErrors).toBe(0);
  });
});

describe('timeAdvice', () => {
  const s: TimeStats = { average: 8_000, onErrors: 4_100, onOthers: 9_800, errorCount: 5, lowClockErrors: 0 };

  it('speaks up when errors were played much faster', () => {
    expect(timeAdvice(s, 'you')).toBe('Your 5 mistakes took 4.1s on average, your other moves 9.8s. Slow down when the position gets sharp.');
    expect(timeAdvice(s, 'White')).toBe("White's 5 mistakes took 4.1s on average, White's other moves 9.8s. Slow down when the position gets sharp.");
  });
  it('speaks up when errors came in time trouble', () => {
    const low = { ...s, onErrors: 9_000, errorCount: 6, lowClockErrors: 4 };
    expect(timeAdvice(low, 'you')).toBe('4 of your 6 mistakes came with little time left. Try to keep more time for the end.');
    expect(timeAdvice(low, 'Black')).toBe("4 of Black's 6 mistakes came with little time left. Try to keep more time for the end.");
  });
  it('is quiet otherwise', () => {
    expect(timeAdvice({ ...s, errorCount: 2 }, 'you')).toBeNull();
    expect(timeAdvice({ ...s, onErrors: 6_000 }, 'you')).toBeNull();
    expect(timeAdvice({ ...s, onErrors: 9_000, errorCount: 6, lowClockErrors: 2 }, 'you')).toBeNull();
    expect(timeAdvice({ ...s, onErrors: 9_000, errorCount: 1, lowClockErrors: 1 }, 'you')).toBeNull();
  });
});
