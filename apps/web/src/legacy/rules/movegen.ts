import { KING, KNIGHT, RAYS, attackedBy, findKing, kingInDanger } from './board.ts'
import type {
  Color,
  Move,
  NormalMove,
  Outcome,
  Piece,
  Pocket,
  PocketRole,
  Position,
  Reason,
  Role,
  VariantKey,
} from './types.ts'
import { TRAP_DOOR_MOVE, isRing, opposite } from './types.ts'

type Board = (Piece | null)[]

const POCKET_ROLES: PocketRole[] = ['q', 'r', 'b', 'n', 'p']
const CENTER = [27, 28, 35, 36]

export function promotionRoles(variant: VariantKey): Role[] {
  return variant === 'antichess' ? ['q', 'r', 'b', 'n', 'k'] : ['q', 'r', 'b', 'n']
}

export function isCastling(pos: Position, m: NormalMove): boolean {
  const p = pos.board[m.from]
  const t = pos.board[m.to]
  return !!p && !!t && p.role === 'k' && t.role === 'r' && t.color === p.color
}

/** Where the king and rook end up for a castling move (king-from -> rook square). */
export function castleSquares(m: NormalMove): { king: number; rook: number } {
  const back = (m.from >> 3) * 8
  const short = m.to > m.from
  return { king: back + (short ? 6 : 2), rook: back + (short ? 5 : 3) }
}

function isEpCapture(pos: Position, m: NormalMove): boolean {
  const p = pos.board[m.from]
  return (
    !!p &&
    p.role === 'p' &&
    m.to === pos.epSquare &&
    (m.from & 7) !== (m.to & 7) &&
    !pos.board[m.to]
  )
}

export function isCapture(pos: Position, m: Move): boolean {
  if ('drop' in m) return false
  return !!pos.board[m.to] || isEpCapture(pos, m)
}

// ---------------------------------------------------------------------------
// Trap Door

/**
 * Trap Door: has the ring fallen? It falls after Black's 12th move, unless that move ends the game on the full board,
 * in which case the ring stays occupied and the position still counts as the full board.
 */
export function isDropped(pos: Position): boolean {
  if (pos.variant !== 'trapDoor' || pos.fullmoves <= TRAP_DOOR_MOVE) return false
  return !pos.board.some((p, sq) => p && isRing(sq))
}

function dropRing(pos: Position): Position {
  return {
    ...pos,
    board: pos.board.map((p, sq) => (isRing(sq) ? null : p)),
    castling: { w: [], b: [] },
    epSquare: pos.epSquare !== null && isRing(pos.epSquare) ? null : pos.epSquare,
  }
}

// ---------------------------------------------------------------------------
// Making a move

export function play(pos: Position, move: Move): Position {
  const next = playOnBoard(pos, move)
  // Mate or stalemate on the full board ends the game before anything falls.
  if (pos.variant !== 'trapDoor' || pos.turn !== 'b' || pos.fullmoves !== TRAP_DOOR_MOVE) return next
  return rawLegalMoves(next).length ? dropRing(next) : next
}

