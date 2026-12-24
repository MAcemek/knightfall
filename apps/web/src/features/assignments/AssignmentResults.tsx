import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { toast } from '../../shared/toast.tsx';
import { Button, EmptyState, Icons, PageHeader, Panel, Pill } from '../../shared/ui.tsx';
import { themeLabel, sortThemes } from '../../shared/themes.ts';
import { fenAfterMove } from '../../shared/PuzzlePlayer/whyLogic.ts';
import { MiniBoard } from '../custom/bits.tsx';
import { assignmentPath, hardest, memberSummary, puzzleStats, type Assignment } from './assignLogic.ts';
import { deleteAssignment, getAssignment, saveAssignment } from './store.ts';

const date = (ms: number) => new Date(ms).toLocaleDateString();
const secs = (ms: number) => (ms >= 60_000 ? `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s` : `${Math.round(ms / 1000)}s`);

/** /train/assignments/:id: the leader's page for an assignment they made. */
export function AssignmentResults() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const a = useLiveQuery(async () => (await getAssignment(id)) ?? null, [id]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);

  if (a === undefined) return <div className="mx-auto max-w-2xl text-ink-400">Loading…</div>;
  if (a?.role === 'member') return <Navigate to="/train/assignments" replace />;
  if (a === null) {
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
          It may have been deleted, or it was made on another device.
        </EmptyState>
      </div>
    );
  }

  const link = `${window.location.origin}${assignmentPath(a.link)}`;
  const results = [...(a.results ?? [])]
    .map((m) => ({ m, s: memberSummary(m.results) }))
    .sort((x, y) => y.s.solved - x.s.solved || x.s.timeMs - y.s.timeMs);
  const stats = puzzleStats(a);
  const hard = hardest(a).slice(0, 3);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: 'Assignment link copied', icon: 'share', tone: 'good' });
    } catch {
      toast({ title: 'Could not copy the link', icon: 'x', tone: 'ember' });
    }
  };
  const share = async () => {
    if (typeof navigator.share !== 'function') return copy();
    try {
      await navigator.share({ title: a.title, text: `Club assignment: ${a.title}`, url: link });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') await copy();
    }
  };
  const remove = async (memberId: string) => {
    await saveAssignment({ ...a, results: (a.results ?? []).filter((m) => m.memberId !== memberId) } as Assignment);
    setConfirm(null);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader
        title={a.title}
        subtitle={`by you · ${a.puzzles.length} puzzles · created ${date(a.createdAt)}`}
        icon={Icons.clipboard('h-6 w-6')}
        right={
          <Link to="/train/assignments" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-400 transition-colors hover:text-ink-100">
            All assignments
          </Link>
        }
      />

      <Panel className="space-y-3">
        <h2 className="text-lg font-extrabold">Share with your club</h2>
        <input
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Assignment link"
          className="h-11 w-full rounded-xl border border-ink-700 bg-ink-900 px-3 font-mono text-xs text-ink-200 outline-none focus:border-ember-500"
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => void share()}>
            {Icons.share('h-4 w-4')} Share
          </Button>
          <Button variant="secondary" onClick={() => void copy()}>
            Copy link
          </Button>
        </div>
        <p className="text-sm text-ink-400">Members open this link, solve the puzzles and send you a result link. Open each result link on this device. If a link opens in your browser instead of the app, paste it into Club assignments.</p>
      </Panel>

      <Panel className="space-y-3">
        <h2 className="text-lg font-extrabold">Results</h2>
        {!results.length ? (
          <p className="text-ink-400">No results yet</p>
        ) : (
          <ul className="divide-y divide-ink-700/60">
            {results.map(({ m, s }) => (
              <li key={m.memberId} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{m.name}</div>
                  <div className="text-sm text-ink-400">
                    solved {s.solved}/{a.puzzles.length} · first try {s.firstTry} · {secs(s.timeMs)} · {date(m.receivedAt)}
                  </div>
                </div>
                {confirm === m.memberId ? (
                  <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
                    <Button variant="danger" size="sm" onClick={() => void remove(m.memberId)}>
                      Remove
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirm(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button variant="ghost" size="sm" className="h-11 w-11 shrink-0 px-0" aria-label={`Remove ${m.name}'s result`} onClick={() => setConfirm(m.memberId)}>
                    {Icons.x('h-4 w-4')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {hard.length > 0 && (
        <Panel className="space-y-3">
          <h2 className="text-lg font-extrabold">Hardest puzzles</h2>
          <ul className="space-y-3">
            {hard.map((i) => {
              const p = a.puzzles[i];
              const st = stats[i];
              // The position the solver faces: after the opponent's setup move when there is one.
              const facing = p.opponentFirst ? fenAfterMove(p.fen, p.moves[0]) : p.fen;
              return (
                <li key={p.id} className="flex items-center gap-3">
                  <MiniBoard fen={facing} orientation={facing.split(' ')[1] === 'w' ? 'white' : 'black'} className="w-20 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-bold">Puzzle {i + 1}</div>
                    <div className="text-sm text-ink-400">
                      first try {st.firstTry}/{st.played} · rated {p.rating}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {sortThemes(p.themes).slice(0, 3).map((t) => (
                        <Pill key={t}>{themeLabel(t)}</Pill>
                      ))}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      <Panel className="space-y-3">
        <button type="button" aria-expanded={showTable} onClick={() => setShowTable((v) => !v)} className="flex min-h-11 w-full items-center justify-between text-left text-lg font-extrabold">
          Per puzzle
          <span className="text-sm font-semibold text-ink-400">{showTable ? 'Hide' : 'Show'}</span>
        </button>
        {showTable && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wider text-ink-400">
                <tr>
                  <th className="py-1 pr-3">#</th>
                  <th className="py-1 pr-3">Solved</th>
                  <th className="py-1 pr-3">First try</th>
                  <th className="py-1">Avg time</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {stats.map((s) => (
                  <tr key={s.index} className="border-t border-ink-700/60">
                    <td className="py-1.5 pr-3">{s.index + 1}</td>
                    <td className="py-1.5 pr-3">
                      {s.solved}/{s.played}
                    </td>
                    <td className="py-1.5 pr-3">
                      {s.firstTry}/{s.played}
                    </td>
                    <td className="py-1.5">{s.played ? secs(s.avgTimeMs) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div>
        {confirm === 'delete' ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-300">Delete this assignment and its results?</span>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                void deleteAssignment(a.id).then(() => navigate('/train/assignments'));
              }}
            >
              Delete
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => setConfirm('delete')}>
            Delete assignment
          </Button>
        )}
      </div>
    </div>
  );
}
