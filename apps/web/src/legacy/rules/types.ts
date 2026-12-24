export type VariantKey =
  | 'standard'
  | 'crazyhouse'
  | 'chess960'
  | 'kingOfTheHill'
  | 'threeCheck'
  | 'antichess'
  | 'atomic'
  | 'horde'
  | 'racingKings'
  | 'trapDoor'

export type Color = 'w' | 'b'
export type Role = 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
export type PocketRole = 'p' | 'n' | 'b' | 'r' | 'q'

export interface Piece {
  color: Color
  role: Role
  promoted?: boolean
}

export type Pocket = Record<PocketRole, number>

export interface Position {
  variant: VariantKey
  /** 64 squares, index 0 = a1, 7 = h1, 56 = a8, 63 = h8. */
  board: (Piece | null)[]
  turn: Color
  /** Starting squares of the rooks that may still castle, per colour. */
  castling: Record<Color, number[]>
  epSquare: number | null
  halfmoves: number
  fullmoves: number
  /** Crazyhouse only. */
  pockets: Record<Color, Pocket> | null
  /** Three-check only: checks each side still has to give. */
  checksLeft: Record<Color, number> | null
}

export interface NormalMove {
  from: number
  to: number
  promotion?: Role
}

export interface DropMove {
  role: Role
  to: number
  drop: true
}

/** Castling is `from` = king square, `to` = the castling rook's square. */
export type Move = NormalMove | DropMove

export type Reason =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient'
  | 'fiftyMoves'
  | 'kingInCenter'
  | 'threeChecks'
  | 'noPieces'
  | 'explosion'
  | 'hordeDestroyed'
  | 'raceWon'
  | 'raceDraw'
  | 'kingFell'

export interface Outcome {
  winner: Color | null
  reason: Reason
}

export const VARIANTS: readonly { key: VariantKey; name: string; rule: string }[] = [
  {
    key: 'standard',
    name: 'Standard',
    rule: 'Ordinary chess: checkmate the enemy king.',
  },
  {
    key: 'crazyhouse',
    name: 'Crazyhouse',
    rule: 'Captured pieces join your pocket, and on your turn you may drop one onto any empty square instead of moving.',
  },
  {
    key: 'chess960',
    name: 'Chess960',
    rule: 'The back-rank pieces start in one of 960 shuffled arrangements, and castling still ends with the king on the g or c file.',
  },
  {
    key: 'kingOfTheHill',
    name: 'King of the Hill',
    rule: 'You also win at once by walking your king onto d4, e4, d5 or e5.',
  },
  {
    key: 'threeCheck',
    name: 'Three-check',
    rule: 'Give check three times to win, or checkmate as usual.',
  },
  {
    key: 'antichess',
    name: 'Antichess',
    rule: 'Captures are compulsory, kings are ordinary pieces, and you win by losing all your pieces or by having no legal move.',
  },
  {
    key: 'atomic',
    name: 'Atomic',
    rule: 'Captures explode, removing every piece except pawns next to the capture square; blow up the enemy king to win.',
  },
  {
    key: 'horde',
    name: 'Horde',
    rule: 'White has a horde of pawns and no king; Black wins by capturing every white piece, White wins by checkmate.',
  },
  {
    key: 'racingKings',
    name: 'Racing Kings',
    rule: 'Checks are forbidden and there are no pawns; the first king to reach the eighth rank wins, or it is a draw if Black follows White there.',
  },
  {
    key: 'trapDoor',
    name: 'Trap Door',
    rule: "After Black's 12th move the outer ring falls away with every piece on it, so get your king off the edge in time. Play goes on from b2 to g7.",
  },
]

export const opposite = (c: Color): Color => (c === 'w' ? 'b' : 'w')

export const isDrop = (m: Move): m is DropMove => 'drop' in m

const FILES = 'abcdefgh'

/** True for the outer ring of the board (files a and h, ranks 1 and 8). */
export function isRing(sq: number): boolean {
  const f = sq & 7
  const r = sq >> 3
  return f === 0 || f === 7 || r === 0 || r === 7
}

/** Trap Door: the ring falls after Black's move of this full-move number. */
export const TRAP_DOOR_MOVE = 12

export function squareName(sq: number): string {
  return FILES[sq & 7] + String((sq >> 3) + 1)
}

export function parseSquare(name: string): number | null {
  if (name.length !== 2) return null
  const f = FILES.indexOf(name[0])
  const r = name.charCodeAt(1) - 49
  if (f < 0 || r < 0 || r > 7) return null
  return r * 8 + f
}
