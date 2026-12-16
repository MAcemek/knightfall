/**
 * Pure clock rules for over-the-board play. No timers and no React: every
 * function takes the milliseconds elapsed in the running side's turn.
 * All times are milliseconds.
 */

export type Side = 'w' | 'b'

export type ClockKind =
  | 'sudden'
  | 'increment'
  | 'handicap'
  | 'delay'
  | 'bronstein'
  | 'hourglass'
  | 'stage'

export type ClockSpec =
  | { kind: 'sudden'; base: number }
  | { kind: 'increment'; base: number; inc: number }
  | { kind: 'handicap'; w: { base: number; inc: number }; b: { base: number; inc: number } }
  | { kind: 'delay'; base: number; delay: number }
  | { kind: 'bronstein'; base: number; delay: number }
  | { kind: 'hourglass'; base: number }
  | { kind: 'stage'; stages: { time: number; moves: number | null }[]; inc: number }

/**
 * w / b: the time left at the moment the current turn started (for the side to
 * move) or at that side's last move (for the other side). stage and movesLeft
 * only matter for the 'stage' kind (0 / null otherwise).
 */
export interface ClockState {
  w: number
  b: number
  stage: { w: number; b: number }
  movesLeft: { w: number | null; b: number | null }
}

export const CLOCK_KINDS: readonly { kind: ClockKind; name: string; hint: string }[] = [
  { kind: 'sudden', name: 'Sudden death', hint: 'Each side gets a fixed time and nothing is ever added.' },
  { kind: 'increment', name: 'Increment', hint: 'A fixed time, with a few seconds added after every move you make.' },
  {
    kind: 'handicap',
    name: 'Increment with handicap',
    hint: 'Like increment, but White and Black each get their own time and increment.',
  },
  {
    kind: 'delay',
    name: 'Simple delay',
    hint: 'Your clock waits a few seconds at the start of your turn before it counts down; unused delay is lost.',
  },
  {
    kind: 'bronstein',
    name: 'Bronstein delay',
    hint: 'The clock runs at once, and after your move the time you used is given back, up to the delay.',
  },
  {
    kind: 'hourglass',
    name: 'Hourglass',
    hint: 'The time you use is taken from you and handed to your opponent.',
  },
  {
    kind: 'stage',
    name: 'Stage',
    hint: 'More time is added after a set number of moves, like a classical tournament control.',
  },
]

export const DEFAULT_SPECS: Record<ClockKind, ClockSpec> = {
  sudden: { kind: 'sudden', base: 5 * 60000 },
  increment: { kind: 'increment', base: 3 * 60000, inc: 2000 },
  handicap: {
    kind: 'handicap',
    w: { base: 3 * 60000, inc: 2000 },
    b: { base: 3 * 60000, inc: 2000 },
  },
  delay: { kind: 'delay', base: 3 * 60000, delay: 2000 },
  bronstein: { kind: 'bronstein', base: 3 * 60000, delay: 2000 },
  hourglass: { kind: 'hourglass', base: 5 * 60000 },
  stage: {
    kind: 'stage',
    stages: [
      { time: 120 * 60000, moves: 40 },
      { time: 60 * 60000, moves: null },
    ],
    inc: 30000,
  },
}

const other = (s: Side): Side => (s === 'w' ? 'b' : 'w')

/** The time each side starts with. */
function startTimes(spec: ClockSpec): { w: number; b: number } {
  switch (spec.kind) {
    case 'handicap':
      return { w: spec.w.base, b: spec.b.base }
    case 'stage':
      return { w: spec.stages[0].time, b: spec.stages[0].time }
    default:
      return { w: spec.base, b: spec.base }
  }
}

export function initialClock(spec: ClockSpec): ClockState {
  const t = startTimes(spec)
  const first = spec.kind === 'stage' ? spec.stages[0].moves : null
  return {
    w: t.w,
    b: t.b,
    stage: { w: 0, b: 0 },
    movesLeft: { w: first, b: first },
  }
}

function delayOf(spec: ClockSpec): number {
  return spec.kind === 'delay' ? spec.delay : 0
}

function clamp0(n: number): number {
  return n > 0 ? n : 0
}

/** What the two clocks show `elapsed` ms into the running side's turn. */
export function liveClock(
  spec: ClockSpec,
  state: ClockState,
  running: Side | null,
  elapsed: number,
): { w: number; b: number; delayLeft: number } {
  if (running === null) return { w: clamp0(state.w), b: clamp0(state.b), delayLeft: 0 }
  const e = clamp0(elapsed)
  const out = { w: clamp0(state.w), b: clamp0(state.b), delayLeft: 0 }
  const o = other(running)
  switch (spec.kind) {
    case 'delay':
      out[running] = clamp0(state[running] - clamp0(e - spec.delay))
      out.delayLeft = clamp0(spec.delay - e)
      break
    case 'bronstein':
      out[running] = clamp0(state[running] - e)
      out.delayLeft = clamp0(spec.delay - e)
      break
    case 'hourglass': {
      const used = Math.min(e, clamp0(state[running]))
      out[running] = clamp0(state[running] - used)
      out[o] = clamp0(state[o]) + used
      break
    }
    default:
      out[running] = clamp0(state[running] - e)
  }
  return out
}

