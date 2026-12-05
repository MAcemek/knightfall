import { describe, expect, it } from 'vitest';
import { BACKOFF_MAX_MS, BACKOFF_MIN_MS, helloChanged, nextBackoff, PING_ANSWER_LIMIT_MS, pingUnanswered, serverSupports, statusAfterFailure } from './connectionLogic.ts';

describe('nextBackoff', () => {
  it('doubles from 1 s and caps at 30 s', () => {
    const seq = [BACKOFF_MIN_MS];
    for (let i = 0; i < 7; i++) seq.push(nextBackoff(seq[seq.length - 1]!));
    expect(seq).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
    expect(nextBackoff(0)).toBe(BACKOFF_MIN_MS);
    expect(nextBackoff(BACKOFF_MAX_MS)).toBe(BACKOFF_MAX_MS);
  });
});

describe('statusAfterFailure', () => {
  it('is waking inside the wake window and offline after it', () => {
    expect(statusAfterFailure(75_000, 1000, 2000)).toBe('waking');
    expect(statusAfterFailure(75_000, 1000, 1000 + 75_000)).toBe('offline');
  });
  it('is offline straight away when there is no wake window', () => {
    expect(statusAfterFailure(0, 1000, 1001)).toBe('offline');
  });
});

describe('helloChanged', () => {
  const a = { name: 'Ann', rating: 1200 };
  it('detects a first hello, a rename and a rating change', () => {
    expect(helloChanged(null, a)).toBe(true);
    expect(helloChanged(a, { ...a })).toBe(false);
    expect(helloChanged(a, { ...a, name: 'Bea' })).toBe(true);
    expect(helloChanged(a, { ...a, rating: 1216 })).toBe(true);
  });
});

describe('serverSupports', () => {
  it('is true only for announced capabilities', () => {
    expect(serverSupports(['settings', 'club'], 'club')).toBe(true);
    expect(serverSupports(['settings'], 'club')).toBe(false);
    expect(serverSupports([], 'settings')).toBe(false);
  });
});

describe('pingUnanswered', () => {
  it('is false before any ping was sent', () => {
    expect(pingUnanswered(100_000, 0, 0, PING_ANSWER_LIMIT_MS)).toBe(false);
  });

  it('is false once the server answered the last ping, however long ago (a background tab with slowed timers)', () => {
    expect(pingUnanswered(200_000, 100_000, 100_050, PING_ANSWER_LIMIT_MS)).toBe(false);
  });

  it('is false while the last ping is unanswered but still inside the limit', () => {
    expect(pingUnanswered(100_000 + PING_ANSWER_LIMIT_MS, 100_000, 90_000, PING_ANSWER_LIMIT_MS)).toBe(false);
  });

  it('is true when the last ping is still unanswered after the limit (a frozen iPhone page)', () => {
    expect(pingUnanswered(100_001 + PING_ANSWER_LIMIT_MS, 100_000, 90_000, PING_ANSWER_LIMIT_MS)).toBe(true);
  });
});
