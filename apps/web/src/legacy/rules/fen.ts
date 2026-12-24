import { findKing } from './board.ts'
import type { Color, PocketRole, Piece, Pocket, Position, Role, VariantKey } from './types.ts'
import { TRAP_DOOR_MOVE, isRing, parseSquare, squareName } from './types.ts'

const ROLE_CHARS = 'pnbrqk'
const POCKET_ORDER: PocketRole[] = ['q', 'r', 'b', 'n', 'p']

export const emptyPocket = (): Pocket => ({ p: 0, n: 0, b: 0, r: 0, q: 0 })

const START_FENS: Record<Exclude<VariantKey, 'chess960'>, string> = {
  standard: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  crazyhouse: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[] w KQkq - 0 1',
  kingOfTheHill: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  threeCheck: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 3+3 0 1',
  antichess: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1',
  atomic: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  horde: 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1',
  racingKings: '8/8/8/8/8/8/krbnNBRK/qrbnNBRQ w - - 0 1',
  trapDoor: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
}

const KNIGHT_TABLE = ['NNRKR', 'NRNKR', 'NRKNR', 'NRKRN', 'RNNKR', 'RNKNR', 'RNKRN', 'RKNNR', 'RKNRN', 'RKRNN']

/** Back rank (white, upper case) of the standard Chess960 starting position `index` (0..959). */
export function chess960BackRank(index: number): string {
  let n = ((Math.floor(index) % 960) + 960) % 960
  const rank: string[] = new Array(8).fill('')
  rank[[1, 3, 5, 7][n % 4]] = 'B'
  n = Math.floor(n / 4)
  rank[[0, 2, 4, 6][n % 4]] = 'B'
  n = Math.floor(n / 4)
  const free = (): number[] => {
    const out: number[] = []
    for (let i = 0; i < 8; i++) if (rank[i] === '') out.push(i)
    return out
  }
  rank[free()[n % 6]] = 'Q'
  n = Math.floor(n / 6)
  const pattern = KNIGHT_TABLE[n]
  const rest = free()
  for (let i = 0; i < 5; i++) rank[rest[i]] = pattern[i]
  return rank.join('')
}

export function startPosition(variant: VariantKey, chess960Index?: number): Position {
  let fen: string
  if (variant === 'chess960') {
    const idx = chess960Index ?? Math.floor(Math.random() * 960)
    const back = chess960BackRank(idx)
    fen = `${back.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${back} w KQkq - 0 1`
  } else {
    fen = START_FENS[variant]
  }
  const pos = parseFen(variant, fen)
  if (!pos) throw new Error('bad start position')
  return pos
}

function charToPiece(ch: string): Piece | null {
  const lower = ch.toLowerCase()
  const i = ROLE_CHARS.indexOf(lower)
  if (i < 0 || ch.length !== 1) return null
  return { color: ch === lower ? 'b' : 'w', role: lower as Role }
}

export function parseFen(variant: VariantKey, fen: string): Position | null {
  try {
    return parseFenUnsafe(variant, fen)
  } catch {
    return null
  }
}

