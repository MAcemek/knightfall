import { useCallback } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, Icons, PageHeader, Panel } from '../../shared/ui.tsx';
import { ChallengeStage } from './ChallengeStage.tsx';
import { CoachBubble } from './CoachBubble.tsx';
import { LearnStage } from './LearnStage.tsx';
import { lessonDrillPath } from './paths.ts';
import { Plans } from './Plans.tsx';
import { STAGES, type Stage } from './lessonSummary.ts';
import { LESSON_INDEX, type LessonMeta } from './lessons/lessonIndex.ts';
import type { Lesson } from './lessons/types.ts';
import { useLessonProgress } from './lessonStore.ts';
import { useLessons } from './useLesson.ts';
import { WatchStage } from './WatchStage.tsx';

const STAGE_NAMES: Record<Stage, string> = { watch: 'Watch', learn: 'Learn', challenges: 'Challenges', practise: 'Practise' };

/** /train/openings/learn/:id?stage= */
export function LessonPlayer() {
  const { id } = useParams();
  const meta = LESSON_INDEX.find((l) => l.id === id);
  if (!meta) return <Navigate to="/train/openings" replace />;
  return <LessonView key={meta.id} meta={meta} />;
}

function LessonView({ meta }: { meta: LessonMeta }) {
  const [params, setParams] = useSearchParams();
  const stage = STAGES.find((s) => s === params.get('stage')) ?? 'watch';
  const { lessons, failed } = useLessons([meta.id]);
  const lesson = lessons?.[0];
  const { progress, finish, setVoice } = useLessonProgress();
  const done = progress?.done[meta.id] ?? [];

  const go = useCallback((s: Stage) => setParams({ stage: s }, { replace: true }), [setParams]);
  const watched = useCallback(() => finish(meta.id, 'watch'), [finish, meta.id]);
  const learned = useCallback(() => finish(meta.id, 'learn'), [finish, meta.id]);
  const challenged = useCallback(() => finish(meta.id, 'challenges'), [finish, meta.id]);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={meta.title}
        subtitle={`${meta.level} lesson for ${meta.side === 'w' ? 'White' : 'Black'}`}
        icon={Icons.layers('h-6 w-6')}
        compact
        right={
          <Link to="/train/openings" className="inline-flex h-11 items-center px-2 text-sm font-bold text-ink-300 hover:text-ink-100">
            All lessons
          </Link>
        }
      />
      <nav aria-label="Lesson stages" className="mb-3 grid grid-cols-4 gap-1">
        {STAGES.map((s, i) => (
          <button
            key={s}
            type="button"
            onClick={() => go(s)}
            aria-current={s === stage ? 'step' : undefined}
            className="min-h-11 min-w-0 rounded-lg px-0.5 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400 sm:text-sm"
          >
            <span className={`mb-1 block h-1.5 rounded-full ${done.includes(s) ? 'bg-good-400' : s === stage ? 'bg-ember-500' : 'bg-ink-700'}`} />
            <span className={s === stage ? 'text-ember-400' : 'text-ink-400'}>
              {i + 1}. {STAGE_NAMES[s]}
              {done.includes(s) && <span className="sr-only"> (finished)</span>}
            </span>
          </button>
        ))}
      </nav>

      {failed && (
        <EmptyState icon={Icons.help('h-6 w-6')} title="Could not load this lesson">
          Check your connection and reload.
        </EmptyState>
      )}
      {!failed && (!lesson || !progress) && <p className="text-sm text-ink-400">Loading lesson…</p>}
      {lesson && progress && (
        <>
          {stage === 'watch' && <WatchStage lesson={lesson} side={meta.side} voiceOn={progress.voice} onVoice={setVoice} onWatched={watched} />}
          {stage === 'learn' && <LearnStage lesson={lesson} side={meta.side} onLearned={learned} onNext={() => go('challenges')} />}
          {stage === 'challenges' && <ChallengeStage lesson={lesson} onFinished={challenged} onNext={() => go('practise')} />}
          {stage === 'practise' && <PractiseStage meta={meta} lesson={lesson} />}
        </>
      )}
    </div>
  );
}

function PractiseStage({ meta, lesson }: { meta: LessonMeta; lesson: Lesson }) {
  const navigate = useNavigate();
  const colour = meta.side === 'w' ? 'White' : 'Black';
  return (
    <Panel className="mx-auto max-w-2xl animate-rise">
      <CoachBubble>
        {meta.family
          ? `Now practise. You will play named lines of the ${meta.family} as ${colour}, and they come back later so you remember them.`
          : 'Play the lesson again in Learn to keep it fresh.'}
      </CoachBubble>
      <Plans lesson={lesson} />
      {meta.family && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => navigate(lessonDrillPath(meta.family as string, meta.side, meta.id))}>
            {Icons.next('h-4 w-4')} Practise the lines
          </Button>
        </div>
      )}
    </Panel>
  );
}
