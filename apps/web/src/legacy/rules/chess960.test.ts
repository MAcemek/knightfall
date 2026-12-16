import { describe, expect, it } from 'vitest'
import { chess960BackRank, startPosition, toFen } from './index.ts'

describe('Chess960 starting positions', () => {
  it('index 518 is the normal setup', () => {
    const a = startPosition('chess960', 518)
    const b = startPosition('standard')
    expect(a.board).toEqual(b.board)
    expect(a.castling).toEqual(b.castling)
    expect(toFen(a)).toBe(toFen(b))
  })

  it('index 0 has BBQNNRKR on the back rank', () => {
    expect(chess960BackRank(0)).toBe('BBQNNRKR')
    const pos = startPosition('chess960', 0)
    const white = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => pos.board[i]!.role.toUpperCase()).join('')
    expect(white).toBe('BBQNNRKR')
    const black = [56, 57, 58, 59, 60, 61, 62, 63].map((i) => pos.board[i]!.role.toUpperCase()).join('')
    expect(black).toBe('BBQNNRKR')
  })

  it('all 960 indices are legal, distinct setups', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 960; i++) {
      const rank = chess960BackRank(i)
      expect(rank).toHaveLength(8)
      expect([...rank].sort().join('')).toBe('BBKNNQRR')
      const bishops = [...rank].map((c, f) => (c === 'B' ? f : -1)).filter((f) => f >= 0)
      expect(bishops[0] % 2).not.toBe(bishops[1] % 2)
      const rooks = [...rank].map((c, f) => (c === 'R' ? f : -1)).filter((f) => f >= 0)
      const king = rank.indexOf('K')
      expect(rooks[0]).toBeLessThan(king)
      expect(rooks[1]).toBeGreaterThan(king)
      seen.add(rank)
      const pos = startPosition('chess960', i)
      expect(pos.castling.w).toEqual(rooks)
      expect(pos.castling.b).toEqual(rooks.map((f) => f + 56))
    }
    expect(seen.size).toBe(960)
  })

  it('picks a random setup when no index is given', () => {
    const pos = startPosition('chess960')
    expect(pos.castling.w).toHaveLength(2)
  })
})
