/** Everything the Train hub shows about the player, read in one go. */

import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, KEYS } from '../../shared/db.ts';
import { dayKeyOf } from '../../shared/localDate.ts';
import { nextIndex } from '../assignments/assignLogic.ts';
import { dayCount, sanitizeTotals } from '../blundercheck/blunderLogic.ts';
import { sanitizeProgress } from '../endgames/endgameLogic.ts';
import { sanitizeBests } from '../vision/visionLogic.ts';
import { currentCycle, cycleProgress, isUsableSet, pickActive } from '../woodpecker/woodLogic.ts';
import { themeMastery, type ThemeMastery } from './themeMastery.ts';
import { chooseSteps, isStepDone, readWorkout, weakestThemes, type Activity, type Step } from './workout.ts';
import { assignmentLine, blunderLine, openingLine, visionLine, woodLine } from './workoutLines.ts';

/** The endgame and lesson catalogues are big, so they load after the hub instead of with it. */
const loadCatalogues = () => Promise.all([import('../endgames/endgameSummary.ts'), import('../openings/lessonSummary.ts')]);
type Catalogues = Awaited<ReturnType<typeof loadCatalogues>>;

export interface HubData {
  steps: (Step & { done: boolean })[];
  mastery: ThemeMastery[];
  /** Assignments waiting for this player. */
  todo: number;
  lines: { woodpecker: string; blunder: string; openings: string; endgames: string; vision: string; assignments: string };
}

async function read([endgames, lessons]: Catalogues) {
  const now = Date.now();
  const today = dayKeyOf(now);
  const [attempts, reviews, openingLines, woodSets, assignments, kv] = await Promise.all([
    db.attempts.toArray(),
    db.reviews.toArray(),
    db.openingLines.toArray(),
    db.woodSets.toArray(),
    db.assignments.toArray(),
    db.kv.bulkGet([KEYS.endgameProgress, lessons.LESSON_PROGRESS_KEY, KEYS.blunderCheck, KEYS.visionBest, KEYS.workout]),
  ]);
  const [endgameRaw, lessonRaw, blunderRaw, visionRaw, workoutRaw] = kv.map((r) => r?.value);

  const progress = sanitizeProgress(endgameRaw ?? {});
  const endgame = endgames.endgameSummary(progress);
  const lesson = lessons.lessonSummary(lessonRaw);
  const blunder = sanitizeTotals(blunderRaw);
  const mastery = themeMastery(attempts);
  const weakest = weakestThemes(mastery, 1)[0];
  const linesDue = openingLines.filter((l) => l.due <= now).length;

  const activity: Activity = {
    reviewsToday: 0,
    linesToday: openingLines.filter((l) => l.lastAt !== null && dayKeyOf(l.lastAt) === today).length,
    themeToday: {},
    solvedEndgames: Object.keys(progress).filter((id) => progress[id]?.solved),
    lessonsDone: lesson.done,
    blunderToday: dayCount(blunder, today),
  };
  for (const a of attempts) {
    if ((a.mode !== 'review' && a.mode !== 'theme') || dayKeyOf(a.at) !== today) continue;
    if (a.mode === 'review') activity.reviewsToday++;
    else for (const t of a.themes ?? []) activity.themeToday[t] = (activity.themeToday[t] ?? 0) + 1;
  }

  const stored = readWorkout(workoutRaw, today);
  const steps =
    stored ??
    chooseSteps({
      reviewsDue: reviews.filter((r) => r.due <= now).length,
      linesDue,
      weak: weakest ? { theme: weakest.theme, percent: weakest.solvedPercent } : null,
      endgame: endgame.next,
      lesson: lesson.next,
      lessonsDone: lesson.done,
    });

  const sets = woodSets.filter(isUsableSet);
  const active = pickActive(sets);
  const cycle = active && currentCycle(active);
  const wood = active && cycle ? cycleProgress(active, cycle.n, attempts) : null;
  const todo = assignments.filter((a) => a.role === 'member' && nextIndex(a) !== null).length;

  const data: HubData = {
    steps: steps.map((s) => ({ ...s, done: isStepDone(s, activity) })),
    mastery,
    todo,
    lines: {
      woodpecker: woodLine(sets.length, wood && cycle ? { round: cycle.n, done: wood.done, total: wood.total } : null),
      blunder: blunderLine(activity.blunderToday, Object.keys(blunder.days).reduce((n, d) => n + dayCount(blunder, d), 0)),
      openings: openingLine(linesDue, lesson),
      endgames: `${endgame.solved} of ${endgame.total} solved`,
      vision: visionLine(sanitizeBests(visionRaw ?? {})),
      assignments: assignmentLine(todo, assignments.filter((a) => a.role === 'owner').length),
    },
  };
  return { data, fresh: stored ? null : { date: today, steps } };
}

/** Live. Undefined until the first read finishes. Saves today's steps the first time they are picked. */
export function useHubData(): HubData | undefined {
  const [catalogues, setCatalogues] = useState<Catalogues>();
  useEffect(() => {
    let alive = true;
    loadCatalogues()
      .then((c) => alive && setCatalogues(c))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const result = useLiveQuery(async () => (catalogues ? read(catalogues) : undefined), [catalogues]);
  const fresh = result?.fresh;
  useEffect(() => {
    if (fresh) void db.kv.put({ key: KEYS.workout, value: fresh });
  }, [fresh]);
  return result?.data;
}
