/**
 * The setup form of Over the board: what the players type for each kind of clock, how that becomes a clock, and
 * the choices kept for next time. No React, no storage.
 */
import { CLOCK_KINDS, type ClockKind, type ClockSpec } from '../clocks/clockLogic.ts';
import { VARIANTS } from '../rules/index.ts';
import type { VariantKey } from '../rules/index.ts';
import { cleanName, DEFAULT_NAMES, NAME_MAX, type OtbNames } from './otbLogic.ts';

export type SetupClockKind = 'none' | ClockKind;

export const SETUP_CLOCK_OPTIONS: readonly { id: SetupClockKind; label: string }[] = [
  { id: 'none', label: 'No clock' },
  ...CLOCK_KINDS.map((k) => ({ id: k.kind, label: k.name })),
];

export const LIMITS = { minMinutes: 1, maxMinutes: 180, maxSeconds: 180, minMoves: 1, maxMoves: 200, minStages: 2, maxStages: 5 } as const;

/** The increment presets: minutes each and seconds added per move. */
export const INCREMENT_PRESETS: readonly { id: string; label: string; minutes: number; seconds: number }[] = [
  { id: '1+0', label: '1 + 0', minutes: 1, seconds: 0 },
  { id: '2+1', label: '2 + 1', minutes: 2, seconds: 1 },
  { id: '3+2', label: '3 + 2', minutes: 3, seconds: 2 },
  { id: '5+0', label: '5 + 0', minutes: 5, seconds: 0 },
  { id: '10+0', label: '10 + 0', minutes: 10, seconds: 0 },
  { id: '15+10', label: '15 + 10', minutes: 15, seconds: 10 },
  { id: '30+0', label: '30 + 0', minutes: 30, seconds: 0 },
];

export const CUSTOM_PRESET = 'custom';

export interface StageRowForm {
  minutes: string;
  /** Ignored in the last row, which is the rest of the game. */
  moves: string;
}

/** Every field of every kind, as text, so what the player typed is never changed under them. */
export interface ClockForm {
  suddenMinutes: string;
  /** An id of INCREMENT_PRESETS, or CUSTOM_PRESET to use the two fields below. */
  incrementPreset: string;
  incrementMinutes: string;
  incrementSeconds: string;
  handicapWMinutes: string;
  handicapWSeconds: string;
  handicapBMinutes: string;
  handicapBSeconds: string;
  delayMinutes: string;
  delaySeconds: string;
  bronsteinMinutes: string;
  bronsteinSeconds: string;
  hourglassMinutes: string;
  stageRows: StageRowForm[];
  stageSeconds: string;
}

export function defaultClockForm(): ClockForm {
  return {
    suddenMinutes: '5',
    incrementPreset: '5+0',
    incrementMinutes: '5',
    incrementSeconds: '3',
    handicapWMinutes: '3',
    handicapWSeconds: '2',
    handicapBMinutes: '3',
    handicapBSeconds: '2',
    delayMinutes: '3',
    delaySeconds: '2',
    bronsteinMinutes: '3',
    bronsteinSeconds: '2',
    hourglassMinutes: '5',
    stageRows: [
      { minutes: '120', moves: '40' },
      { minutes: '60', moves: '' },
    ],
    stageSeconds: '30',
  };
}

type Parsed = { ok: number } | { error: string };

function whole(text: string, min: number, max: number, message: string): Parsed {
  const t = text.trim();
  if (!/^\d{1,6}$/.test(t) || +t < min || +t > max) return { error: message };
  return { ok: +t };
}

const minutesMsg = (who: string) => `${who} must be a whole number from ${LIMITS.minMinutes} to ${LIMITS.maxMinutes}.`;
const secondsMsg = (who: string) => `${who} must be a whole number from 0 to ${LIMITS.maxSeconds}.`;
const movesMsg = (who: string) => `${who} must be a whole number from ${LIMITS.minMoves} to ${LIMITS.maxMoves}.`;

const mins = (text: string, who: string): Parsed => whole(text, LIMITS.minMinutes, LIMITS.maxMinutes, minutesMsg(who));
const secs = (text: string, who: string): Parsed => whole(text, 0, LIMITS.maxSeconds, secondsMsg(who));