function parseFenUnsafe(variant: VariantKey, fen: string): Position | null {
  if (typeof fen !== 'string') return null
  const tokens = fen.trim().split(/\s+/)
  if (tokens.length < 4) return null
  const crazy = variant === 'crazyhouse'

  let placement = tokens[0]
  let pocketStr: string | null = null
  const br = placement.indexOf('[')
  if (br >= 0) {
    if (!crazy || !placement.endsWith(']')) return null
    pocketStr = placement.slice(br + 1, -1)
    placement = placement.slice(0, br)
  }
  let ranks = placement.split('/')
  if (crazy && pocketStr === null && ranks.length === 9) {
    pocketStr = ranks[8]
    ranks = ranks.slice(0, 8)
  }
  if (ranks.length !== 8) return null

  const board: (Piece | null)[] = new Array(64).fill(null)
  for (let i = 0; i < 8; i++) {
    const rank = 7 - i
    let file = 0
    const row = ranks[i]
    for (let j = 0; j < row.length; j++) {
      const ch = row[j]
      if (ch >= '1' && ch <= '8') {
        file += ch.charCodeAt(0) - 48
        if (file > 8) return null
        continue
      }
      if (ch === '~') return null // only valid right after a piece, handled below
      const piece = charToPiece(ch)
      if (!piece || file > 7) return null
      if (row[j + 1] === '~') {
        if (!crazy || piece.role === 'k') return null
        piece.promoted = true
        j++
      }
      board[rank * 8 + file] = piece
      file++
    }
    if (file !== 8) return null
  }

  let pockets: Record<Color, Pocket> | null = null
  if (crazy) {
    pockets = { w: emptyPocket(), b: emptyPocket() }
    for (const ch of pocketStr ?? '') {
      const piece = charToPiece(ch)
      if (!piece || piece.role === 'k') return null
      pockets[piece.color][piece.role as PocketRole]++
    }
  }

  const turn = tokens[1]
  if (turn !== 'w' && turn !== 'b') return null

  // King and pawn sanity.
  let wKings = 0
  let bKings = 0
  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq]
    if (!p) continue
    if (p.role === 'k') {
      if (p.color === 'w') wKings++
      else bKings++
    }
    if (p.role === 'p') {
      const r = sq >> 3
      const hordeFirst = variant === 'horde' && p.color === 'w' && r === 0
      if ((r === 0 || r === 7) && !hordeFirst) return null
    }
  }
  switch (variant) {
    case 'antichess':
      break
    case 'horde':
      if (wKings !== 0 || bKings !== 1) return null
      break
    case 'atomic':
      if (wKings > 1 || bKings > 1 || wKings + bKings === 0) return null
      break
    case 'trapDoor':
      // A king may be missing only once it has fallen, which is checked when the move number is known.
      if (wKings > 1 || bKings > 1) return null
      break
    default:
      if (wKings !== 1 || bKings !== 1) return null
  }

  // Castling rights.
  const castling: Record<Color, number[]> = { w: [], b: [] }
  const castleField = tokens[2]
  if (castleField !== '-') {
    if (!/^[KQkqA-Ha-h]+$/.test(castleField)) return null
    const canCastle = variant !== 'antichess' && variant !== 'racingKings'
    if (canCastle) {
      for (const ch of castleField) {
        const lower = ch.toLowerCase()
        const color: Color = ch === lower ? 'b' : 'w'
        const base = color === 'w' ? 0 : 56
        const kingSq = findKing(board, color)
        if (kingSq < base || kingSq > base + 7) continue
        const kf = kingSq - base
        let rookSq = -1
        if (lower === 'k') {
          for (let f = 7; f > kf; f--) {
            const p = board[base + f]
            if (p && p.role === 'r' && p.color === color) {
              rookSq = base + f
              break
            }
          }
        } else if (lower === 'q') {
          for (let f = 0; f < kf; f++) {
            const p = board[base + f]
            if (p && p.role === 'r' && p.color === color) {
              rookSq = base + f
              break
            }
          }
        } else {
          const f = lower.charCodeAt(0) - 97
          const p = board[base + f]
          if (f !== kf && p && p.role === 'r' && p.color === color) rookSq = base + f
        }
        if (rookSq >= 0 && !castling[color].includes(rookSq)) castling[color].push(rookSq)
      }
      castling.w.sort((a, b) => a - b)
      castling.b.sort((a, b) => a - b)
    }
  }

  // En passant.
  let epSquare: number | null = null
  if (tokens[3] !== '-') {
    const sq = parseSquare(tokens[3])
    if (sq === null) return null
    if (sq >> 3 !== (turn === 'w' ? 5 : 2)) return null
    epSquare = sq
  }

  // Remaining fields: optional "W+B", clocks, optional "+a+b".
  const rest = tokens.slice(4)
  let checksLeft: Record<Color, number> | null = variant === 'threeCheck' ? { w: 3, b: 3 } : null
  let sawChecks = false
  if (rest.length > 0 && /^\d+\+\d+$/.test(rest[0])) {
    const [a, b] = rest[0].split('+').map(Number)
    if (a > 3 || b > 3) return null
    checksLeft = { w: a, b }
    sawChecks = true
    rest.shift()
  }
  let halfmoves = 0
  let fullmoves = 1
  if (rest.length > 0 && /^\d+$/.test(rest[0])) {
    halfmoves = Number(rest[0])
    rest.shift()
    if (rest.length > 0 && /^\d+$/.test(rest[0])) {
      fullmoves = Number(rest[0])
      if (fullmoves < 1) return null
      rest.shift()
    }
  }
  if (rest.length > 0 && /^\+\d+\+\d+$/.test(rest[0]) && !sawChecks) {
    const [, a, b] = rest[0].split('+').map(Number)
    checksLeft = { w: Math.max(0, 3 - a), b: Math.max(0, 3 - b) }
    sawChecks = true
    rest.shift()
  }
  if (rest.length > 0) return null
  if (sawChecks && variant !== 'threeCheck') return null
  if (variant === 'trapDoor' && (wKings === 0 || bKings === 0)) {
    if (fullmoves <= TRAP_DOOR_MOVE || board.some((p, sq) => p && isRing(sq))) return null
  }

  return { variant, board, turn, castling, epSquare, halfmoves, fullmoves, pockets, checksLeft }
}

