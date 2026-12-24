import { lineNotes, type AnalysedMove, type EngineLine, type EvalScore, type GameReport, type MoveClass, type ParsedGame, type PositionEval, type SideNumbers } from '@knightfall/core';
import type { StoredGame } from '../../../shared/db.ts';
import { playUci } from './reviewLogic.ts';

/** More pure helpers of the review page (no React, no IndexedDB). */

/** "+0.4", "-1.2", "M3", "-M3"; "#" for a checkmated position (pass the eval's `terminal`). */
export function formatScore(score: EvalScore | undefined, terminal?: PositionEval['terminal']): string {
  if (!score) return '–';
  if (terminal === 'checkmate') return '#';
  if ('mate' in score) return score.mate > 0 ? `M${score.mate}` : `-M${Math.abs(score.mate)}`;
  const v = score.cp / 100;
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
}

/** Label inside the eval bar: magnitude only ("0.4", "M3"), the bar itself shows who is ahead. */
export function barLabel(score: EvalScore | undefined, terminal?: PositionEval['terminal']): string {
  if (!score) return '';
  if (terminal === 'checkmate') return '#';
  if ('mate' in score) return `M${Math.abs(score.mate)}`;
  return (Math.abs(score.cp) / 100).toFixed(1);
}

export { userSide } from '../../../shared/analysis/side.ts';

/** Column and row (0 = top/left of the screen) of a square for the given board orientation. */
export function squarePos(square: string, orientation: 'white' | 'black'): { col: number; row: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return orientation === 'white' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank };
}

