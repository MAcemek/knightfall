import { useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Icons, PageHeader, Panel } from '../../shared/ui.tsx';
import { formatClock } from '../../features/play/playLogic.ts';
import { CLOCK_KINDS, clockSpeedName, describeClock } from '../clocks/clockLogic.ts';
import { variantParam } from '../game/trapDoorLogic.ts';
import { VARIANTS } from '../rules/index.ts';
import { Choice } from '../ui/Choice.tsx';
import { VariantPicker } from '../ui/VariantPicker.tsx';
import { NAME_MAX } from './otbLogic.ts';
import {
  addStageRow,
  clockFromForm,
  CUSTOM_PRESET,
  INCREMENT_PRESETS,
  LIMITS,
  namesFromForm,
  removeStageRow,
  setStageRow,
  SETUP_CLOCK_OPTIONS,
  type BoardMode,
  type ClockForm,
  type OtbPrefs,
} from './otbSetup.ts';
import type { OtbGameApi } from './useOtbGame.ts';

const FIELD =
  'h-11 w-full min-w-0 rounded-xl border border-ink-700 bg-ink-900 px-3 text-center font-mono font-bold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400';

const NAME_FIELD =
  'h-11 w-full min-w-0 rounded-xl border border-ink-700 bg-ink-900 px-3 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400';

const LABEL = 'mb-1 block text-xs font-semibold uppercase tracking-wider text-ink-400';

const BOARDS: readonly { id: BoardMode; label: string }[] = [
  { id: 'turns', label: 'Turns each move' },
  { id: 'still', label: 'Stays put' },
  { id: 'pieces', label: 'Pieces turn' },
];

const PRESET_CHOICES = [...INCREMENT_PRESETS.map((p) => ({ id: p.id, label: p.label })), { id: CUSTOM_PRESET, label: 'Custom' }];

function NumberField({ label, value, onChange, max, min = 0, bad, describedBy }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  min?: number;
  max: number;
  bad: boolean;
  describedBy: string;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={bad || undefined}
        aria-describedby={describedBy}
        className={FIELD}
      />
    </div>
  );
}

