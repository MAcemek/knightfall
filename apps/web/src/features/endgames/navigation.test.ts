import { describe, expect, it } from 'vitest';
import { continueIn, nextPosition, positionsOfSection, positionsOfTopic, taskLine } from './navigation.ts';
import { ENDGAMES, SECTIONS, TOPICS } from './positions.ts';

const first = positionsOfTopic(TOPICS[0]!.id);

describe('endgame navigation', () => {
  it('sections cover the library once, in order', () => {
    expect(SECTIONS.flatMap((s) => positionsOfSection(s.id))).toEqual([...ENDGAMES]);
  });

  it('goes through a topic, then into the next one, then round', () => {
    expect(nextPosition(first[0]!.id)).toEqual({ position: first[1], newTopic: false });
    expect(nextPosition(first.at(-1)!.id)).toEqual({ position: positionsOfTopic(TOPICS[1]!.id)[0], newTopic: true });
    expect(nextPosition(ENDGAMES.at(-1)!.id).position).toBe(ENDGAMES[0]);
  });

  it('continues at the first unsolved position of a topic', () => {
    const solved = { [first[0]!.id]: { solved: true, best: 3 } };
    expect(continueIn(TOPICS[0]!.id, {})).toBe(first[0]);
    expect(continueIn(TOPICS[0]!.id, solved)).toBe(first[1]);
    const all = Object.fromEntries(first.map((p) => [p.id, { solved: true, best: 3 }]));
    expect(continueIn(TOPICS[0]!.id, all)).toBe(first[0]);
  });

  it('writes the task in one line', () => {
    expect(taskLine({ side: 'w', goal: 'win' })).toBe('White to move and win');
    expect(taskLine({ side: 'b', goal: 'draw' })).toBe('Black to move and draw');
  });
});
