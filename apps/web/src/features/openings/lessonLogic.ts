import { Chess } from 'chess.js';
import type { Challenge, Lesson, MoveNote } from './lessons/types.ts';

/** Pure rules for the lesson player: positions of each step, answers to challenges, reasons for drill moves. */

export function cleanSan(san: string): string {
  return san.replace(/\?+$/, '');
}

export function splitMoves(moves: string): string[] {
  return moves.split(/\s+/).filter(Boolean);
}

/** The position after the moves. Throws on an illegal move. */
export function playMoves(moves: readonly string[]): Chess {
  const chess = new Chess();
  for (const san of moves) chess.move(cleanSan(san), { strict: true });
  return chess;
}

export interface Drawing {
  arrows: { from: string; to: string }[];
  squares: string[];
}

export function parseDraw(draw = ''): Drawing {
  const out: Drawing = { arrows: [], squares: [] };
  for (const token of splitMoves(draw)) {
    if (/^([a-h][1-8]){2}$/.test(token)) out.arrows.push({ from: token.slice(0, 2), to: token.slice(2) });
    else if (/^[a-h][1-8]$/.test(token)) out.squares.push(token);
  }
  return out;
}

export interface Step {
  fen: string;
  lastMove: [string, string] | null;
  /** Null for the opening remark, before any move. */
  san: string | null;
  uci: string | null;
  /** Who made the move. */
  by: 'w' | 'b' | null;
  /** Half-move number, counted from the start of the game. */
  ply: number;
  text: string;
  draw: Drawing;
  mistake: boolean;
}

/** A first step with `intro` on the position after `before`, then one step per move. */
export function buildSteps(before: readonly string[], moves: readonly MoveNote[], intro: string): Step[] {
  const chess = new Chess();
  let lastMove: [string, string] | null = null;
  for (const san of before) {
    const m = chess.move(cleanSan(san));
    lastMove = [m.from, m.to];
  }
  const steps: Step[] = [{ fen: chess.fen(), lastMove, san: null, uci: null, by: null, ply: before.length, text: intro, draw: parseDraw(), mistake: false }];
  moves.forEach(([san, text, draw], i) => {
    const m = chess.move(cleanSan(san));
    steps.push({
      fen: chess.fen(),
      lastMove: [m.from, m.to],
      san: m.san,
      uci: m.from + m.to + (m.promotion ?? ''),
      by: m.color,
      ply: before.length + i + 1,
      text,
      draw: parseDraw(draw),
      mistake: san.endsWith('?'),
    });
  });
  return steps;
}

export interface LessonLine {
  /** Null for the main line. */
  title: string | null;
  steps: Step[];
}

/** Chess words, how to spot them, how to tell a sentence already explains them, and what to add if not. */
export const TERMS: { use: RegExp; explained: RegExp; gloss: string }[] = [
  { use: /\bdevelop/i, explained: /means bringing pieces off/i, gloss: 'To develop means to bring a piece off its starting square.' },
  { use: /\b(un)?pin(s|ned)?\b/i, explained: /a pin means/i, gloss: 'A pin means a piece cannot move without exposing something worth more behind it.' },
  { use: /\bfork/i, explained: /a fork (is|attacks)/i, gloss: 'A fork is one piece attacking two things at once.' },
  { use: /\bcastl/i, explained: /castling: the king|moving the king to safety/i, gloss: 'To castle is to move the king two squares and bring a rook around it.' },
  { use: /castles? long/i, explained: /long side means/i, gloss: 'Castling long side means castling on the side where the queen started.' },
  { use: /queen ?side/i, explained: /half of the board where the queens/i, gloss: 'The queenside is the half of the board where the queens start.' },
  { use: /king ?side/i, explained: /half of the board where the kings/i, gloss: 'The kingside is the half of the board where the kings start.' },
  { use: /\bfile\b/i, explained: /a file is/i, gloss: 'A file is a column of squares.' },
  { use: /half open/i, explained: /half open means/i, gloss: 'Half open means only one side still has a pawn on it.' },
  { use: /pawn chain/i, explained: /(line of pawns|pawns (that )?protect)/i, gloss: 'A pawn chain is a line of pawns protecting each other.' },
  { use: /gambit/i, explained: /a gambit (offers|gives)|offers a pawn/i, gloss: 'A gambit offers a pawn to get something better.' },
  { use: /fianchetto/i, explained: /(fianchetto, (which means|putting)|this is (called )?a fianchetto)/i, gloss: 'A fianchetto means putting a bishop on the long diagonal from next to the corner.' },
  { use: /\btempo\b/i, explained: /a free move/i, gloss: 'A tempo is one move of time, so with tempo means with a free move.' },
];

/** Add the meaning of each term to the first sentence of the lesson that uses it. */
export function explainTerms(lines: LessonLine[]): LessonLine[] {
  const seen = new Set<RegExp>();
  return lines.map((line) => ({
    ...line,
    steps: line.steps.map((step) => {
      let text = step.text;
      for (const term of TERMS) {
        if (seen.has(term.use) || !term.use.test(step.text)) continue;
        seen.add(term.use);
        if (!term.explained.test(text)) text = `${text} ${term.gloss}`;
      }
      return text === step.text ? step : { ...step, text };
    }),
  }));
}

/** The main line, then every side line. */
export function lessonLines(lesson: Lesson): LessonLine[] {
  const main = lesson.main.map((m) => m[0]);
  return explainTerms([
    { title: null, steps: buildSteps([], lesson.main, lesson.intro) },
    ...lesson.sides.map((s) => ({
      title: s.title,
      steps: buildSteps(main.slice(0, s.after), s.moves, `${s.title} Let us go back and look.`),
    })),
  ]);
}

/** "3.Bc4" or "3...Bc5". */
export function moveLabel(step: Step): string {
  if (!step.san) return '';
  return `${Math.ceil(step.ply / 2)}${step.ply % 2 === 1 ? '.' : '...'}${step.san}`;
}

export function judgeAnswer(challenge: Challenge, san: string): { right: boolean; reply: string } {
  const played = san.replace(/[+#]+$/, '');
  const same = (other: string) => other.replace(/[+#?]+$/, '') === played;
  if (splitMoves(challenge.ok).some(same)) return { right: true, reply: challenge.yes };
  const known = Object.entries(challenge.no).find(([k]) => same(k));
  return { right: false, reply: known ? known[1] : `Not this one. ${challenge.hint}` };
}

export interface Reason {
  san: string;
  text: string;
}

/**
 * The coach's sentence for move number `ply` (0-based) of a drill line, when a lesson line starts with the
 * same moves. Mistakes shown on purpose never count as reasons.
 */
export function coachReason(lessons: readonly Lesson[], uci: readonly string[], ply: number): Reason | null {
  for (const lesson of lessons) {
    for (const line of lessonLines(lesson)) {
      const before = line.steps[0].ply;
      // The moves a side line shares with the main line were checked by the main line's own pass.
      if (ply < before) continue;
      const head = before ? lesson.main.slice(0, before).map((m) => m[0]) : [];
      const chess = new Chess();
      const moves = [...head.map((san) => chess.move(cleanSan(san))), ...line.steps.slice(1).map((s) => chess.move(s.san as string))].map(
        (m) => m.from + m.to + (m.promotion ?? ''),
      );
      const step = line.steps[ply - before + 1];
      if (!step || step.mistake || !step.san) continue;
      if (uci.slice(0, ply + 1).every((u, i) => moves[i] === u)) return { san: step.san, text: step.text };
    }
  }
  return null;
}
