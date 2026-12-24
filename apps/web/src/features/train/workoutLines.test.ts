import { describe, expect, it } from 'vitest';
import { assignmentLine, blunderLine, openingLine, visionLine, woodLine } from './workoutLines.ts';

describe('hub card lines', () => {
  it('shows real progress', () => {
    expect(visionLine({ 'find-w': 20, 'find-b': 23 })).toBe('Best: 23 in 30 s');
    expect(visionLine({ 'shade-w': 14 })).toBe('Best in Light or dark: 14');
    expect(woodLine(1, { round: 2, done: 64, total: 200 })).toBe('Round 2, 64 of 200');
    expect(blunderLine(0, 40)).toBe('40 judged so far');
    expect(openingLine(4, { done: 2, total: 20 })).toBe('4 lines due · 2 of 20 lessons done');
    expect(assignmentLine(2, 1)).toBe('2 to do');
  });
  it('says so when there is nothing yet', () => {
    expect(visionLine({})).toBe('No best score yet');
    expect(woodLine(0, null)).toBe('No set yet');
    expect(blunderLine(0, 0)).toBe('No positions judged yet');
    expect(openingLine(0, { done: 0, total: 20 })).toBe('0 of 20 lessons done');
    expect(assignmentLine(0, 0)).toBe('No assignments yet');
  });
});