/** Pick a variant, a clock, how the board behaves and the names, or continue the saved game. */
export function Setup({ api }: { api: OtbGameApi }) {
  const [params] = useSearchParams();
  const [prefs, setPrefs] = useState<OtbPrefs>(() => {
    const asked = variantParam(params.get('variant'));
    return asked ? { ...api.prefs, variant: asked } : api.prefs;
  });
  const saved = api.saved;
  const hintId = useId();
  const { variant, kind, form, board, names } = prefs;
  const made = clockFromForm(kind, form);
  const error = 'error' in made ? made.error : null;
  const spec = 'spec' in made ? made.spec : null;
  const boardInfo = BOARDS.find((b) => b.id === board) ?? BOARDS[0];

  const setForm = (patch: Partial<ClockForm>) => setPrefs((p) => ({ ...p, form: { ...p.form, ...patch } }));
  const setFormWith = (f: (c: ClockForm) => ClockForm) => setPrefs((p) => ({ ...p, form: f(p.form) }));
  const bad = (prefix: string) => !!error && error.startsWith(prefix);
  const field = (label: string, key: Exclude<keyof ClockForm, 'stageRows'>, prefix: string, max: number, min = 0) => (
    <NumberField label={label} value={form[key]} onChange={(v) => setForm({ [key]: v })} min={min} max={max} bad={bad(prefix)} describedBy={hintId} />
  );
  const minutes = (label: string, key: Exclude<keyof ClockForm, 'stageRows'>, prefix: string) => field(label, key, prefix, LIMITS.maxMinutes, LIMITS.minMinutes);
  const seconds = (label: string, key: Exclude<keyof ClockForm, 'stageRows'>, prefix: string) => field(label, key, prefix, LIMITS.maxSeconds);

  const start = () => {
    if (error) return;
    if (saved && !window.confirm('Starting a new game replaces the game you have saved. Start anyway?')) return;
    api.savePrefs(prefs);
    api.start({ variant, clock: spec, flip: board === 'turns', turnPieces: board === 'pieces', names: namesFromForm(names) });
  };

  const hint = CLOCK_KINDS.find((k) => k.kind === kind)?.hint;
  const savedVariant = saved ? (VARIANTS.find((v) => v.key === saved.variant)?.name ?? 'Standard') : '';

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Over the board"
        subtitle="Two players, one device"
        icon={Icons.users('h-6 w-6')}
        right={
          <Link to="/legacy" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-400 transition hover:text-ink-100">
            ← Play offline
          </Link>
        }
      />

      {saved && (
        <Panel className="mb-4 animate-rise">
          <h2 className="text-lg font-extrabold">Continue your game</h2>
          <p className="mt-0.5 text-sm text-ink-400">
            {savedVariant}, {saved.clock ? describeClock(saved.clock) : 'no clock'}. {saved.moves.length} {saved.moves.length === 1 ? 'move' : 'moves'} played.
            {saved.clock && ` ${saved.names.w} ${formatClock(saved.clockState.w)}, ${saved.names.b} ${formatClock(saved.clockState.b)}.`}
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
          <span className="text-sm font-semibold text-ink-300">Variant</span>
          <div className="mt-2">
            <VariantPicker value={variant} onChange={(v) => setPrefs((p) => ({ ...p, variant: v }))} />
          </div>
          {variant === 'chess960' && <p className="mt-1 text-xs text-ink-400">A new random start position each game.</p>}
        </div>

        <div>
          <span className="text-sm font-semibold text-ink-300">Clock</span>
          <div className="mt-2">
            <Choice label="Clock" cols="grid-cols-2" options={SETUP_CLOCK_OPTIONS} value={kind} onChange={(k) => setPrefs((p) => ({ ...p, kind: k }))} />
          </div>

          {kind === 'sudden' && <div className="mt-3 grid grid-cols-2 gap-3">{minutes('Minutes each', 'suddenMinutes', 'Minutes')}</div>}

          {kind === 'increment' && (
            <div className="mt-3 space-y-3">
              <Choice label="Increment presets" cols="grid-cols-4" options={PRESET_CHOICES} value={form.incrementPreset} onChange={(v) => setForm({ incrementPreset: v })} />
              {form.incrementPreset === CUSTOM_PRESET && (
                <div className="grid grid-cols-2 gap-3">
                  {minutes('Minutes each', 'incrementMinutes', 'Minutes')}
                  {seconds('Seconds per move', 'incrementSeconds', 'Seconds added')}
                </div>
              )}
            </div>
          )}

          {kind === 'handicap' && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              {minutes('White minutes', 'handicapWMinutes', 'White minutes')}
              {seconds('White seconds per move', 'handicapWSeconds', 'White seconds')}
              {minutes('Black minutes', 'handicapBMinutes', 'Black minutes')}
              {seconds('Black seconds per move', 'handicapBSeconds', 'Black seconds')}
            </div>
          )}

          {kind === 'delay' && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              {minutes('Minutes each', 'delayMinutes', 'Minutes')}
              {seconds('Delay seconds', 'delaySeconds', 'Delay seconds')}
            </div>
          )}

          {kind === 'bronstein' && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              {minutes('Minutes each', 'bronsteinMinutes', 'Minutes')}
              {seconds('Delay seconds', 'bronsteinSeconds', 'Delay seconds')}
            </div>
          )}

          {kind === 'hourglass' && <div className="mt-3 grid grid-cols-2 gap-3">{minutes('Minutes each', 'hourglassMinutes', 'Minutes')}</div>}

          {kind === 'stage' && (
            <div className="mt-3 space-y-3">
              {form.stageRows.map((row, i) => {
                const last = i === form.stageRows.length - 1;
                return (
                  <div key={i} className="rounded-xl bg-ink-900/60 p-3">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-ink-200">Stage {i + 1}</span>
                      {form.stageRows.length > LIMITS.minStages && (
                        <button
                          type="button"
                          onClick={() => setFormWith((f) => removeStageRow(f, i))}
                          aria-label={`Remove stage ${i + 1}`}
                          className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold text-ink-400 transition hover:text-ink-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <NumberField
                        label="Minutes"
                        value={row.minutes}
                        onChange={(v) => setFormWith((f) => setStageRow(f, i, { minutes: v }))}
                        min={LIMITS.minMinutes}
                        max={LIMITS.maxMinutes}
                        bad={bad(`Stage ${i + 1} minutes`)}
                        describedBy={hintId}
                      />
                      {last ? (
                        <div className="min-w-0">
                          <span className={LABEL}>Moves</span>
                          <p className="flex h-11 items-center justify-center text-sm font-semibold text-ink-400">Rest of the game</p>
                        </div>
                      ) : (
                        <NumberField
                          label="Moves"
                          value={row.moves}
                          onChange={(v) => setFormWith((f) => setStageRow(f, i, { moves: v }))}
                          min={LIMITS.minMoves}
                          max={LIMITS.maxMoves}
                          bad={bad(`Stage ${i + 1} moves`)}
                          describedBy={hintId}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
              {form.stageRows.length < LIMITS.maxStages && (
                <Button size="sm" variant="secondary" className="min-h-11 w-full" onClick={() => setFormWith(addStageRow)}>
                  Add a stage
                </Button>
              )}
              <div className="grid grid-cols-2 gap-3">{seconds('Seconds per move', 'stageSeconds', 'Seconds added')}</div>
            </div>
          )}

          <p id={hintId} className={`mt-2 text-xs ${error ? 'font-semibold text-bad-400' : 'text-ink-400'}`} role={error ? 'alert' : undefined}>
            {error ??
              (spec
                ? `${describeClock(spec)} (${clockSpeedName(spec)}). ${hint ?? ''} White's clock starts after White's first move.`
                : 'No time limit. Take as long as you like.')}
          </p>
        </div>

        <div>
          <span className="text-sm font-semibold text-ink-300">Board</span>
          <div className="mt-2">
            <Choice label="Board" cols="grid-cols-3" options={BOARDS} value={board} onChange={(b) => setPrefs((p) => ({ ...p, board: b }))} />
          </div>
          <p className="mt-1 text-xs text-ink-400">
            {boardInfo.id === 'turns'
              ? 'The board turns to the player to move. Pass the phone after each move.'
              : boardInfo.id === 'still'
                ? "The phone lies flat between you. The top player's pieces and clock are turned to face them across the table."
                : 'The phone lies flat between you. After each move all the pieces turn round to face the player whose move it is.'}
          </p>
        </div>

        <div>
          <span className="text-sm font-semibold text-ink-300">Players</span>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor={`${hintId}-w`} className={LABEL}>
                White
              </label>
              <input
                id={`${hintId}-w`}
                type="text"
                maxLength={NAME_MAX}
                value={names.w}
                placeholder="White"
                autoComplete="off"
                onChange={(e) => setPrefs((p) => ({ ...p, names: { ...p.names, w: e.target.value } }))}
                className={NAME_FIELD}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor={`${hintId}-b`} className={LABEL}>
                Black
              </label>
              <input
                id={`${hintId}-b`}
                type="text"
                maxLength={NAME_MAX}
                value={names.b}
                placeholder="Black"
                autoComplete="off"
                onChange={(e) => setPrefs((p) => ({ ...p, names: { ...p.names, b: e.target.value } }))}
                className={NAME_FIELD}
              />
            </div>
          </div>
        </div>

        <Button variant="primary" size="lg" className="w-full" onClick={start} disabled={!!error}>
          Start
        </Button>
      </Panel>
    </div>
  );
}
