import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, EmptyState, Icons, PageHeader, Panel } from '../../shared/ui.tsx';
import { decodeAssignment, type Assignment } from './assignLogic.ts';
import { getAssignment, saveAssignment } from './store.ts';

type State = { kind: 'loading' } | { kind: 'error'; error: string } | { kind: 'owner'; a: Assignment } | { kind: 'member'; a: Assignment };

/** /train/assignments/open#payload: a link someone sent you. Opening it adds the assignment to your list. */
export function OpenAssignment() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const handled = useRef('');

  useEffect(() => {
    if (handled.current === hash) return;
    handled.current = hash;
    void (async () => {
      const r = await decodeAssignment(hash);
      if (!r.ok) return setState({ kind: 'error', error: r.error });
      const existing = await getAssignment(r.a.id);
      if (existing?.role === 'owner') return setState({ kind: 'owner', a: existing });
      if (existing) return setState({ kind: 'member', a: existing });
      const row: Assignment = { ...r.a, role: 'member' };
      await saveAssignment(row);
      setState({ kind: 'member', a: row });
    })();
  }, [hash]);

  if (state.kind === 'loading') return <div className="mx-auto max-w-2xl text-ink-400">Opening…</div>;
  if (state.kind === 'error') {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState
          icon={Icons.x('h-6 w-6')}
          title="Could not open this assignment"
          action={
            <Link to="/train/assignments" className="font-bold text-ember-400">
              Club assignments
            </Link>
          }
        >
          {state.error}
        </EmptyState>
      </div>
    );
  }
  if (state.kind === 'owner') {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState
          icon={Icons.clipboard('h-6 w-6')}
          title="This is your assignment"
          action={
            <Link to={`/train/assignments/${state.a.id}`} className="font-bold text-ember-400">
              See the results
            </Link>
          }
        >
          You made this one on this device.
        </EmptyState>
      </div>
    );
  }
  const a = state.a;
  const ratings = a.puzzles.map((p) => p.rating);
  const done = a.progress?.filter((p) => p).length ?? 0;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={a.title} subtitle={a.by ? `Club assignment from ${a.by}` : 'Club assignment'} icon={Icons.clipboard('h-6 w-6')} />
      <Panel className="animate-rise space-y-4">
        <p className="text-ink-300">
          {a.puzzles.length} puzzles rated {Math.min(...ratings)} to {Math.max(...ratings)} · does not change your rating
          {done > 0 ? ` · ${done}/${a.puzzles.length} done` : ''}
        </p>
        <Button variant="primary" size="lg" className="w-full" onClick={() => navigate(`/train/assignments/${a.id}/play`)}>
          {done ? 'Continue' : 'Start'}
        </Button>
        <p className="text-sm text-ink-400">When you finish, tap Send result and pass the link back to {a.by || 'the person who made it'}.</p>
      </Panel>
    </div>
  );
}
