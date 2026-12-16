import { describe, expect, it } from 'vitest'
import {
  CLOCK_KINDS,
  DEFAULT_SPECS,
  afterMove,
  clockSpeedName,
  describeClock,
  flagged,
  fromLegacyClock,
  initialClock,
  liveClock,
  sanitizeClockSpec,
  sanitizeClockState,
  timeToFlag,
} from './clockLogic.ts'
import type { ClockKind, ClockSpec } from './clockLogic.ts'

const MIN = 60000
const kinds = Object.keys(DEFAULT_SPECS) as ClockKind[]

describe('CLOCK_KINDS', () => {
  it('lists the seven kinds in order with exact names', () => {
    expect(CLOCK_KINDS.map((k) => k.kind)).toEqual([
      'sudden', 'increment', 'handicap', 'delay', 'bronstein', 'hourglass', 'stage',
    ])
    expect(CLOCK_KINDS.map((k) => k.name)).toEqual([
      'Sudden death', 'Increment', 'Increment with handicap', 'Simple delay',
      'Bronstein delay', 'Hourglass', 'Stage',
    ])
    for (const k of CLOCK_KINDS) expect(k.hint.length).toBeGreaterThan(10)
  })
})

describe('initialClock', () => {
  it('starts each kind with the right times', () => {
    expect(initialClock(DEFAULT_SPECS.sudden)).toEqual({
      w: 5 * MIN, b: 5 * MIN, stage: { w: 0, b: 0 }, movesLeft: { w: null, b: null },
    })
    const h = initialClock({ kind: 'handicap', w: { base: 5 * MIN, inc: 3000 }, b: { base: 3 * MIN, inc: 2000 } })
    expect([h.w, h.b]).toEqual([5 * MIN, 3 * MIN])
    const s = initialClock(DEFAULT_SPECS.stage)
    expect(s.w).toBe(120 * MIN)
    expect(s.movesLeft).toEqual({ w: 40, b: 40 })
  })
})

describe('sudden', () => {
  const spec = DEFAULT_SPECS.sudden
  it('afterMove subtracts and adds nothing', () => {
    const s = afterMove(spec, initialClock(spec), 'w', 7000)
    expect(s.w).toBe(5 * MIN - 7000)
    expect(s.b).toBe(5 * MIN)
  })
  it('liveClock counts the running side down only', () => {
    const l = liveClock(spec, initialClock(spec), 'b', 10000)
    expect(l).toEqual({ w: 5 * MIN, b: 5 * MIN - 10000, delayLeft: 0 })
  })
  it('liveClock with nobody running shows the state, and never goes below 0', () => {
    expect(liveClock(spec, initialClock(spec), null, 99999).w).toBe(5 * MIN)
    expect(liveClock(spec, initialClock(spec), 'w', 10 * MIN).w).toBe(0)
  })
  it('flagged and timeToFlag', () => {
    const st = initialClock(spec)
    expect(flagged(spec, st, 'w', 5 * MIN - 1)).toBeNull()
    expect(flagged(spec, st, 'w', 5 * MIN)).toBe('w')
    expect(flagged(spec, st, 'b', 6 * MIN)).toBe('b')
    expect(flagged(spec, st, null, 0)).toBeNull()
    expect(timeToFlag(spec, st, 'w', 1000)).toBe(5 * MIN - 1000)
    expect(timeToFlag(spec, st, 'w', 10 * MIN)).toBe(0)
  })
})

describe('increment', () => {
  const spec = DEFAULT_SPECS.increment
  it('adds inc after the move', () => {
    const s = afterMove(spec, initialClock(spec), 'b', 5000)
    expect(s.b).toBe(3 * MIN - 5000 + 2000)
    expect(s.w).toBe(3 * MIN)
  })
  it('does not add inc while the clock runs', () => {
    expect(liveClock(spec, initialClock(spec), 'w', 5000).w).toBe(3 * MIN - 5000)
  })
  it('flagged and timeToFlag ignore the increment', () => {
    const st = initialClock(spec)
    expect(flagged(spec, st, 'w', 3 * MIN)).toBe('w')
    expect(flagged(spec, st, 'w', 3 * MIN - 1)).toBeNull()
    expect(timeToFlag(spec, st, 'b', 0)).toBe(3 * MIN)
  })
  it('a long move below the increment can still net a gain', () => {
    expect(afterMove(spec, initialClock(spec), 'w', 500).w).toBe(3 * MIN + 1500)
  })
})

