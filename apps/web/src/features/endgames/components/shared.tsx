import { Link } from 'react-router-dom';
import { Panel } from '../../../shared/ui.tsx';
import { OFFLINE_MESSAGE, solvedCount, type EndgameProgress } from '../endgameLogic.ts';
import type { EndgamePosition } from '../positions.ts';
import { useOnline } from '../useOnline.ts';

export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400';

export function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className={`inline-flex min-h-11 items-center text-sm font-semibold text-ink-400 transition hover:text-ink-100 ${FOCUS}`}>
      ← {children}
    </Link>
  );
}

export function OfflineNotice() {
  if (useOnline()) return null;
  return <Panel className="mb-4 border-bad-500/40 text-sm font-semibold text-bad-400">{OFFLINE_MESSAGE}</Panel>;
}

export function ProgressLine({ positions, progress }: { positions: readonly EndgamePosition[]; progress: EndgameProgress }) {
  const done = solvedCount(progress, positions.map((p) => p.id));
  return (
    <span className="block">
      <span className="block text-sm text-ink-400">
        {done} of {positions.length} solved
      </span>
      <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-ink-700">
        <span className="block h-full rounded-full bg-good-500" style={{ width: `${(done / positions.length) * 100}%` }} />
      </span>
    </span>
  );
}
