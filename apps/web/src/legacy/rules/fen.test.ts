import { describe, expect, it } from 'vitest'
import { VARIANTS, displayFen, legalMoves, parseFen, play, startPosition, toFen } from './index.ts'
import type { VariantKey } from './index.ts'

const SAMPLES: [VariantKey, string][] = [
  ['standard', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
  ['standard', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'],
  ['standard', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 3 17'],
  ['crazyhouse', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[] w KQkq - 0 1'],
  ['crazyhouse', 'r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[Nnp] b KQkq - 0 3'],
  ['crazyhouse', '4k3/1Q~6/8/8/4b3/8/Kpp5/8[QPp] b - - 0 1'],
  ['chess960', 'bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w KQkq - 0 1'],
  ['chess960', '4k3/8/8/8/8/8/8/RK5R w AH - 0 1'],
  ['kingOfTheHill', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
  ['threeCheck', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 3+3 0 1'],
  ['threeCheck', 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 1+2 5 20'],
  ['antichess', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1'],
  ['atomic', 'rn1qkb1r/p5pp/2p5/3p4/N3P3/5P2/PPP4P/R1BQK3 w Qkq - 0 1'],
  ['horde', 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1'],
  ['racingKings', '8/8/8/8/8/8/krbnNBRK/qrbnNBRQ w - - 0 1'],
]

describe('FEN round trips', () => {
  for (const [variant, fen] of SAMPLES) {
    it(`${variant}: ${fen}`, () => {
      const pos = parseFen(variant, fen)
      expect(pos).not.toBeNull()
      const written = toFen(pos!)
      const again = parseFen(variant, written)
      expect(again).toEqual(pos)
      expect(toFen(again!)).toBe(written)
    })
  }

  it('writes the standard start position exactly', () => {
    expect(toFen(startPosition('standard'))).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
    expect(toFen(startPosition('threeCheck'))).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 3+3 0 1')
    expect(toFen(startPosition('crazyhouse'))).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[] w KQkq - 0 1')
  })

  it('round-trips every start position and positions reached by play', () => {
    for (const v of VARIANTS) {
      let pos = startPosition(v.key, 123)
      for (let i = 0; i < 12; i++) {
        const moves = legalMoves(pos)
        if (!moves.length) break
        pos = play(pos, moves[(i * 7) % moves.length])
        const back = parseFen(v.key, toFen(pos))
        expect(back, `${v.key} ${toFen(pos)}`).toEqual(pos)
      }
    }
  })

  it('accepts 4-field EPDs, with default clocks', () => {
    const pos = parseFen('standard', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -')
    expect(pos?.halfmoves).toBe(0)
    expect(pos?.fullmoves).toBe(1)
    const three = parseFen('threeCheck', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 1+1')
    expect(three?.checksLeft).toEqual({ w: 1, b: 1 })
  })

  it('reads castling as X-FEN and as Shredder letters', () => {
    const x = parseFen('chess960', '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1')!
    expect(x.castling.w).toEqual([0, 7])
    const sh = parseFen('chess960', 'bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 0 1')!
    expect(sh.castling.w).toEqual([5, 7])
    expect(sh.castling.b).toEqual([61, 63])
    const outer = parseFen('chess960', 'r2rk2r/8/8/8/8/8/8/R2RK2R w KQkq - 0 1')!
    expect(outer.castling.w).toEqual([0, 7])
    const inner = parseFen('chess960', 'r2rk2r/8/8/8/8/8/8/R2RK2R w DHdh - 0 1')!
    expect(inner.castling.w).toEqual([3, 7])
    expect(toFen(inner)).toContain(' KDkd - ')
  })

  it('reads three-check counters in both forms', () => {
    expect(parseFen('threeCheck', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 2+3 0 1')!.checksLeft).toEqual({ w: 2, b: 3 })
    expect(parseFen('threeCheck', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1 +1+2')!.checksLeft).toEqual({ w: 2, b: 1 })
    expect(parseFen('threeCheck', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')!.checksLeft).toEqual({ w: 3, b: 3 })
  })

  it('reads crazyhouse pockets in brackets and as a ninth rank, with promoted pieces', () => {
    const a = parseFen('crazyhouse', '4k3/1Q~6/8/8/4b3/8/Kpp5/8/Qn b - - 0 1')!
    const b = parseFen('crazyhouse', '4k3/1Q~6/8/8/4b3/8/Kpp5/8[Qn] b - - 0 1')!
    expect(a).toEqual(b)
    expect(a.pockets!.w.q).toBe(1)
    expect(a.pockets!.b.n).toBe(1)
    expect(a.board[49]?.promoted).toBe(true)
    expect(toFen(a)).toContain('1Q~6')
    expect(toFen(a)).toContain('[Qn]')
  })

  it('displayFen has only the board, the turn and filler fields', () => {
    const pos = parseFen('crazyhouse', 'r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[Nnp] b KQkq - 0 3')!
    expect(displayFen(pos)).toBe('r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b - - 0 1')
    const promoted = parseFen('crazyhouse', '4k3/1Q~6/8/8/4b3/8/Kpp5/8/ b - -')!
    expect(displayFen(promoted)).toBe('4k3/1Q6/8/8/4b3/8/Kpp5/8 b - - 0 1')
  })
})

describe('bad FEN input', () => {
  const OK = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  const bad: [VariantKey, string][] = [
    ['standard', ''],
    ['standard', 'garbage'],
    ['standard', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP w KQkq - 0 1'],
    ['standard', 'rnbqkbnr/pppppppp/9/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
    ['standard', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN w KQkq - 0 1'],
    ['standard', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNX w KQkq - 0 1'],
    ['standard', OK.replace(' w ', ' x ')],
    ['standard', OK.replace('KQkq', 'KQxq')],
    ['standard', OK.replace(' - 0 1', ' e5 0 1')],
    ['standard', OK.replace(' - 0 1', ' z3 0 1')],
    ['standard', OK.replace(' 0 1', ' x 1')],
    ['standard', OK + ' extra'],
    ['standard', '8/8/8/8/8/8/8/8 w - - 0 1'],
    ['standard', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKKNR w KQkq - 0 1'],
    ['standard', 'Pnbqkbnr/pppppppp/8/8/8/8/1PPPPPPP/RNBQKBNR w KQkq - 0 1'],
    ['standard', OK.replace('rnbq', 'rn~bq')],
    ['standard', OK.replace('RNBQKBNR', 'RNBQKBNR[]')],
    ['standard', OK.replace(' - 0 1', ' - 3+3 0 1')],
    ['crazyhouse', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[X] w KQkq - 0 1'],
    ['crazyhouse', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[K] w KQkq - 0 1'],
    ['crazyhouse', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[ w KQkq - 0 1'],
    ['threeCheck', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 9+9 0 1'],
    ['horde', OK],
    ['racingKings', '8/8/8/8/8/8/8/8 w - - 0 1'],
  ]
  for (const [variant, fen] of bad) {
    it(`${variant} rejects ${JSON.stringify(fen)}`, () => {
      expect(parseFen(variant, fen)).toBeNull()
    })
  }
  it('never throws on odd input', () => {
    for (const s of ['[', ']', '/', '//////// w - -', '~~~~ w - -', '8/8/8/8/8/8/8/8/8/8 w - -']) {
      expect(() => parseFen('crazyhouse', s)).not.toThrow()
      expect(parseFen('crazyhouse', s)).toBeNull()
    }
    expect(parseFen('standard', undefined as unknown as string)).toBeNull()
  })
})
