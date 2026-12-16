import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { legalMoves, moveToUci, startPosition, toFen, toSan, play } from './index.ts'

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('cross-check against chess.js', () => {
  it('agrees on moves, SAN and FEN over 40 seeded random games', () => {
    let plies = 0
    for (let game = 0; game < 40; game++) {
      const rand = mulberry32(1000 + game)
      const js = new Chess()
      let pos = startPosition('standard')
      for (let ply = 0; ply < 120; ply++) {
        const jsSan = js.moves()
        const mine = legalMoves(pos)
        const mySan = mine.map((m) => toSan(pos, m))
        expect([...mySan].sort(), `game ${game} ply ${ply} SAN set ${toFen(pos)}`).toEqual([...jsSan].sort())
        if (jsSan.length === 0) break
        // The slow verbose listing gives the UCI sets; compare them on a sample of plies.
        if (ply % 24 === 0) {
          const jsUci = js.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? '')).sort()
          const myUci = mine.map((m) => moveToUci(pos, m, false)).sort()
          expect(myUci, `game ${game} ply ${ply} UCI set ${toFen(pos)}`).toEqual(jsUci)
        }
        const i = Math.floor(rand() * mine.length)
        const m = mine[i]
        const jm = js.move(mySan[i])
        expect(jm.from + jm.to + (jm.promotion ?? ''), `game ${game} ply ${ply} move`).toBe(
          moveToUci(pos, m, false),
        )
        pos = play(pos, m)
        const a = toFen(pos).split(' ')
        const b = js.fen().split(' ')
        if (b[3] === '-') a[3] = '-'
        expect(a.join(' '), `game ${game} ply ${ply} FEN`).toBe(b.join(' '))
        plies++
      }
    }
    expect(plies).toBeGreaterThan(2000)
  }, 60000)
})
