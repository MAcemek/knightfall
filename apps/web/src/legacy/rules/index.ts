export type {
  Color,
  DropMove,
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
export { TRAP_DOOR_MOVE, VARIANTS, isDrop, isRing, opposite, parseSquare, squareName } from './types.ts'
export { chess960BackRank, displayFen, parseFen, startPosition, toFen } from './fen.ts'
export {
  castleSquares,
  checkSquare,
  insufficientMaterial,
  isDropped,
  playOnBoard,
  isCapture,
  isCastling,
  isCheck,
  legalMoves,
  outcome,
  play,
  positionKey,
  promotionRoles,
  reasonText,
} from './movegen.ts'
export { dropDests, moveFromUi, moveToUci, parseUci, toSan, uiDests } from './notation.ts'
