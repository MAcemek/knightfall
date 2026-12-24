import { useEffect, useState } from 'react';
import { Button, Icons, Panel, Segmented } from '../../shared/ui.tsx';
import { GamePatterns } from './GamePatterns.tsx';
import { PatternDrill, PatternLinks } from './PatternDrill.tsx';
import { level, PATTERN_DAY, PATTERN_SETS, PATTERNS, type PatternLevel, type PatternSet, type PatternStats } from './patternLogic.ts';
import { useGameSnapshot, usePatternStats } from './patternStore.ts';
import { useLocalToday } from './todayStore.ts';

/** /coach/patterns: the pattern drill, the patterns of your own games and how well you know each one. */

const SETS = [
  { id: 'tactics', label: 'Tactics' },
  { id: 'mates', label: 'Checkmates' },
] as const;

const LEVELS: Record<PatternLevel, string> = { new: 'New', learning: 'Learning', known: 'Known' };

function YourPatterns({ set, stats }: { set: PatternSet; stats: PatternStats }) {
  const ids = PATTERN_SETS[set];
  const known = ids.filter((id) => level(stats.stats[id]) === 'known').length;
  return (
    <Panel>
      <h2 className="text-lg font-extrabold">Your patterns</h2>
      <p className="mb-3 text-sm text-ink-300">
        {known} of {ids.length} known
      </p>
      <div className="grid items-start gap-2 sm:grid-cols-2">
        {ids.map((id) => {
          const results = stats.stats[id] ?? '';
          const right = [...results].filter((c) => c === '1').length;
          return (
            <details key={id} className="rounded-xl bg-ink-800/70 px-3 py-1">
              <summary className="min-h-11 cursor-pointer py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400">
                <span className="font-semibold">{PATTERNS[id].label}</span>
                <span className="ml-2 text-xs font-semibold text-ink-400">{LEVELS[level(results)]}</span>
                <span className="mt-1 flex gap-1" role="img" aria-label={results ? `${right} of the last ${results.length} right` : 'Not asked yet'}>
                  {Array.from({ length: 10 }, (_, i) => (
                    <span key={i} className={`h-1.5 w-3 rounded-full ${results[i] === '1' ? 'bg-good-500' : results[i] === '0' ? 'bg-bad-500' : 'bg-ink-700'}`} />
                  ))}
                </span>
              </summary>
              <div className="space-y-1 pb-2 pt-1">
                <p className="text-sm text-ink-200">{PATTERNS[id].what}</p>
                <p className="text-sm text-ink-400">{PATTERNS[id].clue}</p>
                <PatternLinks id={id} />
              </div>
            </details>
          );
        })}
      </div>
    </Panel>
  );
}

export function PatternsPage({ onDrill }: { onDrill: (on: boolean) => void }) {
  const [set, setSet] = useState<PatternSet>('tactics');
  /** The number of the running round; 0 shows the intro. */
  const [run, setRun] = useState(0);
  const today = useLocalToday();
  const stats = usePatternStats();
  const snapshot = useGameSnapshot();
  const drilling = run > 0;

  useEffect(() => {
    onDrill(drilling);
    return () => onDrill(false);
  }, [drilling, onDrill]);

  if (drilling) {
    return <PatternDrill key={run} set={set} focus={snapshot?.focus?.theme ?? null} onAgain={() => setRun((n) => n + 1)} onExit={() => setRun(0)} />;
  }
  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <h2 className="text-lg font-extrabold">Spot the pattern</h2>
        <p className="text-sm text-ink-300">Name the tactic before you look for the move. That is the skill that shows up in real games.</p>
        <Segmented label="Patterns to practise" options={SETS} value={set} onChange={setSet} />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="lg" onClick={() => setRun(1)}>
            Start {Icons.next('h-5 w-5')}
          </Button>
          {stats && (
            <span className="text-sm font-semibold text-ink-300">
              Today {Math.min(PATTERN_DAY, stats.days[today] ?? 0)} of {PATTERN_DAY}
            </span>
          )}
        </div>
      </Panel>
      {snapshot && <GamePatterns patterns={snapshot.patterns} reviewed={snapshot.reviewed} />}
      {stats && <YourPatterns set={set} stats={stats} />}
    </div>
  );
}
