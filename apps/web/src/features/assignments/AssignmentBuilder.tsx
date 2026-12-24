import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import type { Puzzle } from '@knightfall/core';
import { isGamePuzzleId } from '../../shared/analysis/gamePuzzleLogic.ts';
import { db } from '../../shared/db.ts';
import { themedPuzzleNear } from '../../shared/puzzleSource.ts';
import { sortThemes, THEME_GROUPS, themeLabel } from '../../shared/themes.ts';
import { Button, Icons, PageHeader, Panel, Segmented } from '../../shared/ui.tsx';
import { MAX_LINK_CHARS, MAX_PUZZLES, NAME_MAX, TEMPLATES, TITLE_MAX, decodeAssignment, encodeAssignment, newAssignmentId } from './assignLogic.ts';
import { getPlayerName, saveAssignment, setPlayerName } from './store.ts';

type Tab = 'theme' | 'games' | 'mine';
const TABS = [
  { id: 'theme', label: 'By theme' },
  { id: 'games', label: 'From my games' },
  { id: 'mine', label: 'My puzzles' },
] as const;
const LEVELS = [
  { id: '700', label: 'Beginner' },
  { id: '1100', label: 'Club' },
  { id: '1500', label: 'Strong' },
  { id: '1900', label: 'Expert' },
] as const;
type Level = (typeof LEVELS)[number]['id'];
const COUNTS = [
  { id: '5', label: '5' },
  { id: '10', label: '10' },
  { id: '15', label: '15' },
  { id: '20', label: '20' },
] as const;
type Count = (typeof COUNTS)[number]['id'];

const field = 'h-11 w-full rounded-xl border border-ink-700 bg-ink-900 px-3 text-ink-100 outline-none focus:border-ember-500';

const plain = (p: Puzzle): Puzzle => ({
  id: p.id,
  fen: p.fen,
  moves: p.moves,
  opponentFirst: p.opponentFirst,
  rating: p.rating,
  themes: p.themes,
  source: p.source,
  title: p.title,
});
const label = (p: Puzzle) => p.title || sortThemes(p.themes).slice(0, 2).map(themeLabel).join(', ') || 'Puzzle';

