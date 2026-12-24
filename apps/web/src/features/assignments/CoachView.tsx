import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState, Icons, PageHeader, Panel } from '../../shared/ui.tsx';
import { coachView, type CoachCell } from './assignLogic.ts';
import { listAssignments } from './store.ts';

const date = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const secs = (ms: number) => (ms >= 60_000 ? `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s` : `${Math.round(ms / 1000)}s`);
const cellText = (c: CoachCell) => `${c.solved}/${c.total} · ${c.firstTryPct}%`;

/** /train/assignments/coach: every member against every assignment you made. */
export function CoachView() {
  const navigate = useNavigate();
  const rows = useLiveQuery(listAssignments, []);
  const [open, setOpen] = useState<string | null>(null);

  const back = (
    <Link to="/train/assignments" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-400 transition-colors hover:text-ink-100">
      All assignments
    </Link>
  );
  if (!rows) return <div className="mx-auto max-w-2xl text-ink-400">Loading…</div>;
  const { columns, members } = coachView(rows);
  const picked = members.find((m) => m.key === open) ?? null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Coach view" subtitle="Every member across all your assignments" icon={Icons.clipboard('h-6 w-6')} right={back} />

      {!members.length ? (
        <EmptyState icon={Icons.clipboard('h-6 w-6')} title="No results yet">
          Members send their results back with the result link they get after solving an assignment. Open each result link on this device and they will show up here.
        </EmptyState>
      ) : (
        <>
          <Panel className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-0 text-sm">
                <thead>
                  <tr className="text-left align-bottom">
                    <th className="sticky left-0 z-10 min-w-24 border-b border-ink-700/60 bg-ink-850 px-3 py-2 text-xs uppercase tracking-wider text-ink-400">Member</th>
                    {columns.map((c) => (
                      <th key={c.id} className="min-w-28 border-b border-ink-700/60 px-3 py-2 font-normal">
                        <button
                          type="button"
                          onClick={() => navigate(`/train/assignments/${c.id}`)}
                          className="block min-h-11 w-full max-w-32 text-left focus-visible:outline-2 focus-visible:outline-ember-400"
                        >
                          <span className="block truncate font-bold text-ink-100">{c.title}</span>
                          <span className="block text-xs text-ink-400">{date(c.createdAt)}</span>
                          <span className="block text-xs text-ink-400">
                            {c.sent} of {c.members} sent
                          </span>
                        </button>
                      </th>
                    ))}
                    <th className="min-w-24 border-b border-ink-700/60 px-3 py-2 text-xs uppercase tracking-wider text-ink-400">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.key} className={open === m.key ? 'bg-ink-800/60' : undefined}>
                      <th scope="row" className="sticky left-0 z-10 max-w-32 border-b border-ink-700/60 bg-ink-850 p-0 text-left">
                        <button
                          type="button"
                          aria-expanded={open === m.key}
                          onClick={() => setOpen(open === m.key ? null : m.key)}
                          className="block min-h-11 w-full truncate px-3 text-left font-bold focus-visible:outline-2 focus-visible:outline-ember-400"
                        >
                          {m.name}
                        </button>
                      </th>
                      {m.cells.map((c, i) => (
                        <td key={columns[i].id} className="whitespace-nowrap border-b border-ink-700/60 px-3 py-2 font-mono">
                          {c ? cellText(c) : <span className="text-ink-400" aria-label="not sent">—</span>}
                        </td>
                      ))}
                      <td className="whitespace-nowrap border-b border-ink-700/60 px-3 py-2 font-mono text-ink-300">
                        {m.finished}/{columns.length}
                        {m.avgFirstTryPct !== null && ` · ${m.avgFirstTryPct}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <p className="text-sm text-ink-400">Each cell is puzzles solved and the share solved first try with no hint. Tap a name for details, or a title for that assignment.</p>

          {picked && (
            <Panel className="space-y-2" aria-live="polite">
              <h2 className="text-lg font-extrabold">{picked.name}</h2>
              <ul className="divide-y divide-ink-700/60">
                {picked.cells.map((c, i) => (
                  <li key={columns[i].id} className="py-2 text-sm">
                    <div className="font-bold">{columns[i].title}</div>
                    <div className="text-ink-400">
                      {!c
                        ? 'Not sent'
                        : `${cellText(c)} · ${secs(c.timeMs)} · ${c.missed.length ? `missed ${c.missed.map((n) => `#${n}`).join(', ')}` : 'missed none'}`}
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