describe('handicap', () => {
  const spec: ClockSpec = {
    kind: 'handicap',
    w: { base: 5 * MIN, inc: 5000 },
    b: { base: 2 * MIN, inc: 1000 },
  }
  it('uses each side own increment', () => {
    let s = initialClock(spec)
    s = afterMove(spec, s, 'w', 2000)
    expect(s.w).toBe(5 * MIN - 2000 + 5000)
    s = afterMove(spec, s, 'b', 2000)
    expect(s.b).toBe(2 * MIN - 2000 + 1000)
  })
  it('flagged and timeToFlag use the own clock', () => {
    const st = initialClock(spec)
    expect(flagged(spec, st, 'b', 2 * MIN)).toBe('b')
    expect(flagged(spec, st, 'w', 2 * MIN)).toBeNull()
    expect(timeToFlag(spec, st, 'b', 1000)).toBe(2 * MIN - 1000)
    expect(liveClock(spec, st, 'w', 1000).w).toBe(5 * MIN - 1000)
  })
})

describe('delay', () => {
  const spec = DEFAULT_SPECS.delay // 3 min, 2 s
  it('does not count down during the delay', () => {
    const st = initialClock(spec)
    expect(liveClock(spec, st, 'w', 1500)).toEqual({ w: 3 * MIN, b: 3 * MIN, delayLeft: 500 })
    expect(liveClock(spec, st, 'w', 2000).delayLeft).toBe(0)
  })
  it('counts down after the delay', () => {
    const l = liveClock(DEFAULT_SPECS.delay, initialClock(spec), 'b', 5000)
    expect(l.b).toBe(3 * MIN - 3000)
    expect(l.delayLeft).toBe(0)
  })
  it('loses unused delay', () => {
    expect(afterMove(spec, initialClock(spec), 'w', 1000).w).toBe(3 * MIN)
    expect(afterMove(spec, initialClock(spec), 'w', 6000).w).toBe(3 * MIN - 4000)
  })
  it('flagged and timeToFlag include the delay', () => {
    const st = initialClock(spec)
    expect(timeToFlag(spec, st, 'w', 0)).toBe(2000 + 3 * MIN)
    expect(timeToFlag(spec, st, 'w', 1000)).toBe(1000 + 3 * MIN)
    expect(flagged(spec, st, 'w', 3 * MIN + 1999)).toBeNull()
    expect(flagged(spec, st, 'w', 3 * MIN + 2000)).toBe('w')
  })
})

describe('bronstein', () => {
  const spec = DEFAULT_SPECS.bronstein // 3 min, 2 s
  it('counts down at once with delayLeft shrinking', () => {
    const l = liveClock(spec, initialClock(spec), 'w', 1500)
    expect(l.w).toBe(3 * MIN - 1500)
    expect(l.delayLeft).toBe(500)
    expect(liveClock(spec, initialClock(spec), 'w', 9000).delayLeft).toBe(0)
  })
  it('gives back exactly the time used when less than the delay', () => {
    expect(afterMove(spec, initialClock(spec), 'w', 1200).w).toBe(3 * MIN)
  })
  it('never gives back more than the delay', () => {
    expect(afterMove(spec, initialClock(spec), 'w', 10000).w).toBe(3 * MIN - 8000)
  })
  it('flagged and timeToFlag ignore the delay', () => {
    const st = initialClock(spec)
    expect(timeToFlag(spec, st, 'w', 0)).toBe(3 * MIN)
    expect(flagged(spec, st, 'b', 3 * MIN)).toBe('b')
  })
})

