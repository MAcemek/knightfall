import { db, KEYS } from '../../shared/db.ts';
import { dayKeyOf } from '../../shared/localDate.ts';
import { readWorkout } from './workout.ts';

/** Saving today's workout. The rules are in workout.ts. */

/** Board vision keeps no dates, so a finished drill ticks today's step here. */
export async function markVisionDone(now = Date.now()): Promise<void> {
  const date = dayKeyOf(now);
  await db.transaction('rw', db.kv, async () => {
    const steps = readWorkout((await db.kv.get(KEYS.workout))?.value, date);
    if (!steps?.some((s) => s.kind === 'vision' && !s.done)) return;
    await db.kv.put({ key: KEYS.workout, value: { date, steps: steps.map((s) => (s.kind === 'vision' ? { ...s, done: true } : s)) } });
  });
}
