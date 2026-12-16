import { describe, expect, it } from 'vitest'
import {
  checkSquare,
  isCheck,
  legalMoves,
  outcome,
  parseFen,
  parseUci,
  play,
  positionKey,
  promotionRoles,
  reasonText,
  startPosition,
  toFen,
  toSan,
} from './index.ts'
import type { Move, Position, VariantKey } from './index.ts'

const P = (variant: VariantKey, fen: string): Position => {
  const pos = parseFen(variant, fen)
  if (!pos) throw new Error(`bad fen ${fen}`)
  return pos
}
const U = (pos: Position, uci: string): Move => {
  const m = parseUci(pos, uci)
  if (!m) throw new Error(`illegal ${uci} in ${toFen(pos)}`)
  return m
}
const go = (pos: Position, ...ucis: string[]): Position => ucis.reduce((p, u) => play(p, U(p, u)), pos)
const ucis = (pos: Position): string[] =>
  legalMoves(pos)
    .map((m) => ('drop' in m ? `${m.role}@${m.to}` : `${m.from}-${m.to}${m.promotion ?? ''}`))
    .sort()

describe('standard', () => {
  it('checkmate', () => {
    const pos = P('standard', 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')
    expect(legalMoves(pos)).toEqual([])
    expect(outcome(pos)).toEqual({ winner: 'b', reason: 'checkmate' })
    expect(reasonText('checkmate', 'b')).toBe('Black won by checkmate')
    expect(isCheck(pos)).toBe(true)
    expect(checkSquare(pos)).toBe(4)
  })

  it('stalemate', () => {
    const pos = P('standard', '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')
    expect(legalMoves(pos)).toEqual([])
    expect(isCheck(pos)).toBe(false)
    expect(checkSquare(pos)).toBeNull()
    expect(outcome(pos)).toEqual({ winner: null, reason: 'stalemate' })
    expect(reasonText('stalemate', null)).toBe('Draw by stalemate')
  })

  it('insufficient material', () => {
    const dead = [
      '8/8/8/4k3/8/8/3K4/8 w - - 0 1',
      '8/8/8/4k3/8/8/3KB3/8 w - - 0 1',
      '8/8/8/4k3/8/8/3KN3/8 b - - 0 1',
      '2b5/8/8/4k3/8/8/3KB3/8 w - - 0 1', // bishops on the same colour
    ]
    for (const fen of dead) expect(outcome(P('standard', fen)), fen).toEqual({ winner: null, reason: 'insufficient' })
    const alive = [
      '3b4/8/8/4k3/8/8/3KB3/8 w - - 0 1', // opposite-colour bishops
      '8/8/8/4k1n1/8/8/3KN3/8 w - - 0 1',
      '8/8/8/4k3/8/8/3KP3/8 w - - 0 1',
      '8/8/8/4k3/8/8/3KR3/8 w - - 0 1',
      '8/8/8/4k3/8/8/3KBB2/8 w - - 0 1',
    ]
    for (const fen of alive) expect(outcome(P('standard', fen)), fen).toBeNull()
    expect(outcome(P('chess960', '8/8/8/4k3/8/8/3K4/8 w - - 0 1'))?.reason).toBe('insufficient')
  })

  it('fifty moves', () => {
    expect(outcome(P('standard', '8/8/8/4k3/8/8/3K4/R7 w - - 100 80'))).toEqual({ winner: null, reason: 'fiftyMoves' })
    expect(outcome(P('standard', '8/8/8/4k3/8/8/3K4/R7 w - - 99 80'))).toBeNull()
    // checkmate beats the clock
    expect(outcome(P('standard', 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 100 3'))?.reason).toBe('checkmate')
    // still playable at the clock limit
    expect(legalMoves(P('standard', '8/8/8/4k3/8/8/3K4/R7 w - - 100 80')).length).toBeGreaterThan(0)
  })

  it('en passant, promotion and castling work together', () => {
    let pos = startPosition('standard')
    pos = go(pos, 'e2e4', 'a7a6', 'e4e5', 'd7d5')
    expect(toFen(pos)).toContain(' d6 ')
    expect(toSan(pos, U(pos, 'e5d6'))).toBe('exd6')
    const castle = P('standard', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    expect(toSan(castle, U(castle, 'e1g1'))).toBe('O-O')
    expect(toSan(castle, U(castle, 'e1c1'))).toBe('O-O-O')
    const promo = P('standard', '4k3/P7/8/8/8/8/8/4K3 w - - 0 1')
    expect(toSan(promo, U(promo, 'a7a8q'))).toBe('a8=Q+')
  })

  it('repetition key ignores clocks and unusable en passant squares', () => {
    const a = go(startPosition('standard'), 'e2e4')
    const b = P('standard', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 7 40')
    expect(positionKey(a)).toBe(positionKey(b))
    expect(positionKey(a)).not.toBe(positionKey(startPosition('standard')))
  })
})

describe('king of the hill', () => {
  it('a king stepping into the centre wins and ends the game', () => {
    const pos = P('kingOfTheHill', '4k3/8/8/8/8/4K3/8/8 w - - 0 1')
    expect(outcome(pos)).toBeNull()
    const m = U(pos, 'e3e4')
    expect(legalMoves(pos)).toContainEqual(m)
    const after = play(pos, m)
    expect(legalMoves(after)).toEqual([])
    expect(outcome(after)).toEqual({ winner: 'w', reason: 'kingInCenter' })
    expect(reasonText('kingInCenter', 'b')).toBe('Black won: king in the centre')
    expect(toSan(pos, m)).toBe('Ke4#')
  })

  it('all four centre squares count, for either colour', () => {
    for (const sq of ['d4', 'e4', 'd5', 'e5']) {
      const rows = ['8', '8', '8', '8', '8', '8', '8', '8']
      const rank = Number(sq[1])
      const file = sq.charCodeAt(0) - 97
      const row = ['1', '1', '1', '1', '1', '1', '1', '1']
      row[file] = 'k'
      rows[8 - rank] = row.join('').replace(/1+/g, (s) => String(s.length))
      rows[7] = '4K3'
      if (rank === 1) continue
      const pos = P('kingOfTheHill', `${rows.join('/')} w - - 0 1`)
      expect(outcome(pos), sq).toEqual({ winner: 'b', reason: 'kingInCenter' })
      expect(legalMoves(pos)).toEqual([])
    }
  })

  it('has no insufficient-material draw (a bare king can still reach the hill)', () => {
    expect(outcome(P('kingOfTheHill', '8/8/8/8/8/8/k7/4K3 w - - 0 1'))).toBeNull()
  })
})

describe('three-check', () => {
  it('the third check wins at once', () => {
    const pos = P('threeCheck', '4k3/8/8/8/8/8/R7/4K3 w - - 1+3 0 1')
    const after = play(pos, U(pos, 'a2a8'))
    expect(after.checksLeft).toEqual({ w: 0, b: 3 })
    expect(outcome(after)).toEqual({ winner: 'w', reason: 'threeChecks' })
    expect(legalMoves(after)).toEqual([])
    expect(reasonText('threeChecks', 'w')).toBe('White won: three checks')
  })

  it('each check uses one up, and quiet moves do not', () => {
    const pos = P('threeCheck', '4k3/8/8/8/8/8/R7/4K3 w - - 3+3 0 1')
    expect(play(pos, U(pos, 'a2a8')).checksLeft).toEqual({ w: 2, b: 3 })
    expect(play(pos, U(pos, 'a2a3')).checksLeft).toEqual({ w: 3, b: 3 })
    expect(outcome(pos)).toBeNull()
  })

  it('checkmate still wins, and a bare-king position is drawn', () => {
    const mate = P('threeCheck', 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 3+3 1 3')
    expect(outcome(mate)).toEqual({ winner: 'b', reason: 'checkmate' })
    expect(outcome(P('threeCheck', '8/8/8/4k3/8/8/3K4/8 w - - 3+3 0 1'))?.reason).toBe('insufficient')
  })
})

describe('antichess', () => {
  it('capturing is compulsory (any capture will do)', () => {
    const pos = P('antichess', '4k3/8/8/3p4/4P3/8/8/R7 w - - 0 1')
    const moves = legalMoves(pos)
    expect(moves).toHaveLength(1)
    expect(toSan(pos, moves[0])).toBe('exd5')
    const two = P('antichess', '4k3/8/8/3p4/4P3/5P2/8/R7 b - - 0 1')
    expect(legalMoves(two).every((m) => !('drop' in m) && two.board[m.to] !== null)).toBe(true)
  })

  it('losing every piece wins', () => {
    const pos = P('antichess', '8/8/8/3p4/4P3/8/8/8 w - - 0 1')
    const after = go(pos, 'e4d5')
    expect(outcome(after)).toEqual({ winner: 'b', reason: 'noPieces' })
    expect(legalMoves(after)).toEqual([])
    expect(reasonText('noPieces', 'b')).toBe('Black won: lost all pieces')
  })

  it('having no legal move wins', () => {
    const pos = P('antichess', '8/8/8/8/8/p7/P7/8 w - - 0 1')
    expect(legalMoves(pos)).toEqual([])
    expect(outcome(pos)).toEqual({ winner: 'w', reason: 'stalemate' })
    expect(reasonText('stalemate', 'w')).toBe('White won: no legal moves')
  })

  it('kings are plain pieces: no check, no castling, pawns may promote to a king', () => {
    const pos = P('antichess', 'k7/8/8/8/8/8/8/R3K3 b - - 0 1')
    expect(isCheck(pos)).toBe(false)
    expect(checkSquare(pos)).toBeNull()
    expect(legalMoves(pos).length).toBeGreaterThan(0)
    const castle = P('antichess', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    expect(legalMoves(castle).some((m) => !('drop' in m) && castle.board[m.to]?.role === 'r' && castle.board[m.from]?.role === 'k')).toBe(false)
    expect(castle.castling).toEqual({ w: [], b: [] })
    const promo = P('antichess', '8/P7/8/8/8/8/7r/8 w - - 0 1')
    const roles = legalMoves(promo).map((m) => ('drop' in m ? '' : m.promotion))
    expect(roles.sort()).toEqual(['b', 'k', 'n', 'q', 'r'])
    expect(promotionRoles('antichess')).toEqual(['q', 'r', 'b', 'n', 'k'])
    expect(promotionRoles('standard')).toEqual(['q', 'r', 'b', 'n'])
    expect(toSan(promo, U(promo, 'a7a8k'))).toBe('a8=K')
  })

  it('a king can be captured', () => {
    const pos = P('antichess', 'k7/8/8/8/8/8/8/R3K3 w - - 0 1')
    const moves = legalMoves(pos)
    expect(moves).toHaveLength(1) // the capture is forced
    expect(outcome(go(pos, 'a1a8'))).toEqual({ winner: 'b', reason: 'noPieces' })
  })
})

describe('atomic', () => {
  it('blowing up the enemy king wins', () => {
    const pos = P('atomic', '4k3/3p4/8/8/8/8/8/3RK3 w - - 0 1')
    const m = U(pos, 'd1d7')
    const after = play(pos, m)
    expect(after.board[60]).toBeNull() // king gone
    expect(after.board[51]).toBeNull() // capture square emptied
    expect(after.board[3]).toBeNull()
    expect(outcome(after)).toEqual({ winner: 'w', reason: 'explosion' })
    expect(legalMoves(after)).toEqual([])
    expect(toSan(pos, m)).toBe('Rxd7#')
  })

  it('explosions spare pawns next to the capture and take other pieces of both colours', () => {
    const pos = P('atomic', '4k3/8/8/2np4/1P1PP3/8/8/R3K2R w - - 0 1')
    // white pawn takes the d5 pawn
    const after = go(pos, 'e4d5')
    expect(after.board[35]).toBeNull() // d5 (index 35) emptied; d4 is index 27
    expect(after.board[34]).toBeNull() // knight c5 exploded
    expect(after.board[27]?.role).toBe('p') // pawn d4 survives
    expect(after.board[25]?.role).toBe('p') // b4 pawn not adjacent, survives
  })

  it('kings can never capture', () => {
    const pos = P('atomic', '4k3/8/8/8/8/8/3p4/4K3 w - - 0 1')
    expect(legalMoves(pos).some((m) => !('drop' in m) && m.to === 11)).toBe(false)
    const std = P('standard', '4k3/8/8/8/8/8/3p4/4K3 w - - 0 1')
    expect(legalMoves(std).some((m) => !('drop' in m) && m.to === 11)).toBe(true)
  })

  it('you cannot blow up your own king', () => {
    const pos = P('atomic', '4k3/8/8/8/8/8/3p4/3QK3 w - - 0 1')
    expect(legalMoves(pos).some((m) => !('drop' in m) && m.from === 3 && m.to === 11)).toBe(false)
  })

  it('kings next to each other are not in check', () => {
    const pos = P('atomic', '4r3/8/8/8/8/8/4Kk2/8 w - - 0 1')
    expect(isCheck(pos)).toBe(false)
    expect(checkSquare(pos)).toBeNull()
    expect(isCheck(P('standard', '4r3/8/8/8/8/8/4Kk2/8 w - - 0 1'))).toBe(true)
  })

  it('en passant explodes around the square the pawn lands on', () => {
    const pos = P('atomic', '4k3/8/8/2nPp3/8/8/8/4K3 w - e6 0 1')
    const after = go(pos, 'd5e6')
    expect(after.board[44]).toBeNull() // e6 emptied
    expect(after.board[36]).toBeNull() // captured pawn e5
    expect(after.board[34]?.role).toBe('n') // c5 knight is two files away from e6
    const nearby = P('atomic', '4k3/8/3n4/3Pp3/8/8/8/4K3 w - e6 0 1')
    expect(go(nearby, 'd5e6').board[43]).toBeNull() // knight on d6 exploded
  })

  it('checkmate still wins, check is as standard', () => {
    const mate = P('atomic', 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')
    expect(outcome(mate)).toEqual({ winner: 'b', reason: 'checkmate' })
  })

  it('a capture that removes the checking piece answers the check', () => {
    // black rook checks along the e-file; Bxd... white may explode it by capturing next to it
    const pos = P('atomic', '4r1k1/8/8/8/8/2n5/1B6/4K3 w - - 0 1')
    expect(isCheck(pos)).toBe(true)
    // Bxc3 explodes c3 and its neighbours but not the rook on e8: still check, so illegal
    expect(legalMoves(pos).some((m) => !('drop' in m) && m.from === 9 && m.to === 18)).toBe(false)
  })
})

describe('horde', () => {
  it('white has no king and is never in check', () => {
    const pos = startPosition('horde')
    expect(isCheck(pos)).toBe(false)
    expect(checkSquare(pos)).toBeNull()
    expect(legalMoves(pos)).toHaveLength(8)
  })

  it('first-rank pawns may advance two squares, without giving en passant', () => {
    const pos = P('horde', '4k3/8/8/8/8/8/8/P7 w - - 0 1')
    expect(ucis(pos)).toEqual(['0-16', '0-8'])
    expect(go(pos, 'a1a3').epSquare).toBeNull()
    const normal = P('horde', '4k3/8/8/8/8/8/P7/8 w - - 0 1')
    expect(go(normal, 'a2a4').epSquare).toBe(16)
  })

  it('black wins when the horde is gone', () => {
    const pos = P('horde', '4k3/8/8/8/8/8/8/8 b - - 0 1')
    expect(outcome(pos)).toEqual({ winner: 'b', reason: 'hordeDestroyed' })
    expect(legalMoves(pos)).toEqual([])
    const capture = P('horde', '4k3/8/8/8/8/1p6/P7/8 b - - 0 1')
    expect(outcome(go(capture, 'b3a2'))).toEqual({ winner: 'b', reason: 'hordeDestroyed' })
    expect(reasonText('hordeDestroyed', 'b')).toBe('Black won: the horde is destroyed')
  })

  it('white wins by checkmate, and stalemate is a draw', () => {
    expect(outcome(P('horde', '7k/5Q2/5Q2/8/8/8/8/8 b - - 0 1'))).toEqual({ winner: 'w', reason: 'checkmate' })
    expect(outcome(P('horde', '7k/8/6Q1/8/8/8/8/8 b - - 0 1'))).toEqual({ winner: null, reason: 'stalemate' })
    // a blocked white pawn: white to move with nothing to move is a stalemate too
    expect(outcome(P('horde', '4k3/8/8/8/8/p7/P7/8 w - - 0 1'))).toEqual({ winner: null, reason: 'stalemate' })
  })
})

describe('racing kings', () => {
  const rank8 = (pos: Position): boolean => pos.board.some((p, i) => p?.role === 'k' && i >= 56)

  it('no move may give check', () => {
    const fen = '8/8/8/8/8/8/1k6/R3K3 w - - 0 1'
    const std = P('standard', fen)
    const racing = P('racingKings', fen)
    const rb1 = (pos: Position): boolean => legalMoves(pos).some((m) => !('drop' in m) && m.from === 0 && m.to === 1)
    expect(rb1(std)).toBe(true)
    expect(rb1(racing)).toBe(false)
  })

  it('white reaching the eighth rank wins when black cannot follow', () => {
    const pos = P('racingKings', '8/6K1/8/8/8/8/8/k7 w - - 0 1')
    const after = go(pos, 'g7g8')
    expect(rank8(after)).toBe(true)
    expect(legalMoves(after)).toEqual([])
    expect(outcome(after)).toEqual({ winner: 'w', reason: 'raceWon' })
    expect(reasonText('raceWon', 'w')).toBe('White won: king reached the last rank')
  })

  it('black gets one more move; following White there is a draw', () => {
    const pos = P('racingKings', '8/1k4K1/8/8/8/8/8/8 w - - 0 1')
    const after = go(pos, 'g7g8')
    expect(outcome(after)).toBeNull()
    expect(legalMoves(after).length).toBeGreaterThan(0)
    const drawn = go(after, 'b7b8')
    expect(outcome(drawn)).toEqual({ winner: null, reason: 'raceDraw' })
    expect(legalMoves(drawn)).toEqual([])
    expect(reasonText('raceDraw', null)).toBe('Draw: both kings reached the last rank')
    // not following loses
    const lost = go(after, 'b7b6')
    expect(outcome(lost)).toEqual({ winner: 'w', reason: 'raceWon' })
  })

  it('black reaching the eighth rank first wins', () => {
    const pos = P('racingKings', '8/k7/8/8/8/8/6K1/8 b - - 0 1')
    const after = go(pos, 'a7a8')
    expect(outcome(after)).toEqual({ winner: 'b', reason: 'raceWon' })
    expect(legalMoves(after)).toEqual([])
  })

  it('moves never carry + or #', () => {
    const pos = startPosition('racingKings')
    for (const m of legalMoves(pos)) expect(toSan(pos, m)).not.toMatch(/[+#]/)
  })
})

describe('crazyhouse', () => {
  it('pawns cannot be dropped on the first or last rank', () => {
    const pos = P('crazyhouse', '4k3/8/8/8/8/8/8/4K3[P] w - - 0 1')
    const drops = legalMoves(pos).filter((m) => 'drop' in m)
    expect(drops).toHaveLength(48)
    expect(drops.every((m) => m.to >> 3 !== 0 && m.to >> 3 !== 7)).toBe(true)
    const knight = P('crazyhouse', '4k3/8/8/8/8/8/8/4K3[N] w - - 0 1')
    expect(legalMoves(knight).filter((m) => 'drop' in m)).toHaveLength(62)
  })

  it('a drop can block a check, and nothing else answers it', () => {
    const pos = P('crazyhouse', '4k3/8/8/8/8/8/8/r3K3[N] w - - 0 1')
    expect(isCheck(pos)).toBe(true)
    const targets = legalMoves(pos)
      .filter((m) => 'drop' in m)
      .map((m) => m.to)
      .sort((a, b) => a - b)
    expect(targets).toEqual([1, 2, 3])
  })

  it('a drop can give checkmate', () => {
    const pos = P('crazyhouse', '6rk/6pp/8/8/8/8/8/4K3[N] w - - 0 1')
    const m = U(pos, 'N@f7')
    const after = play(pos, m)
    expect(outcome(after)).toEqual({ winner: 'w', reason: 'checkmate' })
    expect(toSan(pos, m)).toBe('N@f7#')
    expect(after.pockets!.w.n).toBe(0)
  })

  it('captures fill the capturer\'s pocket; a captured promoted piece comes back as a pawn', () => {
    const plain = P('crazyhouse', 'q3k3/8/8/8/8/8/8/R3K3[] w - - 0 1')
    expect(go(plain, 'a1a8').pockets!.w).toEqual({ p: 0, n: 0, b: 0, r: 0, q: 1 })
    const promoted = P('crazyhouse', 'q~3k3/8/8/8/8/8/8/R3K3[] w - - 0 1')
    expect(go(promoted, 'a1a8').pockets!.w).toEqual({ p: 1, n: 0, b: 0, r: 0, q: 0 })
    const ep = P('crazyhouse', '4k3/8/8/3pP3/8/8/8/4K3[] w - d6 0 1')
    expect(go(ep, 'e5d6').pockets!.w.p).toBe(1)
  })

  it('a promoted piece is marked, keeps the mark while moving, and drops are plain pieces', () => {
    const pos = P('crazyhouse', '4k3/P7/8/8/8/8/8/4K3[] w - - 0 1')
    const promo = go(pos, 'a7a8q')
    expect(promo.board[56]?.promoted).toBe(true)
    expect(toFen(promo)).toContain('Q~')
    const moved = go(promo, 'e8e7', 'a8a5')
    expect(moved.board[32]?.promoted).toBe(true)
    const drop = go(P('crazyhouse', '4k3/8/8/8/8/8/8/4K3[N] w - - 0 1'), 'N@c3')
    expect(drop.board[18]).toEqual({ color: 'w', role: 'n' })
  })

  it('has no insufficient-material or fifty-move draws', () => {
    expect(outcome(P('crazyhouse', '8/8/8/4k3/8/8/3K4/8[] w - - 100 80'))).toBeNull()
  })

  it('opponent pockets are used on their own turn', () => {
    const pos = P('crazyhouse', '4k3/8/8/8/8/8/8/4K3[Nn] b - - 0 1')
    expect(legalMoves(pos).some((m) => 'drop' in m)).toBe(true)
    expect(go(pos, 'N@c6').pockets!.b.n).toBe(0)
  })
})

describe('chess960 castling', () => {
  it('castles with king and rook ending on the g/c and f/d files', () => {
    const pos = P('chess960', '4k3/8/8/8/8/8/8/1R2K2R w KQ - 0 1')
    const after = go(pos, 'e1h1')
    expect(after.board[6]?.role).toBe('k')
    expect(after.board[5]?.role).toBe('r')
    const long = go(pos, 'e1b1')
    expect(long.board[2]?.role).toBe('k')
    expect(long.board[3]?.role).toBe('r')
    expect(after.castling.w).toEqual([])
  })

  it('a king may not castle through an attacked square, or out of check', () => {
    const attacked = P('chess960', '4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1')
    expect(parseUci(attacked, 'e1g1')).toBeNull()
    const inCheck = P('chess960', '4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1')
    expect(parseUci(inCheck, 'e1g1')).toBeNull()
    expect(parseUci(inCheck, 'e1c1')).toBeNull()
  })

  it('the castling rook may be the only piece in the way of itself', () => {
    const pos = P('chess960', '4k3/8/8/8/8/8/8/5RKR w HF - 0 1')
    // short: king stays on g1, rook h1 goes to f1, which the other rook occupies
    expect(parseUci(pos, 'g1h1')).toBeNull()
    const free = P('chess960', '4k3/8/8/8/8/8/8/6KR w H - 0 1')
    const after = go(free, 'g1h1')
    expect(after.board[6]?.role).toBe('k')
    expect(after.board[5]?.role).toBe('r')
  })
})