export function sideToMoveOf(fen: string): 'w' | 'b' {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

/** Moves of a parsed game without any classification (shown while the analysis is still running). */
export function provisionalMoves(parsed: ParsedGame): AnalysedMove[] {
  return parsed.sans.map((san, ply) => {
    const fenBefore = parsed.fens[ply];
    return {
      ply,
      color: sideToMoveOf(fenBefore),
      moveNumber: Number(fenBefore.split(' ')[5]) || Math.floor(ply / 2) + 1,
      san,
      uci: parsed.ucis[ply],
      fenBefore,
      fenAfter: parsed.fens[ply + 1],
      class: 'good',
      phase: 'opening',
      winBefore: 50,
      winAfter: 50,
      epLoss: 0,
      accuracy: 0,
      cpLoss: 0,
    };
  });
}

export type SoundKind = 'move' | 'capture' | 'check' | 'castle' | 'promote';

export function soundKind(san: string): SoundKind {
  if (san.includes('+') || san.includes('#')) return 'check';
  if (san.startsWith('O-O')) return 'castle';
  if (san.includes('x')) return 'capture';
  if (san.includes('=')) return 'promote';
  return 'move';
}

export interface LineStep {
  uci: string;
  fen: string;
  from: string;
  to: string;
  san: string;
}

/** Positions reached by playing a UCI line from `fen` (stops at the first illegal move). */
export function lineSteps(fen: string, pv: readonly string[], max = 8): LineStep[] {
  const out: LineStep[] = [];
  let cur = fen;
  for (const uci of pv.slice(0, max)) {
    const m = playUci(cur, uci);
    if (!m) break;
    out.push({ uci, fen: m.fen, from: m.from, to: m.to, san: m.san });
    cur = m.fen;
  }
  return out;
}

/** "12. Nf3" / "12... Nf6". */
export function moveLabel(m: Pick<AnalysedMove, 'moveNumber' | 'color' | 'san'>): string {
  return `${m.moveNumber}${m.color === 'w' ? '.' : '...'} ${m.san}`;
}

/** Win-chance swing of a move for the mover, in points (negative = lost). */
export function swingOf(m: Pick<AnalysedMove, 'winBefore' | 'winAfter'>): number {
  return Math.round((m.winAfter - m.winBefore) * 10) / 10;
}

/** Classes whose icon is shown in the move list (the rest stay quiet). */
const ICON_CLASSES: ReadonlySet<MoveClass> = new Set<MoveClass>(['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder']);

export function moveHasIcon(cls: MoveClass): boolean {
  return ICON_CLASSES.has(cls);
}

const FIGURINES: Record<'w' | 'b', Record<string, string>> = {
  w: { K: '\u2654', Q: '\u2655', R: '\u2656', B: '\u2657', N: '\u2658' },
  b: { K: '\u265A', Q: '\u265B', R: '\u265C', B: '\u265D', N: '\u265E' },
};

/** SAN with piece letters replaced by figurine symbols: "Nf3" -> "\u2658f3" (hollow for White, solid for Black). */
export function figurineSan(san: string, color: 'w' | 'b'): string {
  const f = FIGURINES[color];
  const lead = f[san[0]] ?? san[0];
  return lead + san.slice(1).replace(/=([QRBN])/, (_m, p: string) => `=${f[p]}`);
}

export interface LineRow {
  /** "12. Nf3" / "12... Nf6", with figurines. */
  label: string;
  /** The idea behind the move ("takes the bishop"), or null. */
  note: string | null;
}

/** The moves of an engine line from `fen` with a short note each. Rows and steps have the same length. */
export function lineRows(fen: string, pv: readonly string[], max = 8): { steps: LineStep[]; rows: LineRow[] } {
  const steps = lineSteps(fen, pv, max);
  const notes = lineNotes(fen, pv, steps.length);
  let color: 'w' | 'b' = sideToMoveOf(fen);
  let num = Number(fen.split(' ')[5]) || 1;
  const rows = steps.map((st, i) => {
    const label = `${num}${color === 'w' ? '.' : '...'} ${figurineSan(st.san, color)}`;
    if (color === 'b') num++;
    color = color === 'w' ? 'b' : 'w';
    return { label, note: notes[i]?.note ?? null };
  });
  return { steps, rows };
}

/** "Takes the bishop" for the phone bubble. */
export function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export interface ReviewLine {
  kind: 'explain' | 'best';
  startFen: string;
  steps: LineStep[];
  rows: LineRow[];
  /** The same moves with move numbers (for the phone strip). */
  tokens: LineToken[];
  /** Evaluation of the line (White's view), for its title. */
  score: EvalScore | undefined;
  terminal: PositionEval['terminal'];
}

/**
 * The stored engine line behind Explain (what the opponent plays after the move) or Best (what to play instead),
 * as board steps plus notes. Null when the position has no stored line or its first move is not playable.
 */
export function reviewLine(kind: 'explain' | 'best', move: Pick<AnalysedMove, 'ply' | 'fenBefore' | 'fenAfter'>, evals: readonly (PositionEval | undefined)[], max = 8): ReviewLine | null {
  const explain = kind === 'explain';
  const at = evals[move.ply + (explain ? 1 : 0)];
  const pv = at?.lines[0]?.pv;
  if (!pv) return null;
  const startFen = explain ? move.fenAfter : move.fenBefore;
  const { steps, rows } = lineRows(startFen, pv, max);
  return steps.length ? { kind, startFen, steps, rows, tokens: lineTokens(startFen, steps), score: at?.lines[0]?.score, terminal: at?.terminal } : null;
}

/* ---------- Engine lines with their number ("+0.3  8. Qe2 Qd6 9. f4") ---------- */

export interface LineToken {
  /** "8." for White's move, "8..." for the first Black move of the line, "" for a Black move after a White one. */
  prefix: string;
  /** Figurine SAN. */
  san: string;
}

/** Move numbers and figurine SAN for `steps` played from `fen`. */
export function lineTokens(fen: string, steps: readonly Pick<LineStep, 'san'>[]): LineToken[] {
  let color: 'w' | 'b' = sideToMoveOf(fen);
  let num = Number(fen.split(' ')[5]) || 1;
  return steps.map((st, i) => {
    const prefix = color === 'w' ? `${num}.` : i === 0 ? `${num}...` : '';
    if (color === 'b') num++;
    const out = { prefix, san: figurineSan(st.san, color) };
    color = color === 'w' ? 'b' : 'w';
    return out;
  });
}

export interface EngineLineRow {
  /** Eval chip text from White's view ("+0.3", "M3"). */
  chip: string;
  /** Which colour the chip is drawn in: light for White ahead (or equal), dark for Black ahead. */
  tone: 'white' | 'black';
  tokens: LineToken[];
  steps: LineStep[];
}

/** One row per engine line (at most `count`), each with up to `max` moves. Lines whose first move is illegal are dropped. */
export function engineLineRows(fen: string, lines: readonly EngineLine[], count: number, max = 8): EngineLineRow[] {
  const out: EngineLineRow[] = [];
  for (const l of lines.slice(0, count)) {
    const steps = lineSteps(fen, l.pv, max);
    if (!steps.length) continue;
    out.push({ chip: formatScore(l.score), tone: scoreTone(l.score), tokens: lineTokens(fen, steps), steps });
  }
  return out;
}

/**
 * What the engine-lines area shows. `hidden` = a reason the lines are not shown (Retry would give the answer away,
 * an open Explain / Best line has its own list); `rows` = lines to show; `thinking` = wait for the live engine.
 */
export type LinesView =
  | { kind: 'hidden'; reason: 'retry' | 'line' }
  | { kind: 'thinking' }
  | { kind: 'empty' }
  | { kind: 'rows'; e: PositionEval };

export function linesView(a: { retry: boolean; line: boolean; exploring: boolean; stored: PositionEval | undefined; live: PositionEval | null }): LinesView {
  if (a.retry) return { kind: 'hidden', reason: 'retry' };
  if (a.line) return { kind: 'hidden', reason: 'line' };
  const e = a.exploring ? a.live : a.stored;
  if (!e) return a.exploring ? { kind: 'thinking' } : { kind: 'empty' };
  return e.lines.length ? { kind: 'rows', e } : { kind: 'empty' };
}

/** The variation's moves with numbers, for the bubble and the panel. */
export function variationTokens(startFen: string, sans: readonly string[]): LineToken[] {
  return lineTokens(startFen, sans.map((san) => ({ san })));
}

/**
 * Exploration after tapping move `index` of an engine line: the whole line becomes the variation and the cursor sits
 * after the tapped move. While already exploring, the line continues from the current cursor.
 */
export function exploreWithLine<S>(
  ex: { startFen: string; basePly: number; moves: S[]; cursor: number } | null,
  shown: { fen: string; ply: number },
  steps: readonly S[],
  index: number,
): { startFen: string; basePly: number; moves: S[]; cursor: number } {
  if (ex) return { ...ex, moves: [...ex.moves.slice(0, ex.cursor), ...steps], cursor: ex.cursor + index + 1 };
  return { startFen: shown.fen, basePly: shown.ply, moves: [...steps], cursor: index + 1 };
}

/* ---------- Explain / Best line: pace ---------- */

export type LineSpeed = 'slow' | 'normal' | 'fast';
export const LINE_SPEEDS: readonly LineSpeed[] = ['slow', 'normal', 'fast'];
export const LINE_SPEED_MS: Record<LineSpeed, number> = { slow: 2000, normal: 1200, fast: 700 };
export const LINE_SPEED_LABEL: Record<LineSpeed, string> = { slow: 'Slow', normal: 'Normal', fast: 'Fast' };

export function nextLineSpeed(s: LineSpeed): LineSpeed {
  return LINE_SPEEDS[(LINE_SPEEDS.indexOf(s) + 1) % LINE_SPEEDS.length];
}

export function parseLineSpeed(raw: string | null | undefined): LineSpeed {
  return raw === 'slow' || raw === 'fast' || raw === 'normal' ? raw : 'normal';
}

/** Parse the saved "Lines" toggle; on unless it was switched off. */
export function parseLinesOn(raw: string | null | undefined): boolean {
  return raw !== 'off';
}

/**
 * What Next does while an Explain / Best line is open on step `idx` (-1 = before the first move) of `len` moves:
 * step forward, or (on the last step) close the line and go on with the game.
 */
export function lineNextAction(idx: number, len: number): 'step' | 'close' {
  return idx < len - 1 ? 'step' : 'close';
}

/** What the paused line starts on: Explain shows the threat position, Best shows the better move already played. */
export function lineStartIndex(kind: 'explain' | 'best'): number {
  return kind === 'best' ? 0 : -1;
}

/** Which side the eval chip of an engine line belongs to: light for White ahead (or equal), dark for Black ahead. */
export function scoreTone(score: EvalScore | undefined): 'white' | 'black' {
  if (!score) return 'white';
  const ahead = 'mate' in score ? score.mate : score.cp;
  return ahead < 0 ? 'black' : 'white';
}

/** The step note shown for an open line in the phone bubble ("3 of 8: 14. Qxg2 takes the bishop."). */
const STEP_HINT = 'Tap Next to step through.';
const STEP_HINT_MAX = 64;
export function lineStepText(current: number, len: number, label: string, note: string | null): string {
  const base = `${current + 1} of ${len}: ${label}${note ? ` ${note}` : ''}.`;
  // The hint only helps on the first step, and only when the whole text still fits the bubble's two lines.
  if (current === 0 && len > 1 && base.length + 1 + STEP_HINT.length <= STEP_HINT_MAX) return `${base} ${STEP_HINT}`;
  return base;
}

/** Shown in the phone bubble before the first step of a line. */
export const LINE_START_TEXT = 'Tap Next to step through the line.';

/**
 * The bubble has room for three lines under its headline. A short step note takes one of them, so the explanation
 * gets two; a long one takes two and the explanation gets one.
 */
export function lineClamps(stepText: string): { tip: 1 | 2; step: 1 | 2 } {
  return stepText.length <= 36 ? { tip: 2, step: 1 } : { tip: 1, step: 2 };
}

/* ---------- Key moments ---------- */

/** Classes that make a move a key moment: the best and the worst of the game. */
const KEY_MOMENT_CLASSES: ReadonlySet<MoveClass> = new Set<MoveClass>(['brilliant', 'great', 'miss', 'mistake', 'blunder']);

/** Move indexes (AnalysedMove.ply) of the key moments in game order: the player's key classes, or both sides' when the side is unknown. */
export function keyMoments(moves: readonly Pick<AnalysedMove, 'ply' | 'color' | 'class'>[], side: 'w' | 'b' | null): number[] {
  return moves.filter((m) => KEY_MOMENT_CLASSES.has(m.class) && (side === null || m.color === side)).map((m) => m.ply);
}

/**
 * Where Next (dir 1) or Back (dir -1) goes from move index `current` (-1 = start position): the move index of the
 * neighbouring key moment, 'done' when Next has none left, null when Back has none.
 */
export function keyMomentStep(plies: readonly number[], current: number, dir: 1 | -1): number | 'done' | null {
  if (dir === 1) return plies.find((p) => p > current) ?? 'done';
  for (let i = plies.length - 1; i >= 0; i--) if (plies[i] < current) return plies[i];
  return null;
}

/** 1-based number of the key moment at move index `current`; 0 when the shown move is not one. */
export function keyMomentIndex(plies: readonly number[], current: number): number {
  return plies.indexOf(current) + 1;
}

export function keyMomentLabel(index: number, total: number): string {
  return index > 0 ? `Key moment ${index} of ${total}` : `${total} key moment${total === 1 ? '' : 's'}`;
}

/** The URL flag `?km=1` that keeps key-moments mode over a reload and the back gesture. */
export function parseKeyMomentsParam(raw: string | null): boolean {
  return raw === '1';
}

/* ---------- Graph tooltip and summary rows ---------- */

/** What the graph tooltip says about position `index` (the position after `moves[index - 1]`). */
export function graphTip(
  index: number,
  moves: readonly Pick<AnalysedMove, 'moveNumber' | 'color' | 'san' | 'class'>[],
  evals: readonly (PositionEval | undefined)[],
  classified: boolean,
): { move: string; score: string; cls: MoveClass | null } {
  const m = index > 0 ? moves[index - 1] : undefined;
  const e = evals[index];
  return { move: m ? moveLabel(m) : 'Start', score: formatScore(e?.score, e?.terminal), cls: m && classified ? m.class : null };
}

/** The "By phase" rows. A row neither side has a number for is left out. */
export function phaseRows(report: Pick<GameReport, 'phases' | 'advanced'>): ({ label: string } & SideNumbers)[] {
  const { phases, advanced } = report;
  return [
    { label: 'Opening', ...phases.opening },
    { label: 'Middlegame', ...phases.middlegame },
    { label: 'Endgame', ...phases.endgame },
    { label: 'Tactics', ...advanced.tactics },
    { label: 'Strategy', ...advanced.strategy },
  ].filter((r) => r.white !== null || r.black !== null);
}

/** "chess.com: 66.4 / 58.2" (White / Black), or null when the site gave no usable numbers. */
export function siteAccuracyLine(game: Pick<StoredGame, 'source' | 'siteAccuracy'>): string | null {
  const site = game.source === 'chesscom' ? 'chess.com' : game.source === 'lichess' ? 'Lichess' : null;
  const a = game.siteAccuracy;
  const ok = (n: number) => n >= 0 && n <= 100;
  return site && a && ok(a.white) && ok(a.black) ? `${site}: ${a.white.toFixed(1)} / ${a.black.toFixed(1)}` : null;
}
