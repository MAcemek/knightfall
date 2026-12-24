import { describe, expect, it } from 'vitest';
import { LESSON_INDEX } from './lessons/lessonIndex.ts';
import { lessonSummary, readLessonProgress, withStage } from './lessonSummary.ts';

const [first, second] = LESSON_INDEX;

describe('lessonSummary', () => {
  it('starts at the first lesson with nothing stored', () => {
    for (const raw of [undefined, null, 'x', [], { done: 3 }]) {
      expect(lessonSummary(raw)).toEqual({ done: 0, total: LESSON_INDEX.length, next: { id: first.id, title: first.title } });
    }
  });

  it('suggests a started lesson before an untouched one', () => {
    const p = { done: { [second.id]: ['watch'] } };
    expect(lessonSummary(p).next?.id).toBe(second.id);
  });

  it('counts a lesson once Learn and Challenges are finished', () => {
    const p = { done: { [first.id]: ['learn', 'challenges'] } };
    expect(lessonSummary(p)).toMatchObject({ done: 1, next: { id: second.id } });
  });

  it('has no next lesson when all are done', () => {
    const done = Object.fromEntries(LESSON_INDEX.map((l) => [l.id, ['learn', 'challenges']]));
    expect(lessonSummary({ done })).toEqual({ done: LESSON_INDEX.length, total: LESSON_INDEX.length, next: null });
  });

  it('drops unknown lessons and stages when reading', () => {
    expect(readLessonProgress({ voice: 'yes', done: { nope: ['learn'], [first.id]: ['learn', 'learn', 'fly', 4] } })).toEqual({
      voice: false,
      done: { [first.id]: ['learn'] },
    });
  });

  it('adds a finished stage once', () => {
    const p = withStage(withStage(readLessonProgress(null), first.id, 'watch'), first.id, 'watch');
    expect(p.done[first.id]).toEqual(['watch']);
  });
});