describe('hourglass', () => {
  const spec = DEFAULT_SPECS.hourglass // 5 min
  it('opponent clock grows while the mover thinks', () => {
    const l = liveClock(spec, initialClock(spec), 'w', 30000)
    expect(l.w).toBe(5 * MIN - 30000)
    expect(l.b).toBe(5 * MIN + 30000)
  })
  it('keeps the sum constant', () => {
    let s = initialClock(spec)
    s = afterMove(spec, s, 'w', 10000)
    s = afterMove(spec, s, 'b', 25000)
    s = afterMove(spec, s, 'w', 7000)
    expect(s.w + s.b).toBe(10 * MIN)
    const l = liveClock(spec, s, 'b', 4000)
    expect(l.w + l.b).toBe(10 * MIN)
  })
  it('flags the mover and does not exceed the sum', () => {
    const st = initialClock(spec)
    expect(flagged(spec, st, 'w', 5 * MIN)).toBe('w')
    const l = liveClock(spec, st, 'w', 9 * MIN)
    expect(l.w).toBe(0)
    expect(l.w + l.b).toBe(10 * MIN)
    expect(timeToFlag(spec, st, 'b', 1000)).toBe(5 * MIN - 1000)
  })
  it('a flagged afterMove does not throw and keeps the sum', () => {
    const s = afterMove(spec, initialClock(spec), 'w', 9 * MIN)
    expect(s.w).toBe(0)
    expect(s.w + s.b).toBe(10 * MIN)
  })
})

describe('stage', () => {
  const spec = DEFAULT_SPECS.stage
  it('adds the second stage time exactly after the 40th move', () => {
    let s = initialClock(spec)
    for (let i = 0; i < 39; i++) {
      s = afterMove(spec, s, 'w', 0)
      expect(s.stage.w).toBe(0)
    }
    expect(s.movesLeft.w).toBe(1)
    expect(s.movesLeft.b).toBe(40)
    expect(s.w).toBe(120 * MIN + 39 * 30000)
    s = afterMove(spec, s, 'w', 10000)
    expect(s.stage.w).toBe(1)
    expect(s.movesLeft.w).toBeNull()
    expect(s.w).toBe(120 * MIN + 40 * 30000 - 10000 + 60 * MIN)
    // black untouched
    expect(s.stage.b).toBe(0)
    expect(s.b).toBe(120 * MIN)
  })
  it('stays in the last stage with movesLeft null', () => {
    let s = initialClock(spec)
    for (let i = 0; i < 45; i++) s = afterMove(spec, s, 'b', 0)
    expect(s.movesLeft.b).toBeNull()
    expect(s.stage.b).toBe(1)
  })
  it('supports three stages', () => {
    const three: ClockSpec = {
      kind: 'stage',
      stages: [{ time: 10 * MIN, moves: 2 }, { time: 5 * MIN, moves: 1 }, { time: 1 * MIN, moves: null }],
      inc: 0,
    }
    let s = initialClock(three)
    s = afterMove(three, s, 'w', 0)
    s = afterMove(three, s, 'w', 0)
    expect(s.stage.w).toBe(1)
    expect(s.movesLeft.w).toBe(1)
    expect(s.w).toBe(15 * MIN)
    s = afterMove(three, s, 'w', 0)
    expect(s.stage.w).toBe(2)
    expect(s.movesLeft.w).toBeNull()
    expect(s.w).toBe(16 * MIN)
  })
  it('flagged and timeToFlag', () => {
    const st = initialClock(spec)
    expect(timeToFlag(spec, st, 'w', 0)).toBe(120 * MIN)
    expect(flagged(spec, st, 'w', 120 * MIN)).toBe('w')
  })
})

describe('afterMove safety', () => {
  it('never throws or goes negative on a flagged move', () => {
    for (const k of kinds) {
      const spec = DEFAULT_SPECS[k]
      const s = afterMove(spec, initialClock(spec), 'w', 1e12)
      expect(s.w).toBeGreaterThanOrEqual(0)
      expect(s.b).toBeGreaterThanOrEqual(0)
    }
  })
  it('does not mutate the input state', () => {
    const spec = DEFAULT_SPECS.stage
    const s0 = initialClock(spec)
    const copy = JSON.parse(JSON.stringify(s0))
    afterMove(spec, s0, 'w', 1000)
    expect(s0).toEqual(copy)
  })
})

