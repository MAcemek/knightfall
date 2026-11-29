import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { Button, EmptyState, Icons, PageHeader, Panel, Pill } from '../../shared/ui.tsx';
import { nextIndex, type Assignment } from './assignLogic.ts';
import { sendResult } from './shareResult.ts';
import { getPlayerName, listAssignments } from './store.ts';

const date = (ms: number) => new Date(ms).toLocaleDateString();

/** /train/assignments: what you have to do and what you made. */
export function AssignmentsHub() {
  const navigate = useNavigate();
  const rows = useLiveQuery(listAssignments, []);
  const todo = (rows ?? []).filter((a) => a.role === 'member');
  const mine = (rows ?? []).filter((a) => a.role === 'owner');

  const send = async (a: Assignment) => {
    const name = await getPlayerName();
    if (name.trim().length < 2) navigate(`/train/assignments/${a.id}/play`);
    else await sendResult(a, name);
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Club assignments"
        subtitle="Set puzzles for your club and see how everyone did"
        icon={Icons.trophy('h-6 w-6')}
        right={
          <Link to="/train" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-400 transition-colors hover:text-ink-100">
            Back to Train
          </Link>
        }
      />
      <div className="mb-4">
        <Button variant="primary" onClick={() => navigate('/train/assignments/new')}>
          {Icons.pencil('h-4 w-4')} New assignment
        </Button>
      </div>

      {rows && !rows.length && (
        <EmptyState icon={Icons.trophy('h-6 w-6')} title="No assignments yet">
          Build a set of puzzles and share the link with your club. Members solve it and send a result link back to you.
        </EmptyState>
      )}

      {todo.length > 0 && (
        <section className="mb-5 space-y-2">
          <h2 className="text-lg font-extrabold">To do</h2>
          {todo.map((a) => {
            const done = a.progress?.filter((p) => p).length ?? 0;
            const finished = nextIndex(a) === null;
            return (
              <Panel key={a.id} className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-bold">{a.title}</div>
                  <div className="text-sm text-ink-400">
                    {a.by ? `from ${a.by} · ` : ''}
                    {done}/{a.puzzles.length}
                    {a.sentAt ? ` · Sent ${date(a.sentAt)}` : ''}
                  </div>
                </div>
                {finished ? (
                  <Button variant="primary" size="sm" onClick={() => void send(a)}>
                    {Icons.share('h-4 w-4')} Send result
                  </Button>
                ) : (
                  <Button variant="primary" size="sm" onClick={() => navigate(`/train/assignments/${a.id}/play`)}>
                    {done ? 'Continue' : 'Start'}
                  </Button>
                )}
              </Panel>
            );
          })}
        </section>
      )}

      {mine.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-extrabold">Made by you</h2>
          {mine.map((a) => (
            <Link
              key={a.id}
              to={`/train/assignments/${a.id}`}
              className="flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-ink-700/60 bg-ink-850 p-4 shadow-xl shadow-black/20 transition-colors hover:border-ink-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400"
            >
              <div className="min-w-0">
                <div className="truncate font-bold">{a.title}</div>
                <div className="text-sm text-ink-400">
                  {a.puzzles.length} puzzles · {date(a.createdAt)}
                </div>
              </div>
              <Pill>
                {a.results?.length ?? 0} {a.results?.length === 1 ? 'result' : 'results'}
              </Pill>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
