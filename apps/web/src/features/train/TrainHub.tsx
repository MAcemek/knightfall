import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { formatInterval, useReviewSummary } from '../../shared/progress/index.ts';
import { THEME_GROUPS, themeLabel } from '../../shared/themes.ts';
import { sfx } from '../../shared/fx/index.ts';
import { Button, Icons, PageHeader, Panel, Segmented } from '../../shared/ui.tsx';
import { reviewLine } from './mistakesLogic.ts';
import type { MasteryLevel, ThemeMastery } from './themeMastery.ts';
import { weakestThemes } from './workout.ts';
import { WorkoutCard } from './WorkoutCard.tsx';
import { useHubData } from './workoutData.ts';
import { DIFFICULTIES, MAX_THEMES, parseDifficulty, parseThemeParam, themeParam, toggleTheme, trainGroups, type Difficulty, type TrainGroup } from './trainLogic.ts';

const LAST_KEY = 'kf:train:last';

function readLast(): { themes: string[]; difficulty: Difficulty } {
  try {
    const raw = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null') as { themes?: unknown; difficulty?: unknown } | null;
    const themes = Array.isArray(raw?.themes) ? parseThemeParam(raw.themes.filter((t): t is string => typeof t === 'string').join('+')) : [];
    return { themes, difficulty: parseDifficulty(typeof raw?.difficulty === 'string' ? raw.difficulty : null) };
  } catch {
    return { themes: [], difficulty: 'normal' };
  }
}

/** How a theme is going: a shape and words, so it does not rest on colour. */
const MARKS: Record<MasteryLevel, { mark: string; text: string } | null> = {
  new: null,
  learning: { mark: '◔', text: 'learning' },
  good: { mark: '◑', text: 'good' },
  strong: { mark: '●', text: 'strong' },
};

