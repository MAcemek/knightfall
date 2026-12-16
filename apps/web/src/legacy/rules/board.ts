import type { Color, Piece } from './types.ts'

export const KNIGHT: number[][] = []
export const KING: number[][] = []
/** RAYS[sq][d]: squares along direction d; d 0-3 straight, 4-7 diagonal. */
export const RAYS: number[][][] = []

const STRAIGHT = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]
const DIAGONAL = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]
const KNIGHT_STEPS = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
]

for (let sq = 0; sq < 64; sq++) {
  const f = sq & 7
  const r = sq >> 3
  const kn: number[] = []
  for (const [df, dr] of KNIGHT_STEPS) {
    const nf = f + df
    const nr = r + dr
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) kn.push(nr * 8 + nf)
  }
  KNIGHT.push(kn)
  const kg: number[] = []
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (df === 0 && dr === 0) continue
      const nf = f + df
      const nr = r + dr
      if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) kg.push(nr * 8 + nf)
    }
  }
  KING.push(kg)
  const rays: number[][] = []
  for (const [df, dr] of [...STRAIGHT, ...DIAGONAL]) {
    const ray: number[] = []
    let nf = f + df
    let nr = r + dr
    while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
      ray.push(nr * 8 + nf)
      nf += df
      nr += dr
    }
    rays.push(ray)
  }
  RAYS.push(rays)
}

type Board = (Piece | null)[]

/** Is `sq` attacked by any piece of colour `by`? Plain chess geometry. */
export function attackedBy(board: Board, sq: number, by: Color): boolean {
  const f = sq & 7
  const r = sq >> 3
  const pr = by === 'w' ? r - 1 : r + 1
  if (pr >= 0 && pr < 8) {
    if (f > 0) {
      const p = board[pr * 8 + f - 1]
      if (p && p.color === by && p.role === 'p') return true
    }
    if (f < 7) {
      const p = board[pr * 8 + f + 1]
      if (p && p.color === by && p.role === 'p') return true
    }
  }
  for (const s of KNIGHT[sq]) {
    const p = board[s]
    if (p && p.color === by && p.role === 'n') return true
  }
  for (const s of KING[sq]) {
    const p = board[s]
    if (p && p.color === by && p.role === 'k') return true
  }
  for (let d = 0; d < 8; d++) {
    const diag = d >= 4
    for (const s of RAYS[sq][d]) {
      const p = board[s]
      if (!p) continue
      if (p.color === by && (p.role === 'q' || p.role === (diag ? 'b' : 'r'))) return true
      break
    }
  }
  return false
}

export function findKing(board: Board, color: Color): number {
  for (let i = 0; i < 64; i++) {
    const p = board[i]
    if (p && p.role === 'k' && p.color === color) return i
  }
  return -1
}

/**
 * Would a king of `color` standing on `sq` be in check? In atomic chess a king
 * next to the enemy king is never in check.
 */
export function kingInDanger(board: Board, sq: number, color: Color, atomic: boolean): boolean {
  const enemy: Color = color === 'w' ? 'b' : 'w'
  if (atomic) {
    for (const s of KING[sq]) {
      const p = board[s]
      if (p && p.role === 'k' && p.color === enemy) return false
    }
  }
  return attackedBy(board, sq, enemy)
}
