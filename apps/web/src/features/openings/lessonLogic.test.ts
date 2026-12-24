import { describe, expect, it } from 'vitest';
import { TERMS, buildSteps, coachReason, judgeAnswer, lessonLines, moveLabel, parseDraw, playMoves, splitMoves } from './lessonLogic.ts';
import { LESSON_INDEX } from './lessons/lessonIndex.ts';
import { LESSON_LOADERS } from './lessons/loaders.ts';
import type { Lesson } from './lessons/types.ts';
import openingLines from '../../../public/opening-lines.json?raw';

const families = new Set((JSON.parse(openingLines) as { families: { name: string }[] }).families.map((f) => f.name));

describe('lesson logic', () => {
  it('reads arrows and squares', () => {
    expect(parseDraw('f1c4 f7')).toEqual({ arrows: [{ from: 'f1', to: 'c4' }], squares: ['f7'] });
  });

  it('builds steps with move labels', () => {
    const steps = buildSteps(['e4'], [['e5', 'text']], 'intro');
    expect(steps.map((s) => s.text)).toEqual(['intro', 'text']);
    expect(moveLabel(steps[1])).toBe('1...e5');
  });

  it('answers challenges', () => {
    const c = { pos: '', q: '', ok: 'd4 e4', hint: 'Centre.', yes: 'Yes', no: { a3: 'Too slow' } };
    expect(judgeAnswer(c, 'e4')).toEqual({ right: true, reply: 'Yes' });
    expect(judgeAnswer(c, 'a3')).toEqual({ right: false, reply: 'Too slow' });
    expect(judgeAnswer(c, 'h3').reply).toBe('Not this one. Centre.');
  });

  it('gives a reason only where a drill line follows a lesson', () => {
    const lesson: Lesson = {
      id: 'x', goodFor: '', white: [], black: [], intro: '', challenges: [],
      main: [['e4', 'one'], ['e5', 'two']],
      sides: [{ title: 'S', after: 1, moves: [['c5', 'side'], ['Nf3?', 'slip']] }],
    };
    expect(coachReason([lesson], ['e2e4', 'e7e5'], 1)).toEqual({ san: 'e5', text: 'two' });
    expect(coachReason([lesson], ['e2e4', 'c7c5'], 1)).toEqual({ san: 'c5', text: 'side' });
    expect(coachReason([lesson], ['e2e4', 'c7c5', 'g1f3'], 2)).toBeNull();
    expect(coachReason([lesson], ['d2d4', 'e7e5'], 1)).toBeNull();
  });
});

describe('lesson content', () => {
  it('has 24 lessons, each with a loader', () => {
    expect(LESSON_INDEX).toHaveLength(24);
    expect(Object.keys(LESSON_LOADERS).sort()).toEqual(LESSON_INDEX.map((l) => l.id).sort());
  });

  it.each(LESSON_INDEX.map((l) => [l.id, l] as const))('%s is complete and legal', async (id, meta) => {
    const lesson = (await LESSON_LOADERS[id]()).default;
    expect(lesson.id).toBe(id);
    if (meta.family !== null) expect(families).toContain(meta.family);
    expect(() => playMoves(splitMoves(meta.preview))).not.toThrow();
    expect(JSON.stringify([lesson, meta])).not.toContain('—');
    expect(lesson.main.length).toBeGreaterThanOrEqual(12);
    expect(lesson.main.length).toBeLessThanOrEqual(18);
    expect(lesson.sides.length).toBeGreaterThanOrEqual(2);
    expect(lesson.sides.length).toBeLessThanOrEqual(3);
    for (const list of [lesson.white, lesson.black]) {
      expect(list.length).toBeGreaterThanOrEqual(2);
      expect(list.length).toBeLessThanOrEqual(3);
    }
    expect(lesson.goodFor.length).toBeGreaterThan(10);
    expect(lesson.intro.length).toBeGreaterThan(10);

    for (const line of lessonLines(lesson)) {
      for (const step of line.steps) {
        expect(step.text.split(/\s+/).length, `${line.title} ${moveLabel(step)} ${step.text}`).toBeGreaterThanOrEqual(step.san ? 5 : 3);
      }
    }
    expect(lesson.sides.some((s) => s.moves.some((m) => m[0].endsWith('?')))).toBe(true);

    const said = lessonLines(lesson).flatMap((l) => l.steps.map((s) => s.text));
    for (const term of TERMS) {
      const first = said.find((text) => term.use.test(text));
      if (first) expect(term.explained.test(first) || first.includes(term.gloss), first).toBe(true);
    }

    expect(lesson.challenges.length).toBeGreaterThanOrEqual(5);
    for (const c of lesson.challenges) {
      const moves = splitMoves(c.pos);
      const legal = playMoves(moves).moves().map((m) => m.replace(/[+#]$/, ''));
      for (const san of [...splitMoves(c.ok), ...Object.keys(c.no)]) expect(legal, `${c.pos}: ${san}`).toContain(san.replace(/[+#]$/, ''));
      for (const wrong of Object.keys(c.no)) expect(judgeAnswer(c, wrong).right, `${c.pos}: ${wrong}`).toBe(false);
      for (const text of [c.q, c.hint, c.yes, ...Object.values(c.no)]) expect(text.length, c.pos).toBeGreaterThan(5);
      expect(Object.keys(c.no).length, c.pos).toBeGreaterThan(0);
    }
  });
});