function Chip({ theme, mastery, on, onClick }: { theme: string; mastery: ThemeMastery | undefined; on: boolean; onClick: () => void }) {
  const mark = mastery ? MARKS[mastery.level] : null;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-sm font-semibold max-lg:min-h-11 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400 ${on ? 'bg-ember-500 text-ink-950' : 'bg-ink-800 text-ink-200 hover:bg-ink-700'}`}
    >
      {themeLabel(theme)}
      {mark && (
        <>
          <span aria-hidden className="ml-1.5 opacity-70">
            {mark.mark}
          </span>
          <span className="sr-only">
            , {mark.text}, {mastery?.solvedPercent}% solved
          </span>
        </>
      )}
    </button>
  );
}

/** One training mode. The whole card is the button, so on a phone it is one tap and one short row. */
function HubCard({ icon, title, text, progress, onOpen }: { icon: (c?: string) => ReactNode; title: string; text: string; progress: string | undefined; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        sfx.click();
        onOpen();
      }}
      className="group flex w-full animate-rise items-center gap-3 rounded-2xl border border-ink-700/60 bg-ink-850 p-4 text-left shadow-xl shadow-black/20 transition-colors hover:border-ink-500 hover:bg-ink-800/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400"
    >
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ink-800 text-ember-400">{icon('h-6 w-6')}</div>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-extrabold leading-tight">{title}</h2>
        <p className="text-sm text-ink-400">{text}</p>
        <p className="mt-0.5 min-h-5 text-sm font-semibold text-ember-400">{progress}</p>
      </div>
      <span className="shrink-0 text-ink-400 transition-transform group-hover:translate-x-0.5 group-hover:text-ink-100">{Icons.chevRight('h-5 w-5')}</span>
    </button>
  );
}

/** /train — review queue status + theme picker. */
export function TrainHub() {
  const navigate = useNavigate();
  const summary = useReviewSummary();
  const data = useHubData();
  const todo = data?.todo ?? 0;
  const mastery = new Map(data?.mastery.map((m) => [m.theme, m]));
  const suggested = data ? weakestThemes(data.mastery).map((m) => m.theme) : [];
  const [selected, setSelected] = useState<string[]>(() => readLast().themes);
  const [difficulty, setDifficulty] = useState<Difficulty>(() => readLast().difficulty);

  useEffect(() => {
    try {
      localStorage.setItem(LAST_KEY, JSON.stringify({ themes: selected, difficulty }));
    } catch {
      /* ignore */
    }
  }, [selected, difficulty]);

  const guide = selected[0] ?? suggested[0] ?? 'fork';
  const startThemes = () => navigate(`/train/theme/${themeParam(selected)}?d=${difficulty}`);
  const due = summary?.due ?? 0;
  const line = reviewLine(summary, formatInterval(Math.max(60_000, (summary?.nextDueAt ?? Date.now()) - Date.now())));

  const groups: Record<TrainGroup, { title: string; body: ReactNode }> = {
    mistakes: {
      title: 'Fix my mistakes',
      body: (
        <>
          <Panel className="mb-3 flex animate-rise flex-wrap items-center justify-between gap-4">
            <button type="button" onClick={() => navigate('/train/mistakes')} className="flex min-w-[13rem] flex-1 items-center gap-3 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ink-800 text-ember-400">{Icons.layers('h-6 w-6')}</div>
              <div className="min-w-0">
                <h2 className="text-lg font-extrabold">My mistakes</h2>
                <p className="min-h-5 text-sm text-ink-400">{line}</p>
              </div>
            </button>
            {due ? (
              <Button variant="secondary" className="min-h-11" onClick={() => navigate('/train/review')}>
                {Icons.layers('h-4 w-4')} Review {due}
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => navigate('/train/mistakes')}>
                Open
              </Button>
            )}
          </Panel>
          <div className="grid gap-3 md:grid-cols-2">
            <HubCard icon={Icons.retry} title="Woodpecker" progress={data?.lines.woodpecker} text="One fixed set of puzzles, solved again and again, faster every time." onOpen={() => navigate('/train/woodpecker')} />
            <HubCard icon={Icons.lock} title="Blunder check" progress={data?.lines.blunder} text="Is the planned move safe? Look for checks, captures and threats first." onOpen={() => navigate('/train/blunder-check')} />
          </div>
        </>
      ),
    },
    learn: {
      title: 'Learn',
      body: (
        <>
          <div className="mb-3 grid gap-3 md:grid-cols-2">
            <HubCard icon={Icons.book} title="Openings" progress={data?.lines.openings} text="Learn the named lines move by move, then get tested on them." onOpen={() => navigate('/train/openings')} />
            <HubCard icon={Icons.trophy} title="Endgames" progress={data?.lines.endgames} text="Play key endings against perfect defence." onOpen={() => navigate('/train/endgames')} />
            <HubCard icon={Icons.eye} title="Board vision" progress={data?.lines.vision} text="Squares, attackers, knight routes and blindfold. Quick timed drills." onOpen={() => navigate('/train/vision')} />
          </div>
          <div className="animate-rise" style={{ animationDelay: '60ms' }}>
            <Panel className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold">Theme training</h2>
                <span className="font-mono text-sm text-ink-400">
                  {selected.length}/{MAX_THEMES} picked
                </span>
              </div>
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Suggested</h3>
                {/* The row is held while the data loads, so the list below does not jump. */}
                <div className="flex min-h-11 flex-wrap items-center gap-2">
                  {suggested.map((t) => (
                    <Chip key={t} theme={t} mastery={mastery.get(t)} on={selected.includes(t)} onClick={() => setSelected(toggleTheme(selected, t))} />
                  ))}
                  {data && !suggested.length && <p className="text-sm text-ink-400">Solve a few puzzles and your weakest themes show up here.</p>}
                </div>
              </section>
              {THEME_GROUPS.map((g) => (
                <section key={g.id}>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">{g.label}</h3>
                  <div className="flex flex-wrap gap-2">
                    {g.themes.map((t) => (
                      <Chip key={t} theme={t} mastery={mastery.get(t)} on={selected.includes(t)} onClick={() => setSelected(toggleTheme(selected, t))} />
                    ))}
                  </div>
                </section>
              ))}
              <Link to={`/train/themes/guide/${guide}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-ember-400 hover:text-ember-300">
                Theme guide: {themeLabel(guide)}
              </Link>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-700/60 pt-4">
                <div className="min-w-0 max-w-full">
                  <Segmented label="Difficulty" options={DIFFICULTIES} value={difficulty} onChange={setDifficulty} />
                </div>
                <Button variant="secondary" size="lg" className="max-lg:hidden" disabled={!selected.length} onClick={startThemes}>
                  {Icons.target('h-5 w-5')} Start training
                </Button>
              </div>
              {selected.length ? (
                // Phones: the theme list is long, so the Start button rides along at the bottom of the screen
                // instead of waiting below the last theme.
                <div className="sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-10 -mx-4 -mb-4 rounded-b-2xl bg-ink-850/95 px-4 pb-4 pt-3 backdrop-blur lg:hidden">
                  <Button variant="secondary" className="h-12 w-full text-lg" onClick={startThemes}>
                    {Icons.target('h-5 w-5')} Start training · {selected.length} {selected.length === 1 ? 'theme' : 'themes'}
                  </Button>
                </div>
              ) : (
                <p className="min-h-5 text-sm text-ink-400">Pick one to three themes. Puzzles that match any of them are served near your rating.</p>
              )}
            </Panel>
          </div>
        </>
      ),
    },
    club: {
      title: 'Club',
      body: (
        <HubCard
          icon={Icons.clipboard}
          title="Club assignments"
          text="Set puzzles for your club and see how everyone did."
          progress={data?.lines.assignments}
          onOpen={() => navigate('/train/assignments')}
        />
      ),
    },
  };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Train" subtitle="Sharpen one idea at a time. Nothing here changes your rating." icon={Icons.target('h-6 w-6')} />

      <WorkoutCard steps={data?.steps} />

      {trainGroups(todo).map((id) => (
        <section key={id} aria-labelledby={`train-${id}`} className="mb-6">
          <h2 id={`train-${id}`} className="mb-2 text-sm font-bold uppercase tracking-wider text-ink-400">
            {groups[id].title}
          </h2>
          {groups[id].body}
        </section>
      ))}
    </div>
  );
}
