import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { saveGames, useAnalysisPrefs } from '../../shared/analysis/index.ts';
import { db } from '../../shared/db.ts';
import { fetchChesscomUserGames, fetchLichessUserGames } from '../../shared/importers/index.ts';
import { toast } from '../../shared/toast.tsx';
import { Button } from '../../shared/ui.tsx';
import type { Outcome } from '../analysis/import/importLogic.ts';
import { addDismissed, feedIsDue, FETCH_MAX, headline, newGameRows, parseDismissed, parseFeed, pickNew, MAX_ROWS, type Feed } from './newGamesLogic.ts';

/**
 * Home: "New games to review". Looks at the player's saved Lichess / chess.com username (at most once every 3 hours,
 * only online, never blocking the page, silent on failure) and lists up to three games that are not stored yet.
 * Everything it remembers lives in localStorage, so backups and the database are untouched.
 */

type Site = 'lichess' | 'chesscom';
const SITES: readonly Site[] = ['lichess', 'chesscom'];
const FEED_KEY: Record<Site, string> = { lichess: 'kf:newgames:lichess', chesscom: 'kf:newgames:chesscom' };
const DISMISSED_KEY = 'kf:newgames:dismissed';

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode or full: the card just looks again next time */
  }
}

type Feeds = Record<Site, Feed | null>;
const readFeed = (site: Site) => parseFeed(safeGet(FEED_KEY[site]));

const BADGE: Record<Outcome, { label: string; cls: string }> = {
  win: { label: 'Win', cls: 'bg-good-500/20 text-good-400' },
  loss: { label: 'Loss', cls: 'bg-bad-500/20 text-bad-400' },
  draw: { label: 'Draw', cls: 'bg-sky-500/20 text-sky-400' },
  unknown: { label: '\u2014', cls: 'bg-ink-700 text-ink-300' },
};

export function NewGamesCard() {
  const navigate = useNavigate();
  const prefs = useAnalysisPrefs();
  const [feeds, setFeeds] = useState<Feeds>(() => ({ lichess: readFeed('lichess'), chesscom: readFeed('chesscom') }));
  const [dismissed, setDismissed] = useState(() => parseDismissed(safeGet(DISMISSED_KEY)));
  const [opening, setOpening] = useState<string | null>(null);
  const storedKeys = useLiveQuery(async () => new Set((await db.games.toCollection().primaryKeys()) as string[]), []);

  const users: Record<Site, string> = { lichess: prefs?.lichessUser ?? '', chesscom: prefs?.chesscomUser ?? '' };
  const ready = !!prefs;

  useEffect(() => {
    if (!ready) return;
    const ctl = new AbortController();
    void (async () => {
      for (const site of SITES) {
        const user = users[site];
        const before = readFeed(site);
        if (!user || !navigator.onLine || !feedIsDue(before, user, Date.now())) continue;
        let games: Feed['games'] = before && before.user.toLowerCase() === user.toLowerCase() ? before.games : [];
        try {
          const opts = { max: FETCH_MAX, signal: ctl.signal };
          games = site === 'lichess' ? await fetchLichessUserGames(user, opts) : await fetchChesscomUserGames(user, opts);
        } catch {
          if (ctl.signal.aborted) return;
          /* silent: the last list stays, and the next look is in three hours */
        }
        const feed: Feed = { user, at: Date.now(), games };
        safeSet(FEED_KEY[site], JSON.stringify(feed));
        if (!ctl.signal.aborted) setFeeds((f) => ({ ...f, [site]: feed }));
      }
    })();
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, users.lichess, users.chesscom]);

  const fresh = useMemo(() => {
    if (!storedKeys) return [];
    const mine = SITES.flatMap((s) => (feeds[s] && users[s] && feeds[s]!.user.toLowerCase() === users[s].toLowerCase() ? [feeds[s]!] : []));
    return pickNew(mine, storedKeys, dismissed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feeds, storedKeys, dismissed, users.lichess, users.chesscom]);

  if (!fresh.length) return null;
  const shown = fresh.slice(0, MAX_ROWS);
  const rows = newGameRows(fresh, Date.now());

  const hide = () => {
    const next = addDismissed(dismissed, shown.map((g) => g.key));
    safeSet(DISMISSED_KEY, JSON.stringify(next));
    setDismissed(next);
  };
  const review = async (key: string) => {
    const game = shown.find((g) => g.key === key);
    if (!game || opening) return;
    setOpening(key);
    try {
      // Stored exactly like a game picked on the import page.
      await saveGames([game]);
      navigate(`/analysis/${key}`);
    } catch {
      toast({ title: 'Could not open the game', body: 'Please try again.', icon: 'x', tone: 'ember' });
      setOpening(null);
    }
  };

  return (
    <section className="mb-6 animate-rise rounded-2xl border border-ink-700/60 bg-ink-850 p-3 sm:p-4" aria-label="New games to review" data-testid="new-games-card">
      <div className="mb-2 flex min-h-9 items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-bold uppercase tracking-[0.15em] text-ember-400">New games to review</h2>
          <p className="text-xs text-ink-400">{headline(fresh.length)}</p>
        </div>
        <Link to={`/analysis?site=${shown[0].source}`} className="inline-flex h-9 shrink-0 items-center rounded-lg px-2 text-sm font-bold text-ink-200 hover:bg-ink-800 focus-visible:outline-2 focus-visible:outline-ember-400">
          See all
        </Link>
        <button type="button" onClick={hide} className="inline-flex h-9 shrink-0 items-center rounded-lg px-2 text-sm font-bold text-ink-400 hover:bg-ink-800 hover:text-ink-200 focus-visible:outline-2 focus-visible:outline-ember-400">
          Hide
        </button>
      </div>
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2 rounded-xl bg-ink-800/70 py-1 pl-2 pr-1">
            <span className={`inline-flex h-7 w-12 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold uppercase tracking-wide ${BADGE[r.outcome].cls}`}>{BADGE[r.outcome].label}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-ink-100">{r.opponent}</span>
              <span className="block truncate text-xs text-ink-400">{r.meta}</span>
            </span>
            <Button size="sm" variant="good" disabled={opening !== null} onClick={() => void review(r.key)} aria-label={`Review the game against ${r.opponent}`}>
              Review
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