/** The first error among the parsed values, or all the numbers. */
function all(parts: Parsed[]): { values: number[] } | { error: string } {
  const values: number[] = [];
  for (const p of parts) {
    if ('error' in p) return { error: p.error };
    values.push(p.ok);
  }
  return { values };
}

const MIN = 60_000;
const SEC = 1000;

/**
 * The clock the form describes for `kind`: `spec` is null for "No clock". When a field is wrong the error names it
 * (the first wrong one, top to bottom).
 */
export function clockFromForm(kind: SetupClockKind, form: ClockForm): { spec: ClockSpec | null } | { error: string } {
  switch (kind) {
    case 'none':
      return { spec: null };
    case 'sudden': {
      const v = all([mins(form.suddenMinutes, 'Minutes')]);
      return 'error' in v ? v : { spec: { kind: 'sudden', base: v.values[0] * MIN } };
    }
    case 'increment': {
      if (form.incrementPreset !== CUSTOM_PRESET) {
        const p = INCREMENT_PRESETS.find((x) => x.id === form.incrementPreset) ?? INCREMENT_PRESETS[3];
        return { spec: { kind: 'increment', base: p.minutes * MIN, inc: p.seconds * SEC } };
      }
      const v = all([mins(form.incrementMinutes, 'Minutes'), secs(form.incrementSeconds, 'Seconds added')]);
      return 'error' in v ? v : { spec: { kind: 'increment', base: v.values[0] * MIN, inc: v.values[1] * SEC } };
    }
    case 'handicap': {
      const v = all([
        mins(form.handicapWMinutes, 'White minutes'),
        secs(form.handicapWSeconds, 'White seconds added'),
        mins(form.handicapBMinutes, 'Black minutes'),
        secs(form.handicapBSeconds, 'Black seconds added'),
      ]);
      if ('error' in v) return v;
      const [wm, ws, bm, bs] = v.values;
      return { spec: { kind: 'handicap', w: { base: wm * MIN, inc: ws * SEC }, b: { base: bm * MIN, inc: bs * SEC } } };
    }
    case 'delay':
    case 'bronstein': {
      const minutes = kind === 'delay' ? form.delayMinutes : form.bronsteinMinutes;
      const seconds = kind === 'delay' ? form.delaySeconds : form.bronsteinSeconds;
      const v = all([mins(minutes, 'Minutes'), secs(seconds, 'Delay seconds')]);
      return 'error' in v ? v : { spec: { kind, base: v.values[0] * MIN, delay: v.values[1] * SEC } };
    }
    case 'hourglass': {
      const v = all([mins(form.hourglassMinutes, 'Minutes')]);
      return 'error' in v ? v : { spec: { kind: 'hourglass', base: v.values[0] * MIN } };
    }
    case 'stage': {
      const rows = form.stageRows;
      if (rows.length < LIMITS.minStages || rows.length > LIMITS.maxStages) {
        return { error: `A stage clock has ${LIMITS.minStages} to ${LIMITS.maxStages} stages.` };
      }
      const stages: { time: number; moves: number | null }[] = [];
      for (let i = 0; i < rows.length; i++) {
        const last = i === rows.length - 1;
        const t = mins(rows[i].minutes, `Stage ${i + 1} minutes`);
        if ('error' in t) return { error: t.error };
        if (last) {
          stages.push({ time: t.ok * MIN, moves: null });
          continue;
        }
        const m = whole(rows[i].moves, LIMITS.minMoves, LIMITS.maxMoves, movesMsg(`Stage ${i + 1} moves`));
        if ('error' in m) return { error: m.error };
        stages.push({ time: t.ok * MIN, moves: m.ok });
      }
      const inc = secs(form.stageSeconds, 'Seconds added per move');
      if ('error' in inc) return { error: inc.error };
      return { spec: { kind: 'stage', stages, inc: inc.ok * SEC } };
    }
  }
}

/** One more stage before the last one (the rest of the game stays last). No more than 5. */
export function addStageRow(form: ClockForm): ClockForm {
  if (form.stageRows.length >= LIMITS.maxStages) return form;
  const rows = form.stageRows.slice();
  const last = rows[rows.length - 1];
  rows.splice(rows.length - 1, 0, { minutes: last?.minutes ?? '60', moves: '40' });
  return { ...form, stageRows: rows };
}

