import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { db } from '../../shared/db.ts';
import { themeLabel } from '../../shared/themes.ts';
import { Button, EmptyState, Icons, Panel, Pill } from '../../shared/ui.tsx';
import { useThemeRows } from '../stats/useStatsData.ts';
import { weakState, weakThemes } from './weakLogic.ts';

/** The "Weak themes" tab of /train/mistakes: the themes missed most, and a Start button for the session at /train/weak. */
export function WeakTab() {
  const navigate = useNavigate();
  const attempts = useLiveQuery(() => db.attempts.toArray(), []);
  const rows = useThemeRows(attempts);
  const state = weakState(rows);

  if (state === 'loading') return <p className="text-sm text-ink-400">Loading…</p>;
  if (state === 'need-data') {
    return (
      <EmptyState
        icon={Icons.target('h-6 w-6')}
        title="Not enough data yet"
        action={
          <Link to="/puzzles" className="font-bold text-ember-400">
            Go to Puzzles
          </Link>
        }
      >
        Solve some puzzles first. A theme counts once you have tried at least five of its puzzles, then this tab picks the ones to work on.
      </EmptyState>
    );
  }
  if (state === 'none' || !rows) {
    return (
      <EmptyState icon={Icons.target('h-6 w-6')} title="No weak themes found">
        You have not missed any theme you have tried at least five times. Try theme training at a harder level.
      </EmptyState>
    );
  }
  const picked = weakThemes(rows);
  return (
    <Panel className="animate-rise space-y-4">
      <h2 className="text-lg font-extrabold">Your weakest themes</h2>
      <div className="flex flex-wrap gap-1.5">
        {picked.map((s) => (
          <Pill key={s.theme} className="bg-ember-500/15 text-ember-400">
            {themeLabel(s.theme)} · {Math.round(s.accuracy * 100)}%
          </Pill>
        ))}
      </div>
      <p className="text-sm text-ink-400">Puzzles from the themes you miss most, one theme at a time. Nothing here changes your rating.</p>
      <Button variant="primary" onClick={() => navigate('/train/weak')}>
        {Icons.target('h-4 w-4')} Start
      </Button>
    </Panel>
  );
}
