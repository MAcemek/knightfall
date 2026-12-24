import { useEffect, useState } from 'react';
import { LESSON_LOADERS } from './lessons/loaders.ts';
import type { Lesson } from './lessons/types.ts';

/** The lessons with these ids, fetched on demand. Null while loading, or when one cannot be fetched. */
export function useLessons(ids: readonly string[]): { lessons: Lesson[] | null; failed: boolean } {
  const key = ids.join(' ');
  const [state, setState] = useState<{ key: string; lessons: Lesson[] | null; failed: boolean }>({ key: '', lessons: null, failed: false });

  useEffect(() => {
    let live = true;
    void Promise.all(key.split(' ').filter(Boolean).map((id) => LESSON_LOADERS[id]().then((m) => m.default)))
      .then((lessons) => {
        if (live) setState({ key, lessons, failed: false });
      })
      .catch(() => {
        if (live) setState({ key, lessons: null, failed: true });
      });
    return () => {
      live = false;
    };
  }, [key]);

  return state.key === key ? state : { lessons: null, failed: false };
}
