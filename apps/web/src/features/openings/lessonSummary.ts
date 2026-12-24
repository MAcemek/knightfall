import { LESSON_INDEX } from './lessons/lessonIndex.ts';

/** Which lesson stages are finished. Imports the catalogue only, never lesson text, so other pages can use it. */

export const LESSON_PROGRESS_KEY = 'openingLessons';

export const STAGES = ['watch', 'learn', 'challenges', 'practise'] as const;
export type Stage = (typeof STAGES)[number];

export interface LessonProgress {
  /** Read the coach's bubble aloud. */
  voice: boolean;
  done: Record<string, Stage[]>;
}

/** Whatever came back from storage, as a clean value. */
export function readLessonProgress(raw: unknown): LessonProgress {
  const src = (typeof raw === 'object' && raw !== null ? raw : {}) as { voice?: unknown; done?: unknown };
  const stored = (typeof src.done === 'object' && src.done !== null ? src.done : {}) as Record<string, unknown>;
  const done: Record<string, Stage[]> = {};
  for (const { id } of LESSON_INDEX) {
    const list = stored[id];
    if (!Array.isArray(list)) continue;
    const stages = STAGES.filter((s) => list.includes(s));
    if (stages.length) done[id] = stages;
  }
  return { voice: src.voice === true, done };
}

export function withStage(progress: LessonProgress, id: string, stage: Stage): LessonProgress {
  const have = progress.done[id] ?? [];
  if (have.includes(stage)) return progress;
  return { ...progress, done: { ...progress.done, [id]: STAGES.filter((s) => s === stage || have.includes(s)) } };
}

/** Watching is optional and practice never ends, so a lesson is done after Learn and Challenges. */
export function isLessonDone(stages: readonly Stage[] | undefined): boolean {
  return !!stages && stages.includes('learn') && stages.includes('challenges');
}

export function lessonSummary(progress: unknown): { done: number; total: number; next: { id: string; title: string } | null } {
  const p = readLessonProgress(progress);
  const open = LESSON_INDEX.filter((l) => !isLessonDone(p.done[l.id]));
  const next = open.find((l) => p.done[l.id]) ?? open[0];
  return { done: LESSON_INDEX.length - open.length, total: LESSON_INDEX.length, next: next ? { id: next.id, title: next.title } : null };
}
