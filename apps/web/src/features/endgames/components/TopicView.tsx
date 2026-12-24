import { Link, useNavigate } from 'react-router-dom';
import { Button, Icons, PageHeader, Panel, Pill } from '../../../shared/ui.tsx';
import { solvedCount } from '../endgameLogic.ts';
import { LESSONS } from '../lessons.ts';
import { continueIn, positionsOfTopic, taskLine } from '../navigation.ts';
import { SECTIONS, type EndgameTopic } from '../positions.ts';
import { useEndgameProgress } from '../progressStore.ts';
import { MiniBoard } from './MiniBoard.tsx';
import { BackLink, FOCUS, OfflineNotice, ProgressLine } from './shared.tsx';

const LEVELS = ['Easy', 'Medium', 'Hard'] as const;

/** /train/endgames/t/:topic: the coach introduction and the positions of one topic. */
export function TopicView({ topic }: { topic: EndgameTopic }) {
  const navigate = useNavigate();
  const progress = useEndgameProgress() ?? {};
  const items = positionsOfTopic(topic.id);
  const section = SECTIONS.find((s) => s.id === topic.section)!;
  const lesson = LESSONS[topic.id]!;
  const start = continueIn(topic.id, progress)!;
  const started = solvedCount(progress, items.map((p) => p.id)) > 0;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={topic.title} icon={Icons.trophy('h-6 w-6')} right={<BackLink to={`/train/endgames/s/${section.id}`}>{section.title}</BackLink>} />
      <OfflineNotice />
      <Panel className="mb-4 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-ember-400">Coach</p>
        <p className="text-ink-100">{lesson.idea}</p>
        <div>
          <h2 className="font-extrabold">How to do it</h2>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-ink-300">
            {lesson.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <ProgressLine positions={items} progress={progress} />
        <Button variant="primary" className="w-full" onClick={() => navigate(`/train/endgames/${start.id}`)}>
          {started ? 'Continue' : 'Start'} {Icons.next('h-4 w-4')}
        </Button>
      </Panel>
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((p) => {
          const best = progress[p.id]?.best;
          return (
            <li key={p.id}>
              <Link
                to={`/train/endgames/${p.id}`}
                className={`flex h-full items-center gap-3 rounded-2xl border border-ink-700/60 bg-ink-850 p-3 transition-colors hover:border-ember-400/60 ${FOCUS}`}
              >
                <MiniBoard fen={p.fen} orientation={p.side === 'w' ? 'white' : 'black'} className="w-24" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{p.title}</span>
                  <span className="block text-sm text-ink-300">{taskLine(p)}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-1">
                    <Pill>{LEVELS[p.difficulty - 1]}</Pill>
                    {best && <Pill className="text-good-400">Solved · best {best}</Pill>}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
