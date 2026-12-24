import { describe, expect, it } from 'vitest';
import { goalProgress, isReturning, nextStep, solvedToday, startOfLocalDay } from './homeLogic.ts';

const NOW = new Date(2026, 10, 27, 15, 30).getTime();
const START = startOfLocalDay(NOW);

describe('isReturning', () => {
  it('is false with nothing played', () => {
    expect(isReturning({ attempts: 0, battles: 0, dailies: 0 })).toBe(false);
  });
  it('is true when any count is above zero', () => {
    expect(isReturning({ attempts: 1, battles: 0, dailies: 0 })).toBe(true);
    expect(isReturning({ attempts: 0, battles: 2, dailies: 0 })).toBe(true);
    expect(isReturning({ attempts: 0, battles: 0, dailies: 1 })).toBe(true);
  });
});

describe('startOfLocalDay', () => {
  it('is local midnight', () => {
    const d = new Date(START);
    expect([d.getHours(), d.getMinutes(), d.getDate()]).toEqual([0, 0, 27]);
  });
});

describe('solvedToday', () => {
  const base = { attempts: [], battles: [], daily: undefined, now: NOW };
  it('is zero with nothing', () => {
    expect(solvedToday(base)).toBe(0);
  });
  it('counts only solved attempts from today', () => {
    expect(
      solvedToday({
        ...base,
        attempts: [
          { solved: true, at: START },
          { solved: true, at: NOW },
          { solved: false, at: NOW },
          { solved: true, at: START - 1 },
        ],
      }),
    ).toBe(2);
  });
  it('adds battle puzzles solved today', () => {
    expect(
      solvedToday({
        ...base,
        battles: [
          { at: NOW, you: { solved: 4 } },
          { at: START - 5, you: { solved: 9 } },
        ],
      }),
    ).toBe(4);
  });
  it('adds one for a Daily solved today, once', () => {
    const daily = { solved: true, at: NOW };
    expect(solvedToday({ ...base, daily })).toBe(1);
    expect(solvedToday({ ...base, daily: { solved: false, at: NOW } })).toBe(0);
    expect(solvedToday({ ...base, daily: { solved: true, at: START - 1 } })).toBe(0);
  });
  it('sums every source without double counting', () => {
    expect(
      solvedToday({
        attempts: [{ solved: true, at: NOW }, { solved: true, at: NOW }],
        battles: [{ at: NOW, you: { solved: 3 } }],
        daily: { solved: true, at: NOW },
        now: NOW,
      }),
    ).toBe(6);
  });
});

describe('goalProgress', () => {
  it('is null when the goal is off', () => {
    expect(goalProgress(5, 0)).toBeNull();
  });
  it('is a fraction clamped to 0..1', () => {
    expect(goalProgress(4, 10)).toBe(0.4);
    expect(goalProgress(25, 10)).toBe(1);
    expect(goalProgress(-3, 10)).toBe(0);
  });
});

describe('nextStep', () => {
  const none = { saved: [], reviewsDue: 0, coach: null, dailyAttempted: true };
  const coach = { title: 'Rush', sub: '1 of 3 done today', to: '/rush' };
  const all = { saved: [], reviewsDue: 2, coach, dailyAttempted: false };
  it('resumes a saved game first', () => {
    for (const [kind, to] of [['bot', '/play/bot'], ['computer', '/legacy/computer'], ['otb', '/legacy/otb']] as const) {
      expect(nextStep({ ...all, saved: [{ kind, startedAt: 1 }] })).toMatchObject({ kind, to });
    }
  });
  it('takes the newest of several, else bot, computer, over the board', () => {
    const saved = [{ kind: 'bot', startedAt: 1 }, { kind: 'otb', startedAt: 5 }] as const;
    expect(nextStep({ ...none, saved })?.kind).toBe('otb');
    expect(nextStep({ ...none, saved: [{ kind: 'otb', startedAt: 1 }, { kind: 'computer', startedAt: 1 }] })?.kind).toBe('computer');
  });
  it('then reviews, the coach task, the Daily and rated puzzles', () => {
    expect(nextStep(all)).toMatchObject({ kind: 'review', to: '/train/review', title: '2 puzzles ready for review' });
    expect(nextStep({ ...all, reviewsDue: 0 })).toMatchObject({ kind: 'coach', to: '/rush' });
    expect(nextStep({ ...none, dailyAttempted: false })).toMatchObject({ kind: 'daily', to: '/daily' });
    expect(nextStep(none)).toMatchObject({ kind: 'puzzles', to: '/puzzles' });
  });
  it('says nothing while something that could outrank is loading', () => {
    expect(nextStep({ ...all, saved: undefined })).toBeNull();
    expect(nextStep({ ...all, reviewsDue: undefined })).toBeNull();
    expect(nextStep({ ...none, coach: undefined })).toBeNull();
    expect(nextStep({ ...none, dailyAttempted: undefined })).toBeNull();
  });
});