/** The position after `move` with the board left whole. Trap Door uses it to judge legality and to show what fell. */
export function playOnBoard(pos: Position, move: Move): Position {
  const us = pos.turn
  const them = opposite(us)
  const variant = pos.variant
  const board = pos.board.slice()
  let castling = pos.castling
  let epSquare: number | null = null
  let halfmoves = pos.halfmoves + 1
  let pockets = pos.pockets

  if ('drop' in move) {
    board[move.to] = { color: us, role: move.role }
    if (pockets) {
      pockets = { w: { ...pockets.w }, b: { ...pockets.b } }
      pockets[us][move.role as PocketRole]--
    }
    if (move.role === 'p') halfmoves = 0
  } else {
    const piece = board[move.from]
    if (!piece) throw new Error('no piece on the from square')
    if (isCastling(pos, move)) {
      const { king, rook } = castleSquares(move)
      const rookPiece = board[move.to]
      board[move.from] = null
      board[move.to] = null
      board[king] = piece
      board[rook] = rookPiece
      castling = us === 'w' ? { w: [], b: pos.castling.b } : { w: pos.castling.w, b: [] }
    } else {
      let captured = board[move.to]
      if (isEpCapture(pos, move)) {
        const capSq = move.to + (us === 'w' ? -8 : 8)
        captured = board[capSq]
        board[capSq] = null
      }
      board[move.from] = null
      let landed: Piece = piece
      if (move.promotion) {
        landed = { color: us, role: move.promotion }
        if (variant === 'crazyhouse') landed.promoted = true
      }
      board[move.to] = landed
      if (piece.role === 'p' || captured) halfmoves = 0
      if (piece.role === 'p' && Math.abs(move.to - move.from) === 16) {
        const r = move.from >> 3
        if ((us === 'w' && r === 1) || (us === 'b' && r === 6)) epSquare = (move.from + move.to) >> 1
      }
      if (captured) {
        if (pockets) {
          pockets = { w: { ...pockets.w }, b: { ...pockets.b } }
          pockets[us][captured.promoted ? 'p' : (captured.role as PocketRole)]++
        }
        if (variant === 'atomic') {
          board[move.to] = null
          for (const s of KING[move.to]) {
            const p = board[s]
            if (p && p.role !== 'p') board[s] = null
          }
        }
      }
      if (castling.w.length || castling.b.length) {
        const keep = (list: number[], color: Color): number[] =>
          list.filter((s) => {
            if (s === move.from || s === move.to) return false
            const p = board[s]
            return !!p && p.role === 'r' && p.color === color
          })
        const w = piece.role === 'k' && us === 'w' ? [] : keep(castling.w, 'w')
        const b = piece.role === 'k' && us === 'b' ? [] : keep(castling.b, 'b')
        castling = { w, b }
      }
    }
  }

  let checksLeft = pos.checksLeft
  if (checksLeft) {
    const ksq = findKing(board, them)
    if (ksq >= 0 && attackedBy(board, ksq, us)) checksLeft = { ...checksLeft, [us]: checksLeft[us] - 1 }
  }

  return {
    variant,
    board,
    turn: them,
    castling,
    epSquare,
    halfmoves,
    fullmoves: pos.fullmoves + (us === 'b' ? 1 : 0),
    pockets,
    checksLeft,
  }
}

// ---------------------------------------------------------------------------
// Check

export function isCheck(pos: Position): boolean {
  return checkSquare(pos) !== null
}

export function checkSquare(pos: Position): number | null {
  if (pos.variant === 'antichess') return null
  const k = findKing(pos.board, pos.turn)
  if (k < 0) return null
  return kingInDanger(pos.board, k, pos.turn, pos.variant === 'atomic') ? k : null
}

// ---------------------------------------------------------------------------
// Pseudo-legal generation

function genCastling(pos: Position, out: Move[]): void {
  const us = pos.turn
  const rooks = pos.castling[us]
  if (rooks.length === 0) return
  const back = us === 'w' ? 0 : 7
  const board = pos.board
  const kingSq = findKing(board, us)
  if (kingSq < 0 || kingSq >> 3 !== back) return
  const atomic = pos.variant === 'atomic'
  const danger = (b: Board, sq: number): boolean => kingInDanger(b, sq, us, atomic)
  // A king-less copy of the board for the path checks.
  let noKing: Board | null = null
  if (danger(board, kingSq)) return
  for (const rs of rooks) {
    const rook = board[rs]
    if (!rook || rook.role !== 'r' || rook.color !== us || rs >> 3 !== back || rs === kingSq) continue
    const aSide = rs < kingSq
    const kTo = back * 8 + (aSide ? 2 : 6)
    const rTo = back * 8 + (aSide ? 3 : 5)
    const lo = Math.min(kingSq, rs, kTo, rTo)
    const hi = Math.max(kingSq, rs, kTo, rTo)
    let clear = true
    for (let s = lo; s <= hi; s++) {
      if (s !== kingSq && s !== rs && board[s]) {
        clear = false
        break
      }
    }
    if (!clear) continue
    if (!noKing) {
      noKing = board.slice()
      noKing[kingSq] = null
    }
    let safe = true
    if (kTo !== kingSq) {
      const step = kTo > kingSq ? 1 : -1
      for (let s = kingSq + step; s !== kTo && safe; s += step) {
        if (danger(noKing, s)) safe = false
      }
    }
    if (!safe) continue
    const after = noKing.slice()
    after[rs] = null
    after[rTo] = rook
    if (danger(after, kTo)) continue
    out.push({ from: kingSq, to: rs })
  }
}