describe('describeClock', () => {
  it('describes every default', () => {
    expect(describeClock(DEFAULT_SPECS.sudden)).toBe('5 min')
    expect(describeClock(DEFAULT_SPECS.increment)).toBe('3 + 2')
    expect(describeClock(DEFAULT_SPECS.handicap)).toBe('W 3 + 2 / B 3 + 2')
    expect(describeClock(DEFAULT_SPECS.delay)).toBe('3 min, 2 s delay')
    expect(describeClock(DEFAULT_SPECS.bronstein)).toBe('3 min, 2 s Bronstein')
    expect(describeClock(DEFAULT_SPECS.hourglass)).toBe('Hourglass 5 min')
    expect(describeClock(DEFAULT_SPECS.stage)).toBe('120 min / 40, then 60 min, + 30 s')
  })
  it('handles handicap, odd times and no increment', () => {
    expect(describeClock({ kind: 'handicap', w: { base: 5 * MIN, inc: 3000 }, b: { base: 3 * MIN, inc: 2000 } })).toBe(
      'W 5 + 3 / B 3 + 2',
    )
    expect(describeClock({ kind: 'increment', base: 90000, inc: 0 })).toBe('1:30 + 0')
    expect(describeClock({ kind: 'sudden', base: 30000 })).toBe('30 s')
    expect(
      describeClock({
        kind: 'stage',
        stages: [{ time: 90 * MIN, moves: 40 }, { time: 30 * MIN, moves: 20 }, { time: 15 * MIN, moves: null }],
        inc: 0,
      }),
    ).toBe('90 min / 40, 30 min / 20, then 15 min')
  })
})

describe('clockSpeedName', () => {
  it('names every default', () => {
    expect(clockSpeedName(DEFAULT_SPECS.sudden)).toBe('Blitz') // 300 s
    expect(clockSpeedName(DEFAULT_SPECS.increment)).toBe('Blitz') // 180 + 80 = 260
    expect(clockSpeedName(DEFAULT_SPECS.handicap)).toBe('Blitz')
    expect(clockSpeedName(DEFAULT_SPECS.delay)).toBe('Blitz')
    expect(clockSpeedName(DEFAULT_SPECS.bronstein)).toBe('Blitz')
    expect(clockSpeedName(DEFAULT_SPECS.hourglass)).toBe('Blitz')
    expect(clockSpeedName(DEFAULT_SPECS.stage)).toBe('Classical')
  })
  it('uses the thresholds', () => {
    expect(clockSpeedName({ kind: 'sudden', base: 179000 })).toBe('Bullet')
    expect(clockSpeedName({ kind: 'sudden', base: 180000 })).toBe('Blitz')
    expect(clockSpeedName({ kind: 'sudden', base: 479000 })).toBe('Blitz')
    expect(clockSpeedName({ kind: 'sudden', base: 480000 })).toBe('Rapid')
    expect(clockSpeedName({ kind: 'sudden', base: 1499000 })).toBe('Rapid')
    expect(clockSpeedName({ kind: 'sudden', base: 1500000 })).toBe('Classical')
    expect(clockSpeedName({ kind: 'increment', base: 60000, inc: 0 })).toBe('Bullet')
    expect(clockSpeedName({ kind: 'increment', base: 120000, inc: 1000 })).toBe('Bullet') // 120 + 40 = 160 s
  })
  it('counts the delay as increment and uses White for handicap', () => {
    expect(clockSpeedName({ kind: 'delay', base: 2 * MIN, delay: 10000 })).toBe('Rapid') // 120 + 400 = 520 s
  })
})

