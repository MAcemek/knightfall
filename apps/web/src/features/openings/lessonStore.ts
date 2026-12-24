import { useCallback, useEffect, useState } from 'react';
import { db, getKV, setKV } from '../../shared/db.ts';
import { LESSON_PROGRESS_KEY, readLessonProgress, withStage, type LessonProgress, type Stage } from './lessonSummary.ts';

/** Reads and writes lesson progress. Each write is a transaction, so two quick saves cannot lose one. */
async function change(edit: (p: LessonProgress) => LessonProgress): Promise<LessonProgress> {
  return db.transaction('rw', db.kv, async () => {
    const next = edit(readLessonProgress(await getKV<unknown>(LESSON_PROGRESS_KEY, null)));
    await setKV(LESSON_PROGRESS_KEY, next);
    return next;
  });
}

export function saveStage(id: string, stage: Stage): Promise<LessonProgress> {
  return change((p) => withStage(p, id, stage));
}

/** Null until it has been read. */
export function useLessonProgress() {
  const [progress, setProgress] = useState<LessonProgress | null>(null);

  useEffect(() => {
    let live = true;
    void getKV<unknown>(LESSON_PROGRESS_KEY, null).then((raw) => {
      if (live) setProgress(readLessonProgress(raw));
    });
    return () => {
      live = false;
    };
  }, []);

  const finish = useCallback((id: string, stage: Stage) => void saveStage(id, stage).then(setProgress), []);
  const setVoice = useCallback((voice: boolean) => void change((p) => ({ ...p, voice })).then(setProgress), []);
  return { progress, finish, setVoice };
}