function placementOf(pos: Position, withPromoted: boolean): string {
  const rows: string[] = []
  for (let rank = 7; rank >= 0; rank--) {
    let row = ''
    let empty = 0
    for (let file = 0; file < 8; file++) {
      const p = pos.board[rank * 8 + file]
      if (!p) {
        empty++
        continue
      }
      if (empty) row += empty
      empty = 0
      row += p.color === 'w' ? p.role.toUpperCase() : p.role
      if (withPromoted && p.promoted) row += '~'
    }
    if (empty) row += empty
    rows.push(row)
  }
  return rows.join('/')
}

function pocketString(pos: Position): string {
  if (!pos.pockets) return ''
  let s = ''
  for (const role of POCKET_ORDER) s += role.toUpperCase().repeat(pos.pockets.w[role])
  for (const role of POCKET_ORDER) s += role.repeat(pos.pockets.b[role])
  return s
}

function castlingString(pos: Position): string {
  let out = ''
  for (const color of ['w', 'b'] as Color[]) {
    const base = color === 'w' ? 0 : 56
    const kingSq = findKing(pos.board, color)
    if (kingSq < 0) continue
    const rooks = pos.castling[color]
    const short = rooks.filter((s) => s > kingSq)
    const long = rooks.filter((s) => s < kingSq)
    const letterFor = (sq: number, isShort: boolean): string => {
      // X-FEN: K/Q when the rook is the outermost rook on that side of the king.
      let outer = true
      for (let f = 0; f < 8; f++) {
        const s = base + f
        const p = pos.board[s]
        if (!p || p.role !== 'r' || p.color !== color || s === sq) continue
        if (isShort ? s > sq && s > kingSq : s < sq && s < kingSq) outer = false
      }
      let ch: string
      if (outer) ch = isShort ? 'k' : 'q'
      else ch = 'abcdefgh'[sq - base]
      return color === 'w' ? ch.toUpperCase() : ch
    }
    if (short.length) out += letterFor(Math.max(...short), true)
    if (long.length) out += letterFor(Math.min(...long), false)
  }
  return out || '-'
}

export function toFen(pos: Position): string {
  let s = placementOf(pos, pos.variant === 'crazyhouse')
  if (pos.pockets) s += `[${pocketString(pos)}]`
  s += ` ${pos.turn} ${castlingString(pos)} ${pos.epSquare === null ? '-' : squareName(pos.epSquare)}`
  if (pos.checksLeft) s += ` ${pos.checksLeft.w}+${pos.checksLeft.b}`
  s += ` ${pos.halfmoves} ${pos.fullmoves}`
  return s
}

export function displayFen(pos: Position): string {
  return `${placementOf(pos, false)} ${pos.turn} - - 0 1`
}
