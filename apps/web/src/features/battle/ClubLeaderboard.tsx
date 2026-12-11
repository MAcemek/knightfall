import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../shared/db.ts';
import { useProfile } from '../../shared/profile.ts';
import { clubLeaderboard, weekStart } from './clubLogic.ts';

const TOP = 10;
// Rank, name, wins, solved, races on a phone; best race and average place from sm up.
const COLS = 'grid-cols-[1.5rem_minmax(0,1fr)_1.75rem_2.75rem_2.25rem] sm:grid-cols-[1.5rem_minmax(0,1fr)_1.75rem_2.75rem_2.25rem_2.25rem_2.5rem]';

/** "This week" table of the club races played on this device: top 10, my own row highlighted (and added below when I am further down). */
export function ClubLeaderboard() {
  const profile = useProfile();
  const me = profile?.name.trim().toLowerCase();
  // "This week" is fixed when the table opens.
  const now = useMemo(() => Date.now(), []);
  const races = useLiveQuery(() => db.battles.where('at').aboveOrEqual(weekStart(now)).toArray(), [now]);
  const rows = useMemo(() => clubLeaderboard(races ?? [], now), [races, now]);
  const mine = me ? rows.findIndex((r) => r.name.toLowerCase() === me) : -1;
  const shown = rows.slice(0, TOP).map((r, i) => ({ r, rank: i + 1 }));
  if (mine >= TOP) shown.push({ r: rows[mine]!, rank: mine + 1 });

  return (
    <section data-testid="club-leaderboard">
      <h2 className="text-sm font-bold uppercase tracking-wider text-ink-400">This week</h2>
      {races === undefined ? (
        <div className="mt-3 h-20 animate-pulse rounded-xl bg-ink-800/60" />
      ) : rows.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-ink-700 px-4 py-5 text-center text-sm text-ink-400">Play a club race to start this week&apos;s table.</div>
      ) : (
        <div className="mt-2 text-sm">
          <div className={`grid items-center gap-x-2 px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-ink-500 ${COLS}`}>
            <span>#</span>
            <span>Player</span>
            <span className="text-right" title="Races won">W</span>
            <span className="text-right" title="Puzzles solved">Solved</span>
            <span className="text-right" title="Races played">Races</span>
            <span className="text-right max-sm:hidden" title="Most puzzles in one race">Best</span>
            <span className="text-right max-sm:hidden" title="Average place">Avg</span>
          </div>
          <ol className="space-y-1">
            {shown.map(({ r, rank }) => (
              <li
                key={r.name.toLowerCase()}
                className={`grid items-center gap-x-2 rounded-xl px-2 py-2 ${COLS} ${r.name.toLowerCase() === me ? 'bg-ember-500/15 ring-1 ring-ember-500/40' : 'bg-ink-800/60'}`}
              >
                <span className="font-mono font-bold text-ink-400">{rank}</span>
                <span className="truncate font-semibold">{r.name}</span>
                <span className="text-right font-mono font-bold text-good-400">{r.wins}</span>
                <span className="text-right font-mono font-bold">{r.solved}</span>
                <span className="text-right font-mono text-ink-300">{r.races}</span>
                <span className="text-right font-mono text-ink-300 max-sm:hidden">{r.bestRace}</span>
                <span className="text-right font-mono text-ink-300 max-sm:hidden">{r.avgPlace.toFixed(1)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="mt-2 text-xs text-ink-400">From the club races played on this device.</p>
    </section>
  );
}