/** Drops one stage. At least 2 stay. */
export function removeStageRow(form: ClockForm, index: number): ClockForm {
  if (form.stageRows.length <= LIMITS.minStages || index < 0 || index >= form.stageRows.length) return form;
  const rows = form.stageRows.filter((_, i) => i !== index);
  // Whatever row ends up last is the rest of the game.
  return { ...form, stageRows: rows };
}

export function setStageRow(form: ClockForm, index: number, patch: Partial<StageRowForm>): ClockForm {
  return { ...form, stageRows: form.stageRows.map((r, i) => (i === index ? { ...r, ...patch } : r)) };
}

/* ---------- what is kept for next time ---------- */

export type BoardMode = 'turns' | 'still' | 'pieces';

export interface OtbPrefs {
  variant: VariantKey;
  kind: SetupClockKind;
  form: ClockForm;
  board: BoardMode;
  names: OtbNames;
}

export function defaultPrefs(): OtbPrefs {
  return { variant: 'standard', kind: 'none', form: defaultClockForm(), board: 'turns', names: { ...DEFAULT_NAMES } };
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function text(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && raw.length <= 12 ? raw : fallback;
}

function sanitizeForm(raw: unknown): ClockForm {
  const d = defaultClockForm();
  if (!isRecord(raw)) return d;
  const preset = typeof raw.incrementPreset === 'string' && (raw.incrementPreset === CUSTOM_PRESET || INCREMENT_PRESETS.some((p) => p.id === raw.incrementPreset));
  let stageRows = d.stageRows;
  if (Array.isArray(raw.stageRows) && raw.stageRows.length >= LIMITS.minStages && raw.stageRows.length <= LIMITS.maxStages) {
    const rows = raw.stageRows.map((r: unknown) => (isRecord(r) ? { minutes: text(r.minutes, '60'), moves: text(r.moves, '') } : null));
    if (rows.every((r) => r !== null)) stageRows = rows as StageRowForm[];
  }
  return {
    suddenMinutes: text(raw.suddenMinutes, d.suddenMinutes),
    incrementPreset: preset ? (raw.incrementPreset as string) : d.incrementPreset,
    incrementMinutes: text(raw.incrementMinutes, d.incrementMinutes),
    incrementSeconds: text(raw.incrementSeconds, d.incrementSeconds),
    handicapWMinutes: text(raw.handicapWMinutes, d.handicapWMinutes),
    handicapWSeconds: text(raw.handicapWSeconds, d.handicapWSeconds),
    handicapBMinutes: text(raw.handicapBMinutes, d.handicapBMinutes),
    handicapBSeconds: text(raw.handicapBSeconds, d.handicapBSeconds),
    delayMinutes: text(raw.delayMinutes, d.delayMinutes),
    delaySeconds: text(raw.delaySeconds, d.delaySeconds),
    bronsteinMinutes: text(raw.bronsteinMinutes, d.bronsteinMinutes),
    bronsteinSeconds: text(raw.bronsteinSeconds, d.bronsteinSeconds),
    hourglassMinutes: text(raw.hourglassMinutes, d.hourglassMinutes),
    stageRows,
    stageSeconds: text(raw.stageSeconds, d.stageSeconds),
  };
}

/** Read the saved setup. Always usable: whatever is missing or wrong is the default. */
export function sanitizeOtbPrefs(raw: unknown): OtbPrefs {
  const d = defaultPrefs();
  if (!isRecord(raw)) return d;
  const variant = VARIANTS.find((v) => v.key === raw.variant)?.key ?? d.variant;
  const kind = SETUP_CLOCK_OPTIONS.find((o) => o.id === raw.kind)?.id ?? d.kind;
  const board: BoardMode = raw.board === 'still' || raw.board === 'pieces' ? raw.board : 'turns';
  const names = isRecord(raw.names) ? raw.names : {};
  return {
    variant,
    kind,
    form: sanitizeForm(raw.form),
    board,
    names: { w: typeof names.w === 'string' ? names.w.slice(0, NAME_MAX) : DEFAULT_NAMES.w, b: typeof names.b === 'string' ? names.b.slice(0, NAME_MAX) : DEFAULT_NAMES.b },
  };
}

/** The names to play with: trimmed, and White or Black when a field was left empty. */
export function namesFromForm(names: OtbNames): OtbNames {
  return { w: cleanName(names.w, DEFAULT_NAMES.w), b: cleanName(names.b, DEFAULT_NAMES.b) };
}
