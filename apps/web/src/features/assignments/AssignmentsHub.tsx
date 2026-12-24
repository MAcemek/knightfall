import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { Button, EmptyState, Icons, PageHeader, Panel, Pill } from '../../shared/ui.tsx';
import { coachView, linkPath, nextIndex } from './assignLogic.ts';
import { listAssignments } from './store.ts';

const date = (ms: number) => new Date(ms).toLocaleDateString();

/** /train/assignments: what you have to do and what you made. */
export function AssignmentsHub() {
  const navigate = useNavigate();
  const rows = useLiveQuery(listAssignments, []);
  const todo = (rows ?? []).filter((a) => a.role === 'member');
  const mine = (rows ?? []).filter((a) => a.role === 'owner');
  const coachMembers = coachView(mine).members.length;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Club assignments"
        subtitle="Set puzzles for your club and see how everyone did"
        icon={Icons.clipboard('h-6 w-6')}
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

      <PasteLink />

      {rows && !rows.length && (
        <EmptyState icon={Icons.clipboard('h-6 w-6')} title="No assignments yet">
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
                  <Button variant="primary" size="sm" onClick={() => navigate(`/train/assignments/${a.id}/play`)}>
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
          {coachMembers > 0 && (
            <Link
              to="/train/assignments/coach"
              className="flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-ember-500/40 bg-ink-850 p-4 font-bold transition-colors hover:border-ember-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400"
            >
              Coach view · {coachMembers} {coachMembers === 1 ? 'member' : 'members'}
              <span aria-hidden="true">›</span>
            </Link>
          )}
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

/**
 * Open an assignment or result link inside the app. Needed on iPhones: links from chats open in Safari, and the app on
 * the home screen keeps its own storage apart from Safari.
 */
function PasteLink() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const open = () => {
    const path = linkPath(text);
    if (!path) return setError(true);
    navigate(path);
  };
  return (
    <Panel className="mb-5">
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          open();
        }}
      >
        <label htmlFor="assignment-link" className="text-sm font-semibold text-ink-300">
          Got an assignment or result link? Paste it here.
        </label>
        <div className="flex gap-2">
          <input
            id="assignment-link"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(false);
            }}
            placeholder="Paste a link"
            autoComplete="off"
            aria-invalid={error}
            aria-describedby={error ? 'assignment-link-error' : undefined}
            className="h-11 min-w-0 flex-1 rounded-xl border border-ink-700 bg-ink-900 px-3 text-ink-100 outline-none focus:border-ember-500"
          />
          <Button type="submit" variant="secondary" disabled={!text.trim()}>
            Open
          </Button>
        </div>
        {error && (
          <p id="assignment-link-error" className="text-sm text-ember-400">
            That is not an assignment or result link.
          </p>
        )}
      </form>
    </Panel>
  );
}
