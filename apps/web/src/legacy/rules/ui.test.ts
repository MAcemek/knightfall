import { describe, expect, it } from 'vitest'
import {
  VARIANTS,
  dropDests,
  legalMoves,
  moveFromUi,
  moveToUci,
  parseFen,
  parseUci,
  play,
  startPosition,
  toSan,
  uiDests,
} from './index.ts'
import type { Position, VariantKey } from './index.ts'

const P = (variant: VariantKey, fen: string): Position => {
  const pos = parseFen(variant, fen)
  if (!pos) throw new Error(`bad fen ${fen}`)
  return pos
}

describe('uiDests / moveFromUi', () => {
  it('standard castling goes through the king destination', () => {
    const pos = P('standard', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    const dests = uiDests(pos).get('e1')!
    expect(dests).toContain('g1')
    expect(dests).toContain('c1')
    expect(dests).not.toContain('h1')
    expect(dests).not.toContain('a1')
    expect(moveFromUi(pos, 'e1', 'g1')).toEqual({ from: 4, to: 7 })
    expect(moveFromUi(pos, 'e1', 'c1')).toEqual({ from: 4, to: 0 })
    expect(moveFromUi(pos, 'e1', 'h1')).toBeNull()
  })

  it('chess960 castling goes through the rook square or the king destination', () => {
    const pos = P('chess960', '4k3/8/8/8/8/8/8/R3K2R w AH - 0 1')
    const dests = uiDests(pos).get('e1')!
    for (const sq of ['a1', 'h1', 'c1', 'g1']) expect(dests).toContain(sq)
    expect(dests.filter((d) => d === 'g1')).toHaveLength(1)
    const short = { from: 4, to: 7 }
    expect(moveFromUi(pos, 'e1', 'h1')).toEqual(short)
    expect(moveFromUi(pos, 'e1', 'g1')).toEqual(short)
    expect(moveFromUi(pos, 'e1', 'a1')).toEqual({ from: 4, to: 0 })
    expect(moveFromUi(pos, 'e1', 'c1')).toEqual({ from: 4, to: 0 })
  })

  it('chess960: a king destination that is also a plain king step stays a plain step', () => {
    const pos = P('chess960', '4k3/8/8/8/8/8/8/RK5R w AH - 0 1')
    const dests = uiDests(pos).get('b1')!
    expect(dests.filter((d) => d === 'c1')).toHaveLength(1)
    expect(dests).toContain('a1')
    expect(dests).toContain('h1')
    expect(moveFromUi(pos, 'b1', 'c1')).toEqual({ from: 1, to: 2 })
    expect(moveFromUi(pos, 'b1', 'a1')).toEqual({ from: 1, to: 0 })
  })

  it('chess960: a king already on its castling square only offers the rook square', () => {
    const pos = P('chess960', '4k3/8/8/8/8/8/8/6KR w H - 0 1')
    const dests = uiDests(pos).get('g1')!
    expect(dests).toContain('h1')
    expect(dests).not.toContain('g1')
    expect(moveFromUi(pos, 'g1', 'h1')).toEqual({ from: 6, to: 7 })
  })

  it('promotion choices, including the king in antichess', () => {
    const std = P('standard', '8/P7/8/8/8/8/8/k6K w - - 0 1')
    expect(uiDests(std).get('a7')).toEqual(['a8'])
    expect(moveFromUi(std, 'a7', 'a8', 'q')).toEqual({ from: 48, to: 56, promotion: 'q' })
    expect(moveFromUi(std, 'a7', 'a8', 'n')).toEqual({ from: 48, to: 56, promotion: 'n' })
    expect(moveFromUi(std, 'a7', 'a8')).toBeNull()
    expect(moveFromUi(std, 'a7', 'a8', 'k')).toBeNull()
    const anti = P('antichess', '8/P7/8/8/8/8/7r/8 w - - 0 1')
    expect(moveFromUi(anti, 'a7', 'a8', 'k')).toEqual({ from: 48, to: 56, promotion: 'k' })
  })

  it('plain moves and bad squares', () => {
    const pos = startPosition('standard')
    expect(moveFromUi(pos, 'e2', 'e4')).toEqual({ from: 12, to: 28 })
    expect(moveFromUi(pos, 'e2', 'e5')).toBeNull()
    expect(moveFromUi(pos, 'z9', 'e5')).toBeNull()
    expect(uiDests(pos).get('e2')).toEqual(['e3', 'e4'])
    expect(uiDests(pos).get('a1')).toBeUndefined()
  })

  it('drops are listed separately', () => {
    const pos = P('crazyhouse', '4k3/8/8/8/8/8/8/r3K3[N] w - - 0 1')
    expect(dropDests(pos, 'n').sort()).toEqual(['b1', 'c1', 'd1'])
    expect(dropDests(pos, 'q')).toEqual([])
    expect(uiDests(pos).has('b1')).toBe(false)
  })
})

describe('UCI', () => {
  it('writes castling both ways', () => {
    const pos = P('chess960', '4k3/8/8/8/8/8/8/R3K2R w AH - 0 1')
    const m = parseUci(pos, 'e1g1')!
    expect(moveToUci(pos, m, false)).toBe('e1g1')
    expect(moveToUci(pos, m, true)).toBe('e1h1')
    expect(parseUci(pos, 'e1h1')).toEqual(m)
    expect(parseUci(pos, 'e1c1')).toEqual(parseUci(pos, 'e1a1'))
  })

  it('writes promotions and drops', () => {
    const promo = P('standard', '8/P7/8/8/8/8/8/k6K w - - 0 1')
    expect(moveToUci(promo, parseUci(promo, 'a7a8q')!, false)).toBe('a7a8q')
    expect(parseUci(promo, 'a7a8')).toBeNull()
    const zh = P('crazyhouse', '4k3/8/8/8/8/8/8/4K3[NP] w - - 0 1')
    const n = parseUci(zh, 'N@f3')!
    expect(n).toEqual({ role: 'n', to: 21, drop: true })
    expect(moveToUci(zh, n, false)).toBe('N@f3')
    expect(toSan(zh, n)).toBe('N@f3')
    expect(toSan(zh, parseUci(zh, 'P@e4')!)).toBe('P@e4')
    expect(parseUci(zh, 'P@e1')).toBeNull()
    expect(parseUci(zh, 'Q@e4')).toBeNull()
  })

  it('returns null for illegal or malformed moves', () => {
    const pos = startPosition('standard')
    for (const bad of ['', 'e2e5', 'e1g1', 'xx', 'e2e4q', 'e7e5', 'E2E4']) expect(parseUci(pos, bad), bad).toBeNull()
  })

  it('every legal move round-trips through UCI in every variant', () => {
    for (const v of VARIANTS) {
      const pos = startPosition(v.key, 300)
      for (const chess960 of [false, true]) {
        for (const m of legalMoves(pos)) expect(parseUci(pos, moveToUci(pos, m, chess960))).toEqual(m)
      }
      const next = play(pos, legalMoves(pos)[0])
      for (const m of legalMoves(next)) expect(parseUci(next, moveToUci(next, m, true))).toEqual(m)
    }
  })
})

describe('SAN', () => {
  it('disambiguates', () => {
    const files = P('standard', '4k3/8/8/8/8/8/8/N1N1K3 w - - 0 1')
    expect(toSan(files, parseUci(files, 'a1b3')!)).toBe('Nab3')
    const ranks = P('standard', '4k3/8/8/N7/8/8/8/N3K3 w - - 0 1')
    expect(toSan(ranks, parseUci(ranks, 'a5b3')!)).toBe('N5b3')
    const both = P('standard', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1')
    expect(toSan(both, parseUci(both, 'a1a8')!)).toBe('Ra8+') // no disambiguation needed
  })

  it('marks atomic explosions and checks by the atomic rules', () => {
    const pos = P('atomic', '4k3/8/8/8/8/8/2K5/4R3 w - - 0 1')
    expect(toSan(pos, parseUci(pos, 'e1e7')!)).toBe('Re7+')
    const adjacent = P('atomic', '8/8/8/8/8/3k4/3K4/R7 w - - 0 1')
    expect(toSan(adjacent, parseUci(adjacent, 'a1a3')!)).toBe('Ra3')
  })

  it('never adds + or # in antichess', () => {
    const pos = P('antichess', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1')
    for (const m of legalMoves(pos)) expect(toSan(pos, m)).not.toMatch(/[+#]/)
  })
})
