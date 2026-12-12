import { useLiveQuery } from 'dexie-react-hooks';
import { GAME_PUZZLE_PREFIX } from '@knightfall/core';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { db } from '../../shared/db.ts';
import { formatInterval, useReviewSummary } from '../../shared/progress/index.ts';
import { Button, Icons, PageHeader, Panel, Segmented } from '../../shared/ui.tsx';
import { GamesTab } from './GamesTab.tsx';
import { HowItFills } from './HowItFills.tsx';
import { MISTAKES_TABS, parseMistakesTab, pickMistakesTab, reviewLine, type MistakesTab } from './mistakesLogic.ts';
import { WeakTab } from './WeakTab.tsx';

const TAB_KEY = 'kf:train:mistakes-tab';

function readSavedTab(): string | null {
  try {
    return localStorage.getItem(TAB_KEY);
  } catch {
    return null;
  }
}

/** The "Due" tab: the spaced-repetition queue and the button into it. */
function DueTab() {
  const navigate = useNavigate();
  const summary = useReviewSummary();
  const due = summary?.due ?? 0;
  const wait = formatInterval(Math.max(60_000, (summary?.nextDueAt ?? Date.now()) - Date.now()));
  if (summary?.total === 0) return <HowItFills />;
  return (
    <Panel className="animate-rise space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-extrabold">Review queue</h2>
        <span className="font-mono text-sm text-ink-400">
          {due} due · {summary?.total ?? 0} in rotation
        </span>
      </div>
      <p className="min-h-5 text-sm text-ink-400">{reviewLine(summary, wait)}</p>
      <Button variant={due ? 'primary' : 'secondary'} disabled={!due} onClick={() => navigate('/train/review')}>
        {Icons.layers('h-4 w-4')} {due ? `Review ${due}` : 'Nothing due'}
      </Button>
    </Panel>
  );
}

/** /train/mistakes: everything you got wrong, in one place. Tabs: Due (spaced review), From my games, Weak themes. */
export function MistakesPage() {
  const [params, setParams] = useSearchParams();
  const summary = useReviewSummary();
  const gamePuzzles = useLiveQuery(async () => (await db.customPuzzles.where('id').startsWith(GAME_PUZZLE_PREFIX).primaryKeys()).length, []);
  // The default needs both counts, so wait for them unless the address or the saved choice already names a tab.
  const named = parseMistakesTab(params.get('tab')) ?? parseMistakesTab(readSavedTab());
  const ready = named !== null || (summary !== undefined && gamePuzzles !== undefined);
  const tab: MistakesTab | null = ready ? pickMistakesTab({ param: params.get('tab'), saved: readSavedTab(), due: summary?.due ?? 0, gamePuzzles: gamePuzzles ?? 0 }) : null;

  const choose = (t: MistakesTab) => {
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* private mode: the choice lasts for this visit only */
    }
    setParams({ tab: t }, { replace: true });
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="My mistakes" subtitle="Puzzles from what you missed, your games and your weak themes. Nothing here changes your rating." icon={Icons.layers('h-6 w-6')} />
      {tab && (
        <div className="mb-4 max-lg:overflow-x-auto">
          <Segmented label="My mistakes" options={MISTAKES_TABS} value={tab} onChange={choose} />
        </div>
      )}
      {tab === 'due' && <DueTab />}
      {tab === 'games' && <GamesTab />}
      {tab === 'weak' && <WeakTab />}
    </div>
  );
}
