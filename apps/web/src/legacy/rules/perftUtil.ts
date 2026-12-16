import { legalMoves, play } from './index.ts'
import type { Position } from './index.ts'

/** Count leaf nodes `depth` plies down, with bulk counting at the last ply. */
export function perft(pos: Position, depth: number): number {
  const moves = legalMoves(pos)
  if (depth <= 1) return depth === 1 ? moves.length : 1
  let n = 0
  for (const m of moves) n += perft(play(pos, m), depth - 1)
  return n
}
