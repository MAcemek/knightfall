import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useParams } from 'react-router-dom';
import { Button, EmptyState, Icons, Panel } from '../../shared/ui.tsx';
import { TrainSession, type TrainSource } from '../train/TrainSession.tsx';
import { NAME_MAX, memberSummary, nextIndex, recordProgress, type Assignment } from './assignLogic.ts';
import { sendResult } from './shareResult.ts';
import { getAssignment, getMemberId, getPlayerName, saveAssignment } from './store.ts';

/** /train/assignments/:id/play: solve an assignment, unrated. */
export function AssignmentPlay() {
  const { id = '' } = useParams();
  const [first, setFirst] = useState<Assignment | null | undefined>(undefined);

  useEffect(() => {
    let live = true;
    void getAssignment(id).then((a) => live && setFirst(a?.role === 'member' ? a : null));
    return () => {
      live = false;
    };
  }, [id]);

  if (first === undefined) return <div className="mx-auto max-w-2xl text-ink-400">Loading…</div>;
  if (first === null) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState
          icon={Icons.x('h-6 w-6')}
          title="Assignment not found"
          action={
            <Link to="/train/assignments" className="font-bold text-ember-400">
              Club assignments
            </Link>
          }
        >
          Open the link you were sent to add it to your list.
        </EmptyState>
      </div>
    );
  }
  return <Session key={first.id} first={first} />;
}

function Session({ first }: { first: Assignment }) {
  const current = useRef(first);
  const served = useRef(-1);
  const live = useLiveQuery(() => getAssignment(first.id), [first.id]);

  const source = useMemo<TrainSource>(
    () => ({
      next: async () => {
        const i = nextIndex(current.current);
        if (i === null) return null;
        served.current = i;
        return current.current.puzzles[i];
      },
      record: async (r) => {
        current.current = recordProgress(current.current, served.current, { solved: r.solved, hints: r.hintsUsed, mistakes: r.mistakes, timeMs: r.timeMs });
        await saveAssignment(current.current);
        return null;
      },
    }),
    [],
  );

  const a = live ?? current.current;
  return (
    <TrainSession
      title={first.title}
      subtitle={`Club assignment · unrated${first.by ? ` · from ${first.by}` : ''}`}
      icon={Icons.clipboard('h-6 w-6')}
      source={source}
      exitTo="/train/assignments"
      finished={<Finished a={a} />}
    />
  );
}

function Finished({ a }: { a: Assignment }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const sum = memberSummary(a.puzzles.map((_, i) => a.progress?.[i] ?? null));

  useEffect(() => {
    let live = true;
    void getPlayerName().then((n) => live && setName((cur) => cur || n));
    void getMemberId().then((id) => live && setMemberId(id));
    return () => {
      live = false;
    };
  }, []);

  const send = async () => {
    if (busy || !name.trim() || !memberId) return;
    setBusy(true);
    try {
      const r = await sendResult(a, name, memberId);
      setManual(typeof r === 'object' ? r.link : null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel className="animate-rise space-y-4">
      <div>
        <h2 className="text-xl font-extrabold">All done</h2>
        <p className="text-ink-300">
          Solved {sum.solved}/{a.puzzles.length} · {sum.firstTry} first try
        </p>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-semibold text-ink-300">Your name</span>
        <input
          value={name}
          maxLength={NAME_MAX}
          onChange={(e) => setName(e.target.value)}
          className="h-11 w-full rounded-xl border border-ink-700 bg-ink-900 px-3 text-ink-100 outline-none focus:border-ember-500"
        />
      </label>
      <Button variant="primary" className="w-full" disabled={busy || !name.trim() || !memberId} onClick={() => void send()}>
        {Icons.share('h-4 w-4')} Send result{a.by ? ` to ${a.by}` : ''}
      </Button>
      {manual && (
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink-300">Copy this link and send it{a.by ? ` to ${a.by}` : ''}</span>
          <input
            readOnly
            value={manual}
            onFocus={(e) => e.currentTarget.select()}
            className="h-11 w-full rounded-xl border border-ink-700 bg-ink-900 px-3 text-ink-100 outline-none focus:border-ember-500"
          />
        </label>
      )}
      {a.sentAt && <p className="text-sm text-ink-400">Last sent {new Date(a.sentAt).toLocaleString()}</p>}
      <Link to="/train/assignments" className="inline-flex min-h-11 items-center font-bold text-ember-400">
        Back to Club assignments
      </Link>
    </Panel>
  );
}