/** The state right after `mover` completes a move that took `elapsed` ms. */
export function afterMove(
  spec: ClockSpec,
  state: ClockState,
  mover: Side,
  elapsed: number,
): ClockState {
  const e = clamp0(elapsed)
  const o = other(mover)
  const next: ClockState = {
    w: state.w,
    b: state.b,
    stage: { ...state.stage },
    movesLeft: { ...state.movesLeft },
  }
  const m = state[mover]
  switch (spec.kind) {
    case 'sudden':
      next[mover] = clamp0(m - e)
      break
    case 'increment':
      next[mover] = clamp0(m - e + spec.inc)
      break
    case 'handicap':
      next[mover] = clamp0(m - e + spec[mover].inc)
      break
    case 'delay':
      next[mover] = clamp0(m - clamp0(e - spec.delay))
      break
    case 'bronstein':
      next[mover] = clamp0(m - e + Math.min(e, spec.delay))
      break
    case 'hourglass': {
      const used = Math.min(e, clamp0(m))
      next[mover] = clamp0(m - used)
      next[o] = clamp0(state[o]) + used
      break
    }
    case 'stage': {
      next[mover] = clamp0(m - e + spec.inc)
      const left = state.movesLeft[mover]
      if (left !== null) {
        const remaining = left - 1
        const idx = state.stage[mover]
        if (remaining <= 0 && idx + 1 < spec.stages.length) {
          const st = spec.stages[idx + 1]
          next.stage[mover] = idx + 1
          next[mover] += st.time
          next.movesLeft[mover] = st.moves
        } else {
          next.movesLeft[mover] = remaining <= 0 ? null : remaining
        }
      }
      break
    }
  }
  return next
}

/** The side whose clock has reached 0, if any (the running side is checked first). */
export function flagged(
  spec: ClockSpec,
  state: ClockState,
  running: Side | null,
  elapsed: number,
): Side | null {
  const live = liveClock(spec, state, running, elapsed)
  if (running !== null && live[running] <= 0) return running
  if (live.w <= 0) return 'w'
  if (live.b <= 0) return 'b'
  return null
}

/** Milliseconds until the running side flags, if they use no more than the clock allows. */
export function timeToFlag(
  spec: ClockSpec,
  state: ClockState,
  running: Side,
  elapsed: number,
): number {
  const e = clamp0(elapsed)
  const left = clamp0(state[running])
  const total = left + delayOf(spec)
  if (!Number.isFinite(total)) return Infinity
  return clamp0(total - e)
}

function minutesWord(ms: number): string {
  if (ms % 60000 === 0) return `${ms / 60000} min`
  return `${ms / 1000} s`
}

function secondsWord(ms: number): string {
  return `${ms / 1000} s`
}

/** Base time as used in "3 + 2": whole minutes, else m:ss. */
function baseNum(ms: number): string {
  if (ms % 60000 === 0) return String(ms / 60000)
  const totalSec = ms / 1000
  const m = Math.floor(totalSec / 60)
  const s = totalSec - m * 60
  const ss = Number.isInteger(s) ? String(s).padStart(2, '0') : String(s)
  return `${m}:${ss}`
}

function incNum(ms: number): string {
  return String(ms / 1000)
}

export function describeClock(spec: ClockSpec): string {
  switch (spec.kind) {
    case 'sudden':
      return minutesWord(spec.base)
    case 'increment':
      return `${baseNum(spec.base)} + ${incNum(spec.inc)}`
    case 'handicap':
      return `W ${baseNum(spec.w.base)} + ${incNum(spec.w.inc)} / B ${baseNum(spec.b.base)} + ${incNum(spec.b.inc)}`
    case 'delay':
      return `${minutesWord(spec.base)}, ${secondsWord(spec.delay)} delay`
    case 'bronstein':
      return `${minutesWord(spec.base)}, ${secondsWord(spec.delay)} Bronstein`
    case 'hourglass':
      return `Hourglass ${minutesWord(spec.base)}`
    case 'stage': {
      const last = spec.stages.length - 1
      const parts = spec.stages.map((s, i) =>
        i === last ? `then ${minutesWord(s.time)}` : `${minutesWord(s.time)} / ${s.moves}`,
      )
      const incPart = spec.inc > 0 ? `, + ${secondsWord(spec.inc)}` : ''
      // "120 min / 40, then 60 min" — only the first stage reads without "then"
      return parts.join(', ').replace(/, then /, ', then ') + incPart
    }
  }
}