/** /train/assignments/new: pick puzzles, name the set, get a link. */
export function AssignmentBuilder() {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<Puzzle[]>([]);
  const [tab, setTab] = useState<Tab>('theme');
  const [themes, setThemes] = useState<string[]>([]);
  const [level, setLevel] = useState<Level>('1100');
  const [count, setCount] = useState<Count>('10');
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const customs = useLiveQuery(() => db.customPuzzles.orderBy('createdAt').reverse().toArray(), []);

  useEffect(() => {
    let live = true;
    void getPlayerName().then((n) => live && setName((cur) => cur || n.slice(0, NAME_MAX)));
    return () => {
      live = false;
    };
  }, []);

  const has = (id: string) => picked.some((p) => p.id === id);
  const room = MAX_PUZZLES - picked.length;

  const addByTheme = async () => {
    if (busy || !themes.length || room <= 0) return;
    setBusy(true);
    setNote(null);
    try {
      const want = Math.min(Number(count), room);
      const seen = new Set(picked.map((p) => p.id));
      const found: Puzzle[] = [];
      for (let i = 0; i < want; i++) {
        const p = await themedPuzzleNear(Number(level), themes, seen);
        if (!p || seen.has(p.id)) continue;
        seen.add(p.id);
        found.push(plain(p));
      }
      setPicked((cur) => [...cur, ...found]);
      setNote(found.length < want ? `Found ${found.length}` : null);
    } finally {
      setBusy(false);
    }
  };

  const toggleCustom = (p: Puzzle) => {
    if (has(p.id)) setPicked((cur) => cur.filter((x) => x.id !== p.id));
    else if (room > 0) setPicked((cur) => [...cur, plain(p)]);
  };
  const move = (i: number, d: -1 | 1) =>
    setPicked((cur) => {
      const j = i + d;
      if (j < 0 || j >= cur.length) return cur;
      const next = [...cur];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const create = async () => {
    const t = title.trim();
    if (busy || !t || !picked.length) return;
    setBusy(true);
    setError(null);
    try {
      const by = name.trim().slice(0, NAME_MAX);
      const id = newAssignmentId();
      const createdAt = Date.now();
      const link = await encodeAssignment({ id, title: t, by, createdAt, puzzles: picked });
      const back = link.length > MAX_LINK_CHARS ? null : await decodeAssignment(link);
      if (!back) return setError('That is too many puzzles for one link. Remove a few and try again.');
      if (!back.ok) return setError('One of the puzzles could not be shared. Remove custom puzzles you are unsure about and try again.');
      await saveAssignment({ ...back.a, role: 'owner', results: [] });
      // The backup accepts a saved name of 2 to 20 characters.
      if (by.length >= 2) await setPlayerName(by.slice(0, 20));
      navigate(`/train/assignments/${id}`);
    } catch {
      setError(
        typeof CompressionStream === 'undefined'
          ? 'This browser is too old to make assignment links. Update your phone (iOS 16.4 or newer) or Chrome and try again.'
          : 'Could not make the link. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const list = (customs ?? []).filter((p) => (tab === 'games' ? isGamePuzzleId(p.id) : !isGamePuzzleId(p.id)));

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader
        title="New assignment"
        subtitle="Pick the puzzles, then share the link"
        icon={Icons.pencil('h-6 w-6')}
        right={
          <Link to="/train/assignments" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-400 transition-colors hover:text-ink-100">
            Cancel
          </Link>
        }
      />

      <Panel className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink-300">Title</span>
          <input value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="Forks, week 3" className={field} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink-300">Your name</span>
          <input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} className={field} />
        </label>
      </Panel>

      <Panel className="space-y-2">
        <h2 className="text-sm font-semibold text-ink-300">Start from a template</h2>
        <div className="flex flex-wrap gap-2">
          {TEMPLATES.map((t) => (
            <Button
              key={t.title}
              variant="secondary"
              size="sm"
              className="min-h-11"
              onClick={() => {
                setTitle(t.title);
                setTab('theme');
                setThemes([...t.themes]);
                setLevel(t.level);
                setCount(t.count);
                setNote(null);
              }}
            >
              {t.title}
            </Button>
          ))}
        </div>
        <p className="text-xs text-ink-400">A template fills in the form. Then press Add puzzles.</p>
      </Panel>

      <Panel className="space-y-4">
        <Segmented label="Where the puzzles come from" options={TABS} value={tab} onChange={setTab} />
        {tab === 'theme' ? (
          <div className="space-y-4">
            {THEME_GROUPS.map((g) => (
              <section key={g.id}>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">{g.label}</h3>
                <div className="flex flex-wrap gap-2">
                  {g.themes.map((t) => {
                    const on = themes.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setThemes((cur) => (on ? cur.filter((x) => x !== t) : [...cur, t]))}
                        className={`rounded-full px-3 py-1.5 text-sm font-semibold transition-colors max-lg:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400 ${on ? 'bg-ember-500 text-ink-950' : 'bg-ink-800 text-ink-200 hover:bg-ink-700'}`}
                      >
                        {themeLabel(t)}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
            <div className="flex flex-wrap items-center gap-3 border-t border-ink-700/60 pt-4">
              <Segmented label="Level" options={LEVELS} value={level} onChange={setLevel} />
              <Segmented label="How many" options={COUNTS} value={count} onChange={setCount} />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" disabled={busy || !themes.length || room <= 0} onClick={() => void addByTheme()}>
                {Icons.layers('h-4 w-4')} Add puzzles
              </Button>
              {note && <span className="text-sm text-ink-400">{note}</span>}
            </div>
          </div>
        ) : customs && !list.length ? (
          <p className="text-sm text-ink-400">{tab === 'games' ? 'No puzzles from your games yet. Analyse a game first.' : 'You have not made any puzzles yet.'}</p>
        ) : (
          <ul className="max-h-96 divide-y divide-ink-700/60 overflow-y-auto">
            {list.map((p) => (
              <li key={p.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2">
                  <input type="checkbox" checked={has(p.id)} disabled={!has(p.id) && room <= 0} onChange={() => toggleCustom(p)} className="h-5 w-5 accent-ember-500" />
                  <span className="min-w-0 flex-1 truncate font-semibold">{label(p)}</span>
                  <span className="font-mono text-sm text-ink-400">{p.rating}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="space-y-3">
        <h2 className="text-lg font-extrabold">
          Selected ({picked.length}/{MAX_PUZZLES})
        </h2>
        {!picked.length ? (
          <p className="text-sm text-ink-400">Nothing yet.</p>
        ) : (
          <ol className="divide-y divide-ink-700/60">
            {picked.map((p, i) => (
              <li key={p.id} className="flex items-center gap-2 py-1.5">
                <span className="w-6 shrink-0 font-mono text-sm text-ink-400">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{label(p)}</span>
                <span className="font-mono text-sm text-ink-400">{p.rating}</span>
                <Button variant="ghost" size="sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                  {Icons.chevLeft('h-4 w-4 rotate-90')}
                </Button>
                <Button variant="ghost" size="sm" aria-label="Move down" disabled={i === picked.length - 1} onClick={() => move(i, 1)}>
                  {Icons.chevRight('h-4 w-4 rotate-90')}
                </Button>
                <Button variant="ghost" size="sm" aria-label="Remove" onClick={() => setPicked((cur) => cur.filter((x) => x.id !== p.id))}>
                  {Icons.x('h-4 w-4')}
                </Button>
              </li>
            ))}
          </ol>
        )}
        {error && <p className="font-semibold text-bad-400">{error}</p>}
        <Button variant="primary" size="lg" className="w-full" disabled={busy || !title.trim() || !picked.length} onClick={() => void create()}>
          {Icons.share('h-5 w-5')} Create link
        </Button>
      </Panel>
    </div>
  );
}
