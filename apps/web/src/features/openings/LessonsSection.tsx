import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Panel, Pill, Segmented } from '../../shared/ui.tsx';
import { playMoves, splitMoves } from './lessonLogic.ts';
import { LESSON_INDEX, type LessonMeta, type Level } from './lessons/lessonIndex.ts';
import { isLessonDone, lessonSummary, STAGES, type LessonProgress } from './lessonSummary.ts';
import { useLessonProgress } from './lessonStore.ts';
import { MiniBoard } from './MiniBoard.tsx';
import { lessonPath } from './paths.ts';

const SIDES = [
  { id: 'all', label: 'Both' },
  { id: 'w', label: 'White' },
  { id: 'b', label: 'Black' },
] as const;

const LEVELS: Level[] = ['Beginner', 'Intermediate', 'Advanced'];

/** The two lessons a new player is pointed to: one for each colour. */
const STARTERS = ['italian-game', 'caro-kann'];

const PREVIEWS = new Map(LESSON_INDEX.map((l) => [l.id, playMoves(splitMoves(l.preview)).fen()]));

const colourName = (side: 'w' | 'b') => (side === 'w' ? 'White' : 'Black');

function LessonCard({ lesson, progress }: { lesson: LessonMeta; progress: LessonProgress | null }) {
  const stages = progress?.done[lesson.id] ?? [];
  const done = isLessonDone(stages);
  return (
    <Link
      to={lessonPath(lesson.id)}
      className="flex h-full gap-3 rounded-xl bg-ink-800/70 p-3 hover:bg-ink-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400"
    >
      <MiniBoard fen={PREVIEWS.get(lesson.id) as string} orientation={lesson.side === 'w' ? 'white' : 'black'} />
      <div className="min-w-0 flex-1">
        <h3 className="font-extrabold leading-tight">
          {lesson.title}
          {done && (
            <span className="ml-1.5 text-good-400" title="Finished">
              &#10003;<span className="sr-only"> finished</span>
            </span>
          )}
        </h3>
        <p className="mt-1 text-xs text-ink-300">{lesson.blurb}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Pill>{lesson.level}</Pill>
          <Pill>{colourName(lesson.side)}</Pill>
          {stages.length > 0 && !done && (
            <Pill className="bg-ember-500/15 text-ember-400">
              {stages.length} of {STAGES.length} stages
            </Pill>
          )}
        </div>
      </div>
    </Link>
  );
}

export function LessonsSection() {
  const { progress } = useLessonProgress();
  const [side, setSide] = useState<(typeof SIDES)[number]['id']>('all');
  const [level, setLevel] = useState<Level | 'all'>('all');
  const summary = progress ? lessonSummary(progress) : null;
  const started = !!progress && Object.keys(progress.done).length > 0;
  const next = started ? LESSON_INDEX.find((l) => l.id === summary?.next?.id) : undefined;
  const shown = LESSON_INDEX.filter((l) => (side === 'all' || l.side === side) && (level === 'all' || l.level === level));

  return (
    <>
      {next && (
        <Panel className="mb-4 animate-rise">
          <h2 className="mb-2 text-lg font-extrabold">Continue</h2>
          <LessonCard lesson={next} progress={progress} />
        </Panel>
      )}
      {progress && !started && (
        <Panel className="mb-4 animate-rise">
          <h2 className="mb-1 text-lg font-extrabold">Where should I start?</h2>
          <p className="mb-3 text-sm text-ink-400">One lesson for each colour. Both are friendly for new players.</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {LESSON_INDEX.filter((l) => STARTERS.includes(l.id)).map((l) => (
              <li key={l.id}>
                <LessonCard lesson={l} progress={progress} />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel className="mb-4 animate-rise">
        <h2 className="text-lg font-extrabold">Lessons</h2>
        <p className="mb-3 text-sm text-ink-400">
          Coach shows each opening, then you play it and take a short test.
          {summary && ` You have finished ${summary.done} of ${summary.total}.`}
        </p>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Segmented options={SIDES} value={side} onChange={setSide} label="Lessons for side" />
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value as Level | 'all')}
            aria-label="Level"
            className="h-11 rounded-xl border border-ink-700 bg-ink-900 px-2 text-sm font-bold text-ink-100 focus-visible:outline-2 focus-visible:outline-ember-400"
          >
            <option value="all">All levels</option>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <p className="sr-only" role="status">
          {shown.length} lesson{shown.length === 1 ? '' : 's'} shown
        </p>
        {shown.length === 0 ? (
          <p className="py-4 text-center text-sm text-ink-400">No lesson matches both filters.</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {shown.map((l) => (
              <li key={l.id}>
                <LessonCard lesson={l} progress={progress} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