export function clockSpeedName(spec: ClockSpec): 'Bullet' | 'Blitz' | 'Rapid' | 'Classical' {
  let base: number
  let inc: number
  switch (spec.kind) {
    case 'sudden':
    case 'hourglass':
      base = spec.base
      inc = 0
      break
    case 'increment':
      base = spec.base
      inc = spec.inc
      break
    case 'handicap':
      base = spec.w.base
      inc = spec.w.inc
      break
    case 'delay':
    case 'bronstein':
      base = spec.base
      inc = spec.delay
      break
    case 'stage':
      base = spec.stages[0].time
      inc = spec.inc
      break
  }
  const seconds = (base + 40 * inc) / 1000
  if (seconds < 180) return 'Bullet'
  if (seconds < 480) return 'Blitz'
  if (seconds < 1500) return 'Rapid'
  return 'Classical'
}

const MIN_BASE = 1000
const MAX_BASE = 10 * 3600000
const MAX_INC = 3600000

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function numIn(v: unknown, lo: number, hi: number): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null
}

function side(v: unknown): { base: number; inc: number } | null {
  if (!isRecord(v)) return null
  const base = numIn(v.base, MIN_BASE, MAX_BASE)
  const inc = numIn(v.inc, 0, MAX_INC)
  return base === null || inc === null ? null : { base, inc }
}

/** Validates saved data. Returns a fresh, normalised spec, or null. */
export function sanitizeClockSpec(raw: unknown): ClockSpec | null {
  if (!isRecord(raw)) return null
  switch (raw.kind) {
    case 'sudden':
    case 'hourglass': {
      const base = numIn(raw.base, MIN_BASE, MAX_BASE)
      return base === null ? null : { kind: raw.kind, base }
    }
    case 'increment': {
      const base = numIn(raw.base, MIN_BASE, MAX_BASE)
      const inc = numIn(raw.inc, 0, MAX_INC)
      return base === null || inc === null ? null : { kind: 'increment', base, inc }
    }
    case 'handicap': {
      const w = side(raw.w)
      const b = side(raw.b)
      return w === null || b === null ? null : { kind: 'handicap', w, b }
    }
    case 'delay':
    case 'bronstein': {
      const base = numIn(raw.base, MIN_BASE, MAX_BASE)
      const delay = numIn(raw.delay, 0, MAX_INC)
      return base === null || delay === null ? null : { kind: raw.kind, base, delay }
    }
    case 'stage': {
      const inc = numIn(raw.inc, 0, MAX_INC)
      if (inc === null || !Array.isArray(raw.stages)) return null
      const n = raw.stages.length
      if (n < 2 || n > 5) return null
      const stages: { time: number; moves: number | null }[] = []
      for (let i = 0; i < n; i++) {
        const s: unknown = raw.stages[i]
        if (!isRecord(s)) return null
        const time = numIn(s.time, MIN_BASE, MAX_BASE)
        if (time === null) return null
        if (i === n - 1) {
          if (s.moves !== null) return null
          stages.push({ time, moves: null })
        } else {
          const moves = numIn(s.moves, 1, 200)
          if (moves === null || !Number.isInteger(moves)) return null
          stages.push({ time, moves })
        }
      }
      return { kind: 'stage', stages, inc }
    }
    default:
      return null
  }
}

/** Validates a saved clock state against its spec. Returns a fresh state, or null. */
export function sanitizeClockState(raw: unknown, spec: ClockSpec): ClockState | null {
  if (!isRecord(raw)) return null
  const w = numIn(raw.w, 0, 1e10)
  const b = numIn(raw.b, 0, 1e10)
  if (w === null || b === null) return null
  if (spec.kind !== 'stage') {
    return { w, b, stage: { w: 0, b: 0 }, movesLeft: { w: null, b: null } }
  }
  if (!isRecord(raw.stage) || !isRecord(raw.movesLeft)) return null
  const out: ClockState = { w, b, stage: { w: 0, b: 0 }, movesLeft: { w: null, b: null } }
  for (const s of ['w', 'b'] as const) {
    const idx = numIn(raw.stage[s], 0, spec.stages.length - 1)
    if (idx === null || !Number.isInteger(idx)) return null
    const cap = spec.stages[idx].moves
    const left = raw.movesLeft[s]
    if (cap === null) {
      if (left !== null) return null
    } else {
      const n = numIn(left, 1, cap)
      if (n === null || !Number.isInteger(n)) return null
      out.movesLeft[s] = n
    }
    out.stage[s] = idx
  }
  return out
}

/** An older saved game stored only {base, inc}: no increment is sudden death. */
export function fromLegacyClock(c: { base: number; inc: number }): ClockSpec {
  return c.inc === 0
    ? { kind: 'sudden', base: c.base }
    : { kind: 'increment', base: c.base, inc: c.inc }
}
