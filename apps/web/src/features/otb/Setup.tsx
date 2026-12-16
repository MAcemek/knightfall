import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Icons, PageHeader, Panel } from '../../shared/ui.tsx';
import { formatClock } from '../play/playLogic.ts';
import { clockSpeed, CUSTOM_CLOCK, customClock, DEFAULT_OTB_CLOCK, OTB_CLOCKS, type OtbClock } from './otbLogic.ts';
import type { OtbGameApi } from './useOtbGame.ts';

const CLOCK_CHOICES = [...OTB_CLOCKS.map((c) => ({ id: c.id, label: c.label })), { id: 'custom', label: 'Custom' }];

const FIELD =
  'h-11 w-full min-w-0 rounded-xl border border-ink-700 bg-ink-900 px-3 text-center font-mono font-bold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400';

const BOARDS = [
  { id: 'turns', label: 'Turns each move', flip: true },
  { id: 'still', label: 'Stays put', flip: false },
] as const;

/** A row of buttons where exactly one is on. Wraps, so it fits a 320 pixel screen. */
function Choice<T extends string>({ label, options, value, onChange, cols }: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  cols: string;
}) {
  return (
    <div role="group" aria-label={label} className={`grid gap-2 ${cols}`}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === value}
          onClick={() => onChange(o.id)}
          className={`min-h-11 rounded-xl px-2 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400 ${o.id === value ? 'bg-ink-700 text-ember-400 shadow' : 'bg-ink-900 text-ink-400 hover:text-ink-100'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Pick a clock and how the board behaves, or continue the saved game. */
export function Setup({ api }: { api: OtbGameApi }) {
  const [clockId, setClockId] = useState<string>(DEFAULT_OTB_CLOCK);
  const [boardId, setBoardId] = useState<(typeof BOARDS)[number]['id']>('turns');
  const saved = api.saved;
  const [minutes, setMinutes] = useState('5');
  const [increment, setIncrement] = useState('3');
  const id = useId();
  const custom = clockId === 'custom' ? customClock(minutes, increment) : null;
  const clock: OtbClock | null = custom
    ? ('clock' in custom ? custom.clock : null)
    : (OTB_CLOCKS.find((c) => c.id === clockId) ?? OTB_CLOCKS[0]).clock;
  const error = custom && 'error' in custom ? custom.error : null;
  const board = BOARDS.find((b) => b.id === boardId) ?? BOARDS[0];

  const start = () => {
    if (error) return;
    if (saved && !window.confirm('Starting a new game replaces the game you have saved. Start anyway?')) return;
    api.start({ clock, flip: board.flip });
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Over the board"
        subtitle="Two players, one device"
        icon={Icons.swords('h-6 w-6')}
        right={
          <Link to="/train" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-400 transition hover:text-ink-100">
            ← Train
          </Link>
        }
      />

      {saved && (
        <Panel className="mb-4 animate-rise">
          <h2 className="text-lg font-extrabold">Continue your game</h2>
          <p className="mt-0.5 text-sm text-ink-400">
            {saved.clock ? `${Math.round(saved.clock.base / 60000)} + ${Math.round(saved.clock.inc / 1000)}` : 'No clock'}.{' '}
            {saved.moves.length} {saved.moves.length === 1 ? 'move' : 'moves'} played.
            {saved.clock && ` White ${formatClock(saved.clocks.w)}, Black ${formatClock(saved.clocks.b)}.`}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" onClick={api.continueSaved}>
              Continue
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                if (window.confirm('Discard the saved game? It will not be stored.')) api.discardSaved();
              }}
            >
              Discard
            </Button>
          </div>
        </Panel>
      )}

      <Panel className="animate-rise space-y-4">
        <div>
          <span className="text-sm font-semibold text-ink-300">
            Clock
          </span>
          <div className="mt-2">
            <Choice
              label="Clock"
              cols="grid-cols-3"
              options={CLOCK_CHOICES}
              value={clockId}
              onChange={setClockId}
            />
          </div>
          {clockId === 'custom' && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor={`${id}-min`} className="mb-1 block text-xs font-semibold uppercase tracking-wider text-ink-400">
                  Minutes each
                </label>
                <input
                  id={`${id}-min`}
                  type="number"
                  inputMode="numeric"
                  min={CUSTOM_CLOCK.minMinutes}
                  max={CUSTOM_CLOCK.maxMinutes}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  aria-invalid={error?.startsWith('Minutes') || undefined}
                  aria-describedby={`${id}-hint`}
                  className={FIELD}
                />
              </div>
              <div className="min-w-0">
                <label htmlFor={`${id}-inc`} className="mb-1 block text-xs font-semibold uppercase tracking-wider text-ink-400">
                  Seconds per move
                </label>
                <input
                  id={`${id}-inc`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={CUSTOM_CLOCK.maxIncrement}
                  value={increment}
                  onChange={(e) => setIncrement(e.target.value)}
                  aria-invalid={error?.startsWith('Seconds') || undefined}
                  aria-describedby={`${id}-hint`}
                  className={FIELD}
                />
              </div>
            </div>
          )}
          <p id={`${id}-hint`} className={`mt-1 text-xs ${error ? 'font-semibold text-bad-400' : 'text-ink-500'}`} role={error ? 'alert' : undefined}>
            {error ??
              (clock
                ? `${clockSpeed(clock)}: ${clock.base / 60000} min each, ${clock.inc / 1000} s added after each move. White's clock starts after White's first move.`
                : 'No time limit. Take as long as you like.')}
          </p>
        </div>

        <div>
          <span className="text-sm font-semibold text-ink-300">Board</span>
          <div className="mt-2">
            <Choice label="Board" cols="grid-cols-2" options={BOARDS} value={boardId} onChange={setBoardId} />
          </div>
          <p className="mt-1 text-xs text-ink-500">
            {board.flip
              ? 'The board turns to the player to move. Pass the phone after each move.'
              : 'The phone lies flat between you. The top player\'s pieces and clock are turned to face them across the table.'}
          </p>
        </div>

        <Button variant="primary" size="lg" className="w-full" onClick={start} disabled={!!error}>
          Start
        </Button>
      </Panel>
    </div>
  );
}
