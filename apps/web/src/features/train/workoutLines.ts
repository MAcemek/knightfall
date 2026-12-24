/** The line of real progress under each Train hub card. No React, no storage. */

import { DRILL_ORDER, DRILLS, type VisionBests } from '../vision/visionLogic.ts';

export function visionLine(bests: VisionBests): string {
  for (const drill of DRILL_ORDER) {
    const best = Math.max(bests[`${drill}-w`] ?? 0, bests[`${drill}-b`] ?? 0);
    if (best <= 0) continue;
    return drill === 'find' ? `Best: ${best} in ${DRILLS.find.durationMs / 1000} s` : `Best in ${DRILLS[drill].title}: ${best}`;
  }
  return 'No best score yet';
}

export function woodLine(sets: number, active: { round: number; done: number; total: number } | null): string {
  if (active) return `Round ${active.round}, ${active.done} of ${active.total}`;
  return sets ? 'Round finished. Ready for the next one' : 'No set yet';
}

export function blunderLine(today: number, ever: number): string {
  if (today) return `${today} judged today`;
  return ever ? `${ever} judged so far` : 'No positions judged yet';
}

export function openingLine(linesDue: number, lessons: { done: number; total: number }): string {
  const learned = `${lessons.done} of ${lessons.total} lessons done`;
  return linesDue ? `${linesDue} ${linesDue === 1 ? 'line' : 'lines'} due · ${learned}` : learned;
}

export function assignmentLine(todo: number, made: number): string {
  if (todo) return `${todo} to do`;
  return made ? `${made} made by you` : 'No assignments yet';
}
