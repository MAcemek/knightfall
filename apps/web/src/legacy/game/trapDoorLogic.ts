/** Trap Door: what the screens show about the ring. The rules themselves are in rules/movegen.ts. */
import { isDropped, isRing, parseUci, playOnBoard, squareName, TRAP_DOOR_MOVE, VARIANTS } from '../rules/index.ts';
import type { Piece, Position, VariantKey } from '../rules/index.ts';

/** The warnings start when this many moves or fewer are left. */
export const TRAP_WARN_MOVES = 3;

export const RING_SQUARES: readonly string[] = Array.from({ length: 64 }, (_, sq) => sq)
  .filter(isRing)
  .map(squareName);

const RING_SET: ReadonlySet<string> = new Set(RING_SQUARES);
const WARN_TINT = 'rgba(240, 72, 72, 0.28)';
const WARN_TINTS: Readonly<Record<string, string>> = Object.fromEntries(RING_SQUARES.map((s) => [s, WARN_TINT]));

export interface TrapDoorState {
  dropped: boolean;
  /** Full moves left before the ring falls, counting the one being played. 0 once it has. */
  movesLeft: number;
  /** True in the last few moves. */
  soon: boolean;
}

/** Null for every other variant. */
export function trapDoorState(pos: Position): TrapDoorState | null {
  if (pos.variant !== 'trapDoor') return null;
  const dropped = isDropped(pos);
  const movesLeft = dropped ? 0 : Math.max(0, TRAP_DOOR_MOVE + 1 - pos.fullmoves);
  // movesLeft is 0 without a drop only when the last move ended the game.
  return { dropped, movesLeft, soon: !dropped && movesLeft > 0 && movesLeft <= TRAP_WARN_MOVES };
}

/** The squares that are gone, for the board. */
export function voidSquares(state: TrapDoorState | null): ReadonlySet<string> | undefined {
  return state?.dropped ? RING_SET : undefined;
}

export function warnTints(state: TrapDoorState | null): Readonly<Record<string, string>> | undefined {
  return state?.soon ? WARN_TINTS : undefined;
}

export function countdownText(state: TrapDoorState): string {
  if (state.dropped) return 'Trap doors are open';
  if (state.movesLeft === 0) return 'The trap doors stayed shut';
  return `Trap doors open in ${state.movesLeft} ${state.movesLeft === 1 ? 'move' : 'moves'}`;
}

/**
 * The pieces that went down with the ring, when `uci` (played from `before`) was the move that opened it. Null for
 * any other move.
 */
export function fallenPieces(before: Position, uci: string): { square: string; piece: Piece }[] | null {
  if (before.variant !== 'trapDoor' || before.turn !== 'b' || before.fullmoves !== TRAP_DOOR_MOVE) return null;
  const move = parseUci(before, uci);
  if (!move) return null;
  const full = playOnBoard(before, move);
  const out: { square: string; piece: Piece }[] = [];
  full.board.forEach((piece, sq) => {
    if (piece && isRing(sq)) out.push({ square: squareName(sq), piece });
  });
  return out;
}

/** A `?variant=` value from the address bar, or null when it is not a variant. */
export function variantParam(raw: string | null): VariantKey | null {
  return VARIANTS.find((v) => v.key === raw)?.key ?? null;
}
