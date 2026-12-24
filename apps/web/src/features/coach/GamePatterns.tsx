import { Link } from 'react-router-dom';
import { Panel } from '../../shared/ui.tsx';
import { MIN_INSIGHT_GAMES, motifSummary } from '../analysis/insights/insightsLogic.ts';
import type { GamePattern } from './patternLogic.ts';

/** "Patterns in your games": the mistakes made most often, on Today and on the Patterns page. */

const linkClass = 'inline-flex min-h-11 items-center text-sm font-semibold text-ember-400 hover:text-ember-300';

export function GamePatterns({ patterns, reviewed }: { patterns: readonly GamePattern[]; reviewed: number }) {
  if (reviewed < MIN_INSIGHT_GAMES) {
    return (
      <p className="text-sm text-ink-300">
        <Link to="/analysis" className={linkClass}>
          Review {MIN_INSIGHT_GAMES} games and the mistakes you repeat show here the next day.
        </Link>
      </p>
    );
  }
  if (!patterns.length) return null;
  return (
    <Panel>
      <h2 className="mb-2 text-lg font-extrabold">Patterns in your games</h2>
      <ul className="space-y-2">
        {patterns.map((x) => (
          <li key={x.label} className="rounded-xl bg-ink-800/70 px-3 py-2">
            <p className="font-semibold leading-snug">
              {x.label}: {motifSummary(x.count, x.games)}
            </p>
            <div className="flex flex-wrap gap-x-4">
              <Link to={x.href} className={linkClass}>
                See the last one
              </Link>
              <Link to={x.practise} className={linkClass}>
                Practise
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
