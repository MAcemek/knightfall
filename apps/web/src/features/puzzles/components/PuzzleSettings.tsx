import { sfx } from '../../../shared/fx/index.ts';
import { DIFFICULTIES, type Difficulty } from '../logic.ts';
import { Toggle } from './Controls.tsx';

export interface PuzzleSettingsProps {
  rated: boolean;
  /** A started rated puzzle: the switch waits for its result. */
  locked: boolean;
  difficulty: Difficulty;
  onRated: (on: boolean) => void;
  onDifficulty: (d: Difficulty) => void;
}

/** The Rated switch and the difficulty choice (side panel on a desktop, a sheet on a phone). */
export function PuzzleSettings({ rated, locked, difficulty, onRated, onDifficulty }: PuzzleSettingsProps) {
  return (
    <div className="space-y-3">
      <div>
        <div className="flex justify-between">
          <Toggle checked={rated} onChange={onRated} label="Rated" disabled={locked} />
        </div>
        <p className="text-xs text-ink-400">{rated ? 'Your puzzle rating changes with each puzzle.' : 'Your puzzle rating will not change.'}</p>
        {locked && <p className="mt-1 text-xs text-ember-400">Finish this puzzle to switch.</p>}
      </div>
      <div>
        <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-ink-400">Difficulty</div>
        <div role="radiogroup" aria-label="Difficulty" className="grid grid-cols-5 gap-1 rounded-xl bg-ink-900 p-1">
          {DIFFICULTIES.map((d) => (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={d.id === difficulty}
              onClick={() => {
                if (d.id === difficulty) return;
                sfx.click();
                onDifficulty(d.id);
              }}
              className={`min-h-11 min-w-0 rounded-lg text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-ember-400 ${d.id === difficulty ? 'bg-ink-700 text-ember-400 shadow' : 'text-ink-400 hover:text-ink-100'}`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
