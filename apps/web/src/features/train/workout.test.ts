import { describe, expect, it } from 'vitest';
import { chooseSteps, isStepDone, readWorkout, stepText, weakestThemes, type Activity, type WorkoutFacts } from './workout.ts';

const NEW: WorkoutFacts = {
  reviewsDue: 0,
  linesDue: 0,
  weak: null,
  endgame: { id: 'kq-k', title: 'Queen and king' },
  lesson: { id: 'italian', title: 'Italian Game' },
  lessonsDone: 0,
};

const IDLE: Activity = { reviewsToday: 0, linesToday: 0, themeToday: {}, solvedEndgames: [], lessonsDone: 0, blunderToday: 0 };

const kinds = (f: WorkoutFacts) => chooseSteps(f).map((s) => s.kind);

describe('chooseSteps', () => {
  it('gives a new player a starter workout', () => expect(kinds(NEW)).toEqual(['endgame', 'lesson', 'vision']));
  it('follows the order of preference', () => {
    expect(kinds({ ...NEW, reviewsDue: 2, linesDue: 3, weak: { theme: 'pin', percent: 41 } })).toEqual(['missed', 'lines', 'theme']);
  });
  it('never has two opening steps', () => expect(kinds({ ...NEW, linesDue: 1 })).toEqual(['lines', 'endgame', 'vision']));
  it('falls back to drills when everything else is finished', () => {
    expect(kinds({ ...NEW, endgame: null, lesson: null })).toEqual(['vision', 'blunder']);
  });
  it('asks only for what is there', () => expect(chooseSteps({ ...NEW, reviewsDue: 2 })[0].goal).toBe(2));
});

describe('stepText', () => {
  it('says why', () => {
    const [step] = chooseSteps({ ...NEW, weak: { theme: 'pin', percent: 41 } });
    expect(stepText(step).reason).toBe('You solve 41% of pin puzzles. Do 5 of them.');
    expect(stepText(step).to).toBe('/train/theme/pin');
    const lesson = chooseSteps({ ...NEW, endgame: null })[0];
    expect(stepText(lesson).to).toBe('/train/openings/learn/italian');
    expect(stepText({ ...lesson, target: '' }).to).toBe('/train/openings');
  });
});

describe('stepText with a named mate', () => {
  it('keeps the capital of a proper name', () => {
    const [step] = chooseSteps({ ...NEW, weak: { theme: 'anastasiaMate', percent: 41 } });
    expect(stepText(step).reason).toBe("You solve 41% of Anastasia's mate puzzles. Do 5 of them.");
  });
});

describe('isStepDone', () => {
  const step = (f: Partial<WorkoutFacts>) => chooseSteps({ ...NEW, ...f })[0];
  it('reads today from stored activity', () => {
    expect(isStepDone(step({ reviewsDue: 2 }), IDLE)).toBe(false);
    expect(isStepDone(step({ reviewsDue: 2 }), { ...IDLE, reviewsToday: 2 })).toBe(true);
    expect(isStepDone(step({ linesDue: 9 }), { ...IDLE, linesToday: 3 })).toBe(true);
    expect(isStepDone(step({ weak: { theme: 'pin', percent: 1 } }), { ...IDLE, themeToday: { pin: 5 } })).toBe(true);
    expect(isStepDone(step({}), { ...IDLE, solvedEndgames: ['kq-k'] })).toBe(true);
    const lesson = chooseSteps({ ...NEW, endgame: null, lessonsDone: 2 })[0];
    expect(isStepDone(lesson, { ...IDLE, lessonsDone: 2 })).toBe(false);
    expect(isStepDone(lesson, { ...IDLE, lessonsDone: 3 })).toBe(true);
  });
  it('keeps a saved tick', () => {
    expect(isStepDone({ ...chooseSteps(NEW)[2], done: true }, IDLE)).toBe(true);
  });
});

describe('readWorkout', () => {
  const saved = { date: '2026-12-24', steps: chooseSteps(NEW) };
  it('gives back today only', () => {
    expect(readWorkout(saved, '2026-12-24')).toEqual(saved.steps);
    expect(readWorkout(saved, '2026-12-25')).toBeNull();
  });
  it('rejects damaged values', () => {
    for (const bad of [null, 3, { date: '2026-12-24' }, { date: '2026-12-24', steps: [] }, { date: '2026-12-24', steps: [{ kind: 'x', goal: 1 }] }]) {
      expect(readWorkout(bad, '2026-12-24')).toBeNull();
    }
  });
});

describe('weakestThemes', () => {
  const m = (theme: string, solvedPercent: number, level: 'new' | 'learning' | 'good' | 'strong') => ({ theme, attempts: 10, solvedPercent, level });
  it('takes tried themes under 80 percent, lowest first', () => {
    const list = [m('pin', 70, 'good'), m('fork', 41, 'learning'), m('skewer', 0, 'new'), m('mateIn1', 90, 'strong')];
    expect(weakestThemes(list).map((t) => t.theme)).toEqual(['fork', 'pin']);
  });
});