function genPseudo(pos: Position): Move[] {
  const { board, turn, variant } = pos
  const out: Move[] = []
  const atomic = variant === 'atomic'
  const promos = promotionRoles(variant)
  const dir = turn === 'w' ? 1 : -1
  const gone = isDropped(pos)
  const off = (sq: number): boolean => gone && isRing(sq)
  const lastRank = gone ? (turn === 'w' ? 6 : 1) : turn === 'w' ? 7 : 0
  const startRank = turn === 'w' ? 1 : 6

  const addPawn = (from: number, to: number): void => {
    if (to >> 3 === lastRank) for (const role of promos) out.push({ from, to, promotion: role })
    else out.push({ from, to })
  }

  for (let from = 0; from < 64; from++) {
    const p = board[from]
    if (!p || p.color !== turn) continue
    switch (p.role) {
      case 'p': {
        const f = from & 7
        const r = from >> 3
        const nr = r + dir
        if (nr < 0 || nr > 7) break
        for (const df of [-1, 1]) {
          const nf = f + df
          if (nf < 0 || nf > 7) continue
          const to = nr * 8 + nf
          if (off(to)) continue
          const t = board[to]
          if (t) {
            if (t.color !== turn) addPawn(from, to)
          } else if (to === pos.epSquare) {
            const cap = board[to - dir * 8]
            if (cap && cap.role === 'p' && cap.color !== turn) out.push({ from, to })
          }
        }
        const one = from + dir * 8
        if (!board[one] && !off(one)) {
          addPawn(from, one)
          const canDouble = r === startRank || (variant === 'horde' && turn === 'w' && r === 0)
          if (canDouble) {
            const two = one + dir * 8
            if (!board[two]) out.push({ from, to: two })
          }
        }
        break
      }
      case 'n':
        for (const to of KNIGHT[from]) {
          const t = board[to]
          if (off(to)) continue
          if (!t || t.color !== turn) out.push({ from, to })
        }
        break
      case 'k':
        for (const to of KING[from]) {
          const t = board[to]
          if (off(to)) continue
          if (!t || (t.color !== turn && !atomic)) out.push({ from, to })
        }
        break
      default: {
        const first = p.role === 'b' ? 4 : 0
        const last = p.role === 'r' ? 4 : 8
        for (let d = first; d < last; d++) {
          for (const to of RAYS[from][d]) {
            if (off(to)) break
            const t = board[to]
            if (!t) {
              out.push({ from, to })
              continue
            }
            if (t.color !== turn) out.push({ from, to })
            break
          }
        }
      }
    }
  }

  if (variant !== 'antichess' && variant !== 'racingKings' && !gone) genCastling(pos, out)

  if (variant === 'crazyhouse' && pos.pockets) {
    const pocket: Pocket = pos.pockets[turn]
    for (const role of POCKET_ROLES) {
      if (pocket[role] <= 0) continue
      for (let to = 0; to < 64; to++) {
        if (board[to]) continue
        if (role === 'p' && (to >> 3 === 0 || to >> 3 === 7)) continue
        out.push({ role, to, drop: true })
      }
    }
  }
  return out
}


// ---------------------------------------------------------------------------
// Legal generation