describe('sanitizeClockSpec', () => {
  it('accepts every default and a JSON round trip', () => {
    for (const k of kinds) {
      const spec = DEFAULT_SPECS[k]
      expect(sanitizeClockSpec(spec)).toEqual(spec)
      expect(sanitizeClockSpec(JSON.parse(JSON.stringify(spec)))).toEqual(spec)
    }
  })
  it('rejects bad input', () => {
    const bad: unknown[] = [
      null, undefined, 5, 'x', [], {}, { kind: 'nope', base: 1000 },
      { kind: 'sudden' },
      { kind: 'sudden', base: NaN },
      { kind: 'sudden', base: Infinity },
      { kind: 'sudden', base: '1000' },
      { kind: 'sudden', base: 999 },
      { kind: 'sudden', base: 10 * 3600000 + 1 },
      { kind: 'increment', base: 60000, inc: -1 },
      { kind: 'increment', base: 60000, inc: 3600001 },
      { kind: 'increment', base: 60000 },
      { kind: 'handicap', w: { base: 60000, inc: 0 } },
      { kind: 'handicap', w: { base: 60000, inc: 0 }, b: { base: 0, inc: 0 } },
      { kind: 'delay', base: 60000, delay: -5 },
      { kind: 'bronstein', base: 60000 },
      { kind: 'hourglass', base: 0 },
      { kind: 'stage', inc: 0, stages: [{ time: 60000, moves: null }] },
      { kind: 'stage', inc: 0, stages: [{ time: 60000, moves: 5 }, { time: 60000, moves: 5 }] },
      { kind: 'stage', inc: 0, stages: [{ time: 60000, moves: null }, { time: 60000, moves: null }] },
      { kind: 'stage', inc: 0, stages: [{ time: 60000, moves: 0 }, { time: 60000, moves: null }] },
      { kind: 'stage', inc: 0, stages: [{ time: 60000, moves: 201 }, { time: 60000, moves: null }] },
      { kind: 'stage', inc: 0, stages: [{ time: 60000, moves: 1.5 }, { time: 60000, moves: null }] },
      { kind: 'stage', inc: 0, stages: Array.from({ length: 6 }, (_, i) => ({ time: 60000, moves: i === 5 ? null : 5 })) },
      { kind: 'stage', inc: 0, stages: 'x' },
      { kind: 'stage', inc: 0, stages: [null, null] },
    ]
    for (const b of bad) expect(sanitizeClockSpec(b)).toBeNull()
  })
  it('accepts the limits', () => {
    expect(sanitizeClockSpec({ kind: 'increment', base: 1000, inc: 0 })).not.toBeNull()
    expect(sanitizeClockSpec({ kind: 'increment', base: 36000000, inc: 3600000 })).not.toBeNull()
    expect(
      sanitizeClockSpec({
        kind: 'stage',
        inc: 0,
        stages: Array.from({ length: 5 }, (_, i) => ({ time: 60000, moves: i === 4 ? null : 200 })),
      }),
    ).not.toBeNull()
  })
  it('drops extra properties', () => {
    expect(sanitizeClockSpec({ kind: 'sudden', base: 60000, junk: 1 })).toEqual({ kind: 'sudden', base: 60000 })
  })
})

describe('sanitizeClockState', () => {
  it('round trips the initial and a played state for every kind', () => {
    for (const k of kinds) {
      const spec = DEFAULT_SPECS[k]
      const s0 = initialClock(spec)
      expect(sanitizeClockState(JSON.parse(JSON.stringify(s0)), spec)).toEqual(s0)
      const s1 = afterMove(spec, s0, 'w', 4000)
      expect(sanitizeClockState(JSON.parse(JSON.stringify(s1)), spec)).toEqual(s1)
    }
  })
  it('rejects bad input', () => {
    const spec = DEFAULT_SPECS.sudden
    expect(sanitizeClockState(null, spec)).toBeNull()
    expect(sanitizeClockState({ w: -1, b: 1 }, spec)).toBeNull()
    expect(sanitizeClockState({ w: NaN, b: 1 }, spec)).toBeNull()
    expect(sanitizeClockState({ w: 1 }, spec)).toBeNull()
    const st = DEFAULT_SPECS.stage
    const good = initialClock(st)
    expect(sanitizeClockState({ w: 1, b: 1 }, st)).toBeNull()
    expect(sanitizeClockState({ ...good, stage: { w: 5, b: 0 } }, st)).toBeNull()
    expect(sanitizeClockState({ ...good, movesLeft: { w: 41, b: 40 } }, st)).toBeNull()
    expect(sanitizeClockState({ ...good, movesLeft: { w: null, b: 40 } }, st)).toBeNull()
    expect(sanitizeClockState({ ...good, stage: { w: 1, b: 0 } }, st)).toBeNull() // last stage needs null
  })
})

describe('fromLegacyClock', () => {
  it('maps 0 increment to sudden and others to increment', () => {
    expect(fromLegacyClock({ base: 300000, inc: 0 })).toEqual({ kind: 'sudden', base: 300000 })
    expect(fromLegacyClock({ base: 180000, inc: 2000 })).toEqual({ kind: 'increment', base: 180000, inc: 2000 })
  })
})
