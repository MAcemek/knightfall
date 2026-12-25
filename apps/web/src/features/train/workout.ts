/** Today's workout: three short steps picked from what the player has really done. No React, no storage. */

import { themeLabel, themeLabelInSentence } from '../../shared/themes.ts';
import type { ThemeMastery } from './themeMastery.ts';

export const STEP_KINDS = ['missed', 'lines', 'theme', 'endgame', 'lesson', 'vision', 'blunder'] as const;
export type StepKind = (typeof STEP_KINDS)[number];

export const WORKOUT_SIZE = 3;
const THEME_GOAL = 5;
const BLUNDER_GOAL = 5;
const MAX_REVIEWS = 5;
const MAX_LINES = 3;

export interface Step {
  kind: StepKind;
  /** The theme, endgame id or lesson id; empty for the rest. */
  target: string;
  /** Endgame or lesson title; empty for the rest. */
  name: string;
  /** How many answers finish the step. */
  goal: number;
  /** theme: percent solved when picked. lesson: lessons done when picked. */
  base: number;
  /** Set when something that keeps no date (board vision) was done. */
  done?: boolean;
}

export interface WorkoutFacts {
  reviewsDue: number;
  linesDue: number;
  /** The weakest theme with enough attempts. */
  weak: { theme: string; percent: number } | null;
  endgame: { id: string; title: string } | null;
  lesson: { id: string; title: string } | null;
  lessonsDone: number;
}

export interface Activity {
  reviewsToday: number;
  linesToday: number;
  /** Theme training answers today, by theme. */
  themeToday: Partial<Record<string, number>>;
  solvedEndgames: readonly string[];
  lessonsDone: number;
  blunderToday: number;
}

/** Themes with enough attempts and room to improve, lowest solve rate first. */
export function weakestThemes(mastery: readonly ThemeMastery[], limit = 3): ThemeMastery[] {
  return mastery
    .filter((m) => m.level !== 'new' && m.solvedPercent < 80)
    .sort((a, b) => a.solvedPercent - b.solvedPercent || b.attempts - a.attempts)
    .slice(0, limit);
}

const make = (kind: StepKind, goal: number, target = '', name = '', base = 0): Step => ({ kind, target, name, goal, base });

/** Lines and lessons are both opening work, so a workout takes only one of them. */
const group = (kind: StepKind) => (kind === 'lesson' ? 'lines' : kind);

/** The first three that apply, in order of preference. */
export function chooseSteps(f: WorkoutFacts): Step[] {
  const all: (Step | null)[] = [
    f.reviewsDue > 0 ? make('missed', Math.min(MAX_REVIEWS, f.reviewsDue)) : null,
    f.linesDue > 0 ? make('lines', Math.min(MAX_LINES, f.linesDue)) : null,
    f.weak ? make('theme', THEME_GOAL, f.weak.theme, '', f.weak.percent) : null,
    f.endgame ? make('endgame', 1, f.endgame.id, f.endgame.title) : null,
    f.lesson ? make('lesson', 1, f.lesson.id, f.lesson.title, f.lessonsDone) : null,
    make('vision', 1),
    make('blunder', BLUNDER_GOAL),
  ];
  const out: Step[] = [];
  for (const s of all) {
    if (s && out.length < WORKOUT_SIZE && !out.some((o) => group(o.kind) === group(s.kind))) out.push(s);
  }
  return out;
}

export function isStepDone(step: Step, a: Activity): boolean {
  if (step.done) return true;
  switch (step.kind) {
    case 'missed':
      return a.reviewsToday >= step.goal;
    case 'lines':
      return a.linesToday >= step.goal;
    case 'theme':
      return (a.themeToday[step.target] ?? 0) >= step.goal;
    case 'endgame':
      return a.solvedEndgames.includes(step.target);
    case 'lesson':
      return a.lessonsDone > step.base;
    case 'blunder':
      return a.blunderToday >= step.goal;
    default:
      return false;
  }
}

export interface StepText {
  title: string;
  reason: string;
  button: string;
  to: string;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function stepText(s: Step): StepText {
  switch (s.kind) {
    case 'missed':
      return { title: 'Fix missed puzzles', reason: `${count(s.goal, 'puzzle')} you missed, ready to try again.`, button: 'Review', to: '/train/review' };
    case 'lines':
      return { title: 'Refresh your openings', reason: `${count(s.goal, 'opening line')} to go over before you forget.`, button: 'Practise', to: '/train/openings' };
    case 'theme':
      return { title: `Work on: ${themeLabel(s.target)}`, reason: `You solve ${s.base}% of ${themeLabelInSentence(s.target)} puzzles. Do ${s.goal} of them.`, button: 'Train', to: `/train/theme/${s.target}` };
    case 'endgame':
      return { title: s.name || 'Next endgame', reason: 'Your next endgame to learn.', button: 'Play it', to: `/train/endgames/${s.target}` };
    case 'lesson':
      return { title: s.name || 'Next opening lesson', reason: 'Your next opening lesson.', button: 'Learn', to: s.target ? `/train/openings/learn/${s.target}` : '/train/openings' };
    case 'vision':
      return { title: 'Board vision drill', reason: 'A short timed drill to know the board better.', button: 'Play', to: '/train/vision' };
    default:
      return { title: 'Blunder check', reason: `Judge ${s.goal} moves: safe or not?`, button: 'Check', to: '/train/blunder-check' };
  }
}

const isStep = (x: unknown): x is Step => {
  const s = x as Partial<Step> | null;
  return (
    !!s && typeof s === 'object' && (STEP_KINDS as readonly unknown[]).includes(s.kind) && typeof s.target === 'string' && typeof s.name === 'string' &&
    Number.isInteger(s.goal) && (s.goal as number) > 0 && Number.isFinite(s.base) && (s.done === undefined || typeof s.done === 'boolean')
  );
};

/** The stored steps when they are well formed and belong to `date`, otherwise null. */
export function readWorkout(raw: unknown, date: string): Step[] | null {
  const v = raw as { date?: unknown; steps?: unknown } | null;
  if (!v || typeof v !== 'object' || v.date !== date || !Array.isArray(v.steps)) return null;
  return v.steps.length > 0 && v.steps.length <= WORKOUT_SIZE && v.steps.every(isStep) ? v.steps : null;
}
