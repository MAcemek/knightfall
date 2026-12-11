import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type BattleRecord, type ReviewPuzzle } from '../../shared/db.ts';
import { ProgressDots, PuzzleBoard, PuzzlePrompt, usePuzzleRunner } from '../../shared/PuzzlePlayer/index.ts';
import { Button, EmptyState, GameLayout, Icons, PageHeader, Panel, Pill } from '../../shared/ui.tsx';
import { filterIndexes, nextIndex, resultLabel, reviewTitle, reviewToPuzzle, toRevisit, type ReviewFilter } from './reviewLogic.ts';

/** /battle/review/:recordId. Replay the puzzles of a saved battle or club race. Unrated: nothing here moves a rating or the review queue. */
export function ReviewPage({ recordId }: { recordId: number }) {
  const record = useLiveQuery(async () => (Number.isInteger(recordId) && recordId > 0 ? ((await db.battles.get(recordId)) ?? null) : null), [recordId]);
  if (record === undefined) return <div className="h-40 animate-pulse rounded-2xl bg-ink-800/60" />;
  if (!record?.puzzles?.length) {
    return (
      <EmptyState icon={Icons.puzzle('h-6 w-6')} title="No puzzles saved for this battle" action={<Link to="/battle" className="font-bold text-ember-400">Back to Battle</Link>} />
    );
  }
  return <Reviewer record={record} puzzles={record.puzzles} />;
}

function Reviewer({ record, puzzles }: { record: BattleRecord; puzzles: ReviewPuzzle[] }) {
  const [filter, setFilter] = useState<ReviewFilter>(() => (toRevisit(puzzles) > 0 ? 'missed' : 'all'));
  const [current, setCurrent] = useState(0);
  const indexes = useMemo(() => filterIndexes(puzzles, filter), [puzzles, filter]);
  // Switching the filter can leave the shown puzzle out of the list: fall back to the first one.
  const active = indexes.includes(current) ? current : (indexes[0] ?? 0);
  const item = puzzles[active]!;
  const next = nextIndex(indexes, active);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        compact
        className="mb-2!"
        title="Review puzzles"
        subtitle={`${reviewTitle(record)} · ${new Date(record.at).toLocaleDateString()}`}
        icon={Icons.puzzle('h-6 w-6')}
        right={
          <Link to="/battle" className="inline-flex min-h-11 items-center text-sm font-bold text-ember-400">
            Back to Battle
          </Link>
        }
      />
      <div className="mb-2 flex items-center gap-2 lg:mb-3">
        <div className="flex rounded-xl bg-ink-800 p-1" role="group" aria-label="Which puzzles">
          {(['missed', 'all'] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`min-h-9 rounded-lg px-3 text-sm font-bold transition ${filter === f ? 'bg-ink-600 text-ink-100' : 'text-ink-400 hover:text-ink-100'}`}
            >
              {f === 'missed' ? `Missed (${toRevisit(puzzles)})` : `All (${puzzles.length})`}
            </button>
          ))}
        </div>
      </div>
      {indexes.length === 0 ? (
        <Panel className="text-center text-sm text-ink-300">You solved every puzzle you saw. Switch to All to replay them.</Panel>
      ) : (
        <>
          <ol className="-mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4 pb-1 lg:mx-0 lg:mb-3 lg:flex-wrap lg:overflow-visible lg:px-0" data-testid="review-chips">
            {indexes.map((i) => (
              <li key={i} className="shrink-0">
                <ReviewChip n={i + 1} p={puzzles[i]!} active={i === active} onClick={() => setCurrent(i)} />
              </li>
            ))}
          </ol>
          <PuzzleReview key={active} item={item} n={active + 1} hasNext={next !== null} onNext={() => next !== null && setCurrent(next)} />
        </>
      )}
    </div>
  );
}

const CHIP_TONE: Record<ReviewPuzzle['result'], string> = {
  solved: 'bg-good-500/15 text-good-400 ring-good-500/40',
  missed: 'bg-bad-500/15 text-bad-400 ring-bad-500/40',
  unfinished: 'bg-ember-500/15 text-ember-300 ring-ember-500/40',
};

function ReviewChip({ n, p, active, onClick }: { n: number; p: ReviewPuzzle; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active}
      title={`Puzzle ${n} (${p.rating}) · ${resultLabel(p.result)}`}
      className={`inline-flex min-h-11 items-center gap-1 rounded-lg px-2.5 font-mono text-xs font-bold ring-1 transition lg:min-h-9 ${CHIP_TONE[p.result]} ${active ? 'ring-2 brightness-125' : 'opacity-80 hover:opacity-100'}`}
    >
      <span aria-hidden>{p.result === 'solved' ? '✓' : p.result === 'missed' ? '✗' : '…'}</span>
      {n}
      <span className="text-ink-300">{p.rating}</span>
    </button>
  );
}

/** One puzzle on the board, untimed: retry, hint and the solution, then on to the next. Mounted per puzzle (key). */
function PuzzleReview({ item, n, hasNext, onNext }: { item: ReviewPuzzle; n: number; hasNext: boolean; onNext: () => void }) {
  const navigate = useNavigate();
  const [puzzle, setPuzzle] = useState(() => reviewToPuzzle(item));
  const runner = usePuzzleRunner(puzzle);
  const restart = () => setPuzzle(reviewToPuzzle(item));
  const finished = runner.status === 'solved' || runner.status === 'solution';

  const board = <PuzzleBoard runner={runner} />;
  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      {runner.status === 'failed' ? (
        <Button size="sm" variant="primary" onClick={runner.retry}>
          {Icons.retry('h-4 w-4')} Retry
        </Button>
      ) : (
        <Button size="sm" onClick={runner.hint} disabled={runner.status !== 'player'}>
          {Icons.bulb('h-4 w-4')} Hint
        </Button>
      )}
      {finished ? (
        <Button size="sm" onClick={restart}>
          {Icons.retry('h-4 w-4')} Again
        </Button>
      ) : (
        <Button size="sm" onClick={runner.showSolution} disabled={runner.status === 'intro' || runner.status === 'idle'}>
          {Icons.eye('h-4 w-4')} Solution
        </Button>
      )}
      {hasNext ? (
        <Button size="sm" variant={finished ? 'primary' : 'ghost'} className="ml-auto" onClick={onNext}>
          Next {Icons.next('h-4 w-4')}
        </Button>
      ) : (
        <Button size="sm" variant={finished ? 'primary' : 'ghost'} className="ml-auto" onClick={() => void navigate('/battle')}>
          Done
        </Button>
      )}
    </div>
  );

  return (
    <GameLayout
      boardCap="max(15rem,calc(100dvh - 24.5rem))"
      board={board}
      dock={
        <div className="mt-3 space-y-2 lg:hidden">
          <div className="flex items-center justify-between gap-2">
            <PuzzlePrompt runner={runner} className="text-base!" />
            <ProgressDots runner={runner} />
          </div>
          {controls}
        </div>
      }
      side={
        <Panel className="space-y-4 max-lg:hidden">
          <div className="flex items-center gap-2">
            <Pill className={CHIP_TONE[item.result]}>{resultLabel(item.result)} in the battle</Pill>
            <span className="font-mono text-sm text-ink-300">#{n} · {item.rating}</span>
          </div>
          <PuzzlePrompt runner={runner} />
          <ProgressDots runner={runner} />
          {item.themes && item.themes.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {item.themes.slice(0, 5).map((t) => (
                <Pill key={t} className="bg-ink-800 text-ink-300">
                  {t.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()}
                </Pill>
              ))}
            </div>
          )}
          {controls}
        </Panel>
      }
    />
  );
}
