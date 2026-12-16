import { describe, expect, it } from 'vitest'
import { parseFen } from './index.ts'
import type { VariantKey } from './index.ts'
import { perft } from './perftUtil.ts'

// Perft counts are published test data from python-chess (examples/perft) and chessprogramming.org; only the numbers are used.

const deep = !!(globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
  ?.PERFT_DEEP

interface Case {
  name: string
  variant: VariantKey
  fen: string
  counts: number[] // index 0 = depth 1
  deepFrom?: number // depths (1-based) at or beyond this are deep-only
}

const STD_START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const KIWIPETE = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -'

const cases: Case[] = [
  { name: 'standard start', variant: 'standard', fen: STD_START, counts: [20, 400, 8902, 197281], deepFrom: 4 },
  { name: 'standard kiwipete', variant: 'standard', fen: KIWIPETE, counts: [48, 2039, 97862], deepFrom: 3 },
  {
    name: 'chess960 A',
    variant: 'chess960',
    fen: 'bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf -',
    counts: [21, 528, 12189, 326672],
    deepFrom: 4,
  },
  {
    name: 'chess960 B',
    variant: 'chess960',
    fen: '2nnrbkr/p1qppppp/8/1ppb4/6PP/3PP3/PPP2P2/BQNNRBKR w HEhe -',
    counts: [21, 807, 18002],
  },
  {
    name: 'three-check kiwipete',
    variant: 'threeCheck',
    fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 1+1',
    counts: [48, 2039, 97848],
    deepFrom: 3,
  },
  {
    name: 'three-check rooks',
    variant: 'threeCheck',
    fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 1+1',
    counts: [26, 562, 13410],
  },
  { name: 'atomic start', variant: 'atomic', fen: STD_START, counts: [20, 400, 8902] },
  {
    name: 'atomic B',
    variant: 'atomic',
    fen: 'rn2kb1r/1pp1p2p/p2q1pp1/3P4/2P3b1/4PN2/PP3PPP/R2QKB1R b KQkq -',
    counts: [40, 1238, 45237],
  },
  {
    name: 'atomic C',
    variant: 'atomic',
    fen: 'rn1qkb1r/p5pp/2p5/3p4/N3P3/5P2/PPP4P/R1BQK3 w Qkq -',
    counts: [28, 833, 23353],
  },
  { name: 'atomic D', variant: 'atomic', fen: '8/8/8/8/8/8/2k5/rR4KR w KQ -', counts: [18, 180, 4364, 61401] },
  {
    name: 'atomic E',
    variant: 'atomic',
    fen: 'r3k1rR/5K2/8/8/8/8/8/8 b kq -',
    counts: [25, 282, 6753, 98729],
    deepFrom: 4,
  },
  { name: 'atomic F', variant: 'atomic', fen: 'Rr2k1rR/3K4/3p4/8/8/8/7P/8 w kq -', counts: [21, 465, 10631] },
  {
    name: 'crazyhouse full pockets',
    variant: 'crazyhouse',
    fen: '2k5/8/8/8/8/8/8/4K3[QRBNPqrbnp] w - -',
    counts: [301, 75353],
    deepFrom: 2,
  },
  {
    name: 'crazyhouse Qn',
    variant: 'crazyhouse',
    fen: '2k5/8/8/8/8/8/8/4K3[Qn] w - -',
    counts: [67, 3083, 88634],
    deepFrom: 3,
  },
  {
    name: 'crazyhouse middlegame',
    variant: 'crazyhouse',
    fen: 'r1bqk2r/pppp1ppp/2n1p3/4P3/1b1Pn3/2NB1N2/PPP2PPP/R1BQK2R[] b KQkq -',
    counts: [42, 1347, 58057],
    deepFrom: 3,
  },
  {
    name: 'crazyhouse ninth rank',
    variant: 'crazyhouse',
    fen: '4k3/1Q~6/8/8/4b3/8/Kpp5/8/ b - -',
    counts: [20, 360, 5445],
  },
  {
    name: 'crazyhouse QPp',
    variant: 'crazyhouse',
    fen: '2rn1b1r/1pp2n1p/B1PBk1pP/5p1P/P5p1/2P2RP1/RP1QNP2/1NBK4[QPp] w - -',
    counts: [99, 3932],
  },
  {
    name: 'antichess start',
    variant: 'antichess',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - -',
    counts: [20, 400, 8067, 153299],
    deepFrom: 4,
  },
  { name: 'antichess pawns A', variant: 'antichess', fen: '8/1p6/8/8/8/8/P7/8 w - -', counts: [2, 4, 4, 3, 1, 0] },
  {
    name: 'antichess pawns B',
    variant: 'antichess',
    fen: '8/2p5/8/8/8/8/P7/8 w - -',
    counts: [2, 4, 4, 4, 4, 4, 4, 4, 12, 36, 312, 2557],
  },
  {
    name: 'horde start',
    variant: 'horde',
    fen: 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1',
    counts: [8, 128, 1274, 23310],
  },
  {
    name: 'horde B',
    variant: 'horde',
    fen: '4k3/pp4q1/3P2p1/8/P3PP2/PPP2r2/PPP5/PPPP4 b - -',
    counts: [30, 241, 6633, 56539],
    deepFrom: 4,
  },
  {
    name: 'horde C',
    variant: 'horde',
    fen: 'k7/5p2/4p2P/3p2P1/2p2P2/1p2P2P/p2P2P1/2P2P2 w - -',
    counts: [13, 172, 2205, 33781],
  },
  { name: 'racing kings start', variant: 'racingKings', fen: '8/8/8/8/8/8/krbnNBRK/qrbnNBRQ w - - 0 1', counts: [21, 421, 11264] },
  { name: 'racing kings B', variant: 'racingKings', fen: '4brn1/2K2k2/8/8/8/8/8/8 w - -', counts: [6, 33, 178, 3151, 12981] },
  { name: 'racing kings C', variant: 'racingKings', fen: '8/8/1rk4K/8/8/8/2bnNBR1/qrbnNBRQ b - -', counts: [36, 697, 26592] },
]

for (const c of cases) {
  const fast = c.counts.map((n, i) => ({ depth: i + 1, n })).filter((x) => !c.deepFrom || x.depth < c.deepFrom)
  const slow = c.counts.map((n, i) => ({ depth: i + 1, n })).filter((x) => c.deepFrom && x.depth >= c.deepFrom)
  describe(`perft ${c.name}`, () => {
    const pos = parseFen(c.variant, c.fen)
    it('parses', () => {
      expect(pos).not.toBeNull()
    })
    for (const { depth, n } of fast) {
      it(`depth ${depth} = ${n}`, () => {
        expect(perft(pos!, depth)).toBe(n)
      })
    }
  })
  if (slow.length) {
    describe.skipIf(!deep)(`perft deep ${c.name}`, () => {
      const pos = parseFen(c.variant, c.fen)
      for (const { depth, n } of slow) {
        it(`depth ${depth} = ${n}`, () => {
          expect(perft(pos!, depth)).toBe(n)
        })
      }
    })
  }
}
