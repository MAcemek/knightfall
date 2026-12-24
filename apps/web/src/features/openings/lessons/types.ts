/**
 * Shape of a lesson. Lesson files are plain data, so the tests and scripts/check-opening-lessons.mjs can
 * import them as they are.
 */

/**
 * One taught move: SAN, the coach's sentence, and optionally what to draw ("f1c4" is an arrow, "f7" a square).
 * A trailing "?" on the SAN marks a mistake that is shown on purpose.
 */
export type MoveNote = [san: string, text: string, draw?: string];

export interface SideLine {
  title: string;
  /** Number of main-line half-moves played before this line starts. */
  after: number;
  moves: MoveNote[];
}

export interface Challenge {
  /** SAN moves from the start to the position asked about. */
  pos: string;
  q: string;
  /** Accepted SAN moves, separated by spaces. */
  ok: string;
  hint: string;
  /** Reply to a right answer. */
  yes: string;
  /** Replies to likely wrong moves, by SAN. */
  no: Record<string, string>;
}

export interface Lesson {
  id: string;
  goodFor: string;
  white: string[];
  black: string[];
  /** Said by the coach before the first move. */
  intro: string;
  main: MoveNote[];
  sides: SideLine[];
  challenges: Challenge[];
}