/** Legal moves ignoring whether the game has already been decided by a variant rule. */
function rawLegalMoves(pos: Position): Move[] {
  const pseudo = genPseudo(pos)
  const us = pos.turn
  const them = opposite(us)
  switch (pos.variant) {
    case 'antichess': {
      const caps = pseudo.filter((m) => isCapture(pos, m))
      return caps.length ? caps : pseudo
    }
    case 'racingKings':
      return pseudo.filter((m) => {
        const next = playOnBoard(pos, m)
        const own = findKing(next.board, us)
        const enemy = findKing(next.board, them)
        if (own >= 0 && attackedBy(next.board, own, them)) return false
        if (enemy >= 0 && attackedBy(next.board, enemy, us)) return false
        return true
      })
    case 'atomic':
      return pseudo.filter((m) => {
        const next = playOnBoard(pos, m)
        const own = findKing(next.board, us)
        if (own < 0) return false
        if (findKing(next.board, them) < 0) return true
        return !kingInDanger(next.board, own, us, true)
      })
    default: {
      if (findKing(pos.board, us) < 0) return pseudo
      return pseudo.filter((m) => {
        const next = playOnBoard(pos, m)
        const own = findKing(next.board, us)
        return own < 0 || !attackedBy(next.board, own, them)
      })
    }
  }
}

function countPieces(board: Board, color: Color): number {
  let n = 0
  for (const p of board) if (p && p.color === color) n++
  return n
}

function racingEnd(pos: Position): Outcome | null {
  const wk = findKing(pos.board, 'w')
  const bk = findKing(pos.board, 'b')
  const w8 = wk >= 0 && wk >> 3 === 7
  const b8 = bk >= 0 && bk >> 3 === 7
  if (!w8 && !b8) return null
  const decide = (): Outcome =>
    w8 && b8
      ? { winner: null, reason: 'raceDraw' }
      : { winner: w8 ? 'w' : 'b', reason: 'raceWon' }
  if (pos.turn === 'w' || b8) return decide()
  // White is on the last rank and Black to move: Black gets one chance to follow.
  const canFollow = rawLegalMoves(pos).some(
    (m) => !('drop' in m) && m.from === bk && m.to >> 3 === 7 && !isCastling(pos, m),
  )
  return canFollow ? null : decide()
}

/** A result already fixed by a variant rule, independent of the legal moves. */
function variantEnd(pos: Position): Outcome | null {
  const last = opposite(pos.turn)
  const order: Color[] = [last, pos.turn]
  switch (pos.variant) {
    case 'kingOfTheHill':
      for (const c of order) {
        const k = findKing(pos.board, c)
        if (k >= 0 && CENTER.includes(k)) return { winner: c, reason: 'kingInCenter' }
      }
      return null
    case 'threeCheck':
      if (pos.checksLeft) {
        for (const c of order) if (pos.checksLeft[c] <= 0) return { winner: c, reason: 'threeChecks' }
      }
      return null
    case 'atomic':
      for (const c of order) {
        if (findKing(pos.board, opposite(c)) < 0) return { winner: c, reason: 'explosion' }
      }
      return null
    case 'horde':
      if (countPieces(pos.board, 'w') === 0) return { winner: 'b', reason: 'hordeDestroyed' }
      return null
    case 'racingKings':
      return racingEnd(pos)
    case 'trapDoor': {
      // A king can only be missing because it fell.
      const w = findKing(pos.board, 'w') >= 0
      const b = findKing(pos.board, 'b') >= 0
      if (w && b) return null
      return { winner: w ? 'w' : b ? 'b' : null, reason: 'kingFell' }
    }
    case 'antichess':
      for (const c of order) if (countPieces(pos.board, c) === 0) return { winner: c, reason: 'noPieces' }
      return null
    default:
      return null
  }
}

export function legalMoves(pos: Position): Move[] {
  if (variantEnd(pos)) return []
  return rawLegalMoves(pos)
}

/** Legal moves for notation purposes (disambiguation); ignores a finished game. */
export function notationMoves(pos: Position): Move[] {
  return rawLegalMoves(pos)
}

// ---------------------------------------------------------------------------
// Results

