import {
  castleSquares,
  isCapture,
  isCastling,
  isCheck,
  legalMoves,
  notationMoves,
  outcome,
  play,
} from './movegen.ts'
import type { DropMove, Move, NormalMove, Position, Role } from './types.ts'
import { isDrop, parseSquare, squareName } from './types.ts'

const FILE_LETTERS = 'abcdefgh'

// Positions are immutable, so the legal moves used for disambiguation can be cached.
const legalCache = new WeakMap<Position, Move[]>()
function cachedMoves(pos: Position): Move[] {
  let moves = legalCache.get(pos)
  if (!moves) {
    moves = notationMoves(pos)
    legalCache.set(pos, moves)
  }
  return moves
}

export function moveToUci(pos: Position, move: Move, chess960: boolean): string {
  if (isDrop(move)) return `${move.role.toUpperCase()}@${squareName(move.to)}`
  if (isCastling(pos, move)) {
    const to = chess960 ? move.to : castleSquares(move).king
    return squareName(move.from) + squareName(to)
  }
  return squareName(move.from) + squareName(move.to) + (move.promotion ?? '')
}

export function parseUci(pos: Position, uci: string): Move | null {
  const legal = legalMoves(pos)
  const drop = /^([pnbrqPNBRQ])@([a-h][1-8])$/.exec(uci)
  if (drop) {
    const role = drop[1].toLowerCase() as Role
    const to = parseSquare(drop[2])
    if (to === null) return null
    return legal.find((m): m is DropMove => isDrop(m) && m.role === role && m.to === to) ?? null
  }
  const m = /^([a-h][1-8])([a-h][1-8])([qrbnk])?$/.exec(uci)
  if (!m) return null
  const from = parseSquare(m[1])
  const to = parseSquare(m[2])
  if (from === null || to === null) return null
  const promotion = m[3] as Role | undefined
  const plain = legal.find(
    (x): x is NormalMove =>
      !isDrop(x) && x.from === from && x.to === to && x.promotion === promotion && !isCastling(pos, x),
  )
  if (plain) return plain
  if (promotion) return null
  for (const x of legal) {
    if (isDrop(x) || x.from !== from || !isCastling(pos, x)) continue
    if (x.to === to || castleSquares(x).king === to) return x
  }
  return null
}

export function toSan(pos: Position, move: Move): string {
  let san: string
  if (isDrop(move)) {
    san = `${move.role.toUpperCase()}@${squareName(move.to)}`
  } else if (isCastling(pos, move)) {
    san = move.to > move.from ? 'O-O' : 'O-O-O'
  } else {
    const piece = pos.board[move.from]!
    const capture = isCapture(pos, move)
    const dest = squareName(move.to)
    if (piece.role === 'p') {
      san = capture ? FILE_LETTERS[move.from & 7] + 'x' + dest : dest
      if (move.promotion) san += '=' + move.promotion.toUpperCase()
    } else {
      let from = ''
      const others = cachedMoves(pos).filter(
        (m): m is NormalMove =>
          !isDrop(m) &&
          m.to === move.to &&
          m.from !== move.from &&
          pos.board[m.from]?.role === piece.role &&
          !isCastling(pos, m),
      )
      if (others.length) {
        const sameFile = others.some((m) => (m.from & 7) === (move.from & 7))
        const sameRank = others.some((m) => m.from >> 3 === move.from >> 3)
        if (!sameFile) from = FILE_LETTERS[move.from & 7]
        else if (!sameRank) from = String((move.from >> 3) + 1)
        else from = squareName(move.from)
      }
      san = piece.role.toUpperCase() + from + (capture ? 'x' : '') + dest
    }
  }
  const v = pos.variant
  if (v === 'antichess' || v === 'racingKings') return san
  const next = play(pos, move)
  const check = isCheck(next)
  if (!check && v !== 'kingOfTheHill' && v !== 'threeCheck' && v !== 'atomic') return san
  const res = outcome(next)
  if (
    res &&
    res.winner === pos.turn &&
    (res.reason === 'checkmate' ||
      res.reason === 'explosion' ||
      res.reason === 'kingInCenter' ||
      res.reason === 'threeChecks')
  )
    return san + '#'
  if (check) return san + '+'
  return san
}

/** Squares a UI should offer for each piece: from-square name -> target square names. */
export function uiDests(pos: Position): Map<string, string[]> {
  const result = new Map<string, string[]>()
  const add = (from: number, to: number): void => {
    const key = squareName(from)
    const list = result.get(key)
    const name = squareName(to)
    if (!list) result.set(key, [name])
    else if (!list.includes(name)) list.push(name)
  }
  const legal = legalMoves(pos)
  const castles: NormalMove[] = []
  for (const m of legal) {
    if (isDrop(m)) continue
    if (isCastling(pos, m)) castles.push(m)
    else add(m.from, m.to)
  }
  for (const m of castles) {
    const kTo = castleSquares(m).king
    if (pos.variant === 'chess960') {
      add(m.from, m.to)
      const existing = result.get(squareName(m.from)) ?? []
      if (kTo !== m.from && !existing.includes(squareName(kTo))) add(m.from, kTo)
    } else if (kTo !== m.from) add(m.from, kTo)
    else add(m.from, m.to)
  }
  return result
}

export function moveFromUi(
  pos: Position,
  fromName: string,
  toName: string,
  promotion?: Role,
): Move | null {
  const from = parseSquare(fromName)
  const to = parseSquare(toName)
  if (from === null || to === null) return null
  const legal = legalMoves(pos)
  const direct = legal.filter(
    (m): m is NormalMove => !isDrop(m) && m.from === from && m.to === to && !isCastling(pos, m),
  )
  if (direct.length) {
    if (direct[0].promotion === undefined) return direct[0]
    return direct.find((m) => m.promotion === promotion) ?? null
  }
  for (const m of legal) {
    if (isDrop(m) || m.from !== from || !isCastling(pos, m)) continue
    const kTo = castleSquares(m).king
    if (kTo === to && kTo !== from) return m
    if (pos.variant === 'chess960' && m.to === to) return m
    if (kTo === from && m.to === to) return m
  }
  return null
}

/** Squares where a pocket piece of `role` may be dropped. */
export function dropDests(pos: Position, role: Role): string[] {
  return legalMoves(pos)
    .filter((m): m is DropMove => isDrop(m) && m.role === role)
    .map((m) => squareName(m.to))
}