export function insufficientMaterial(pos: Position): boolean {
  const v = pos.variant
  if (v === 'kingOfTheHill' || v === 'crazyhouse' || v === 'antichess' || v === 'horde' || v === 'racingKings')
    return false
  const gone = isDropped(pos)
  // Before the ring falls a king can still be lost to it.
  if (v === 'trapDoor' && !gone) return false
  let stuck = 0
  let minors = 0
  const bishopColors: number[] = []
  let bishops = 0
  let knights = 0
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq]
    if (!p || p.role === 'k') continue
    // A pawn left on the last rank but one when the ring fell can never move or capture.
    if (gone && p.role === 'p' && sq >> 3 === (p.color === 'w' ? 6 : 1)) stuck++
    else if (p.role === 'n') {
      knights++
      minors++
    } else if (p.role === 'b') {
      bishops++
      minors++
      bishopColors.push(((sq >> 3) + (sq & 7)) & 1)
    } else return false
  }
  if (v === 'threeCheck') return minors === 0
  if (stuck) return minors === 0
  if (minors <= 1) return true
  if (v === 'atomic') return false
  if (knights === 0 && bishops === 2) {
    const wb = pos.board.some((p) => p && p.role === 'b' && p.color === 'w')
    const bb = pos.board.some((p) => p && p.role === 'b' && p.color === 'b')
    return wb && bb && bishopColors[0] === bishopColors[1]
  }
  return false
}

export function outcome(pos: Position): Outcome | null {
  const v = variantEnd(pos)
  if (v) return v
  const moves = rawLegalMoves(pos)
  if (moves.length === 0) {
    if (pos.variant === 'antichess') return { winner: pos.turn, reason: 'stalemate' }
    if (isCheck(pos)) return { winner: opposite(pos.turn), reason: 'checkmate' }
    return { winner: null, reason: 'stalemate' }
  }
  if (insufficientMaterial(pos)) return { winner: null, reason: 'insufficient' }
  if (pos.variant !== 'crazyhouse' && pos.halfmoves >= 100) return { winner: null, reason: 'fiftyMoves' }
  return null
}

export function reasonText(reason: Reason, winner: Color | null): string {
  const side = winner === 'w' ? 'White' : winner === 'b' ? 'Black' : 'Nobody'
  switch (reason) {
    case 'checkmate':
      return `${side} won by checkmate`
    case 'stalemate':
      return winner ? `${side} won: no legal moves` : 'Draw by stalemate'
    case 'insufficient':
      return 'Draw by insufficient material'
    case 'fiftyMoves':
      return 'Draw by the fifty-move rule'
    case 'kingInCenter':
      return `${side} won: king in the centre`
    case 'threeChecks':
      return `${side} won: three checks`
    case 'noPieces':
      return `${side} won: lost all pieces`
    case 'explosion':
      return `${side} won: the enemy king exploded`
    case 'hordeDestroyed':
      return `${side} won: the horde is destroyed`
    case 'raceWon':
      return `${side} won: king reached the last rank`
    case 'raceDraw':
      return 'Draw: both kings reached the last rank'
    case 'kingFell':
      return winner
        ? `${side} won: the ${winner === 'w' ? 'black' : 'white'} king fell through the trap door`
        : 'Draw: both kings fell through the trap door'
  }
}

export function positionKey(pos: Position): string {
  let s = ''
  for (let i = 0; i < 64; i++) {
    const p = pos.board[i]
    s += p ? (p.color === 'w' ? p.role.toUpperCase() : p.role) + (p.promoted ? '~' : '') : '.'
  }
  s += pos.turn
  if (isDropped(pos)) s += '|dropped'
  s += `|${[...pos.castling.w].sort().join(',')}|${[...pos.castling.b].sort().join(',')}`
  // Only count the en-passant square when a pawn could really use it.
  let ep = '-'
  if (pos.epSquare !== null) {
    const usable = legalMoves(pos).some(
      (m) => !('drop' in m) && m.to === pos.epSquare && isEpCapture(pos, m),
    )
    if (usable) ep = String(pos.epSquare)
  }
  s += `|${ep}`
  if (pos.pockets) {
    for (const c of ['w', 'b'] as Color[]) s += `|${POCKET_ROLES.map((r) => pos.pockets![c][r]).join('')}`
  }
  if (pos.checksLeft) s += `|${pos.checksLeft.w}+${pos.checksLeft.b}`
  return s
}
