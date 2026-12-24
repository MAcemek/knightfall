import { describe, expect, it } from 'vitest';
import type { EndgameProgress } from './endgameLogic.ts';
import { endgameSummary } from './endgameSummary.ts';
import { ENDGAMES } from './positions.ts';

const solved = (ids: string[]): EndgameProgress => Object.fromEntries(ids.map((id) => [id, { solved: true, best: 5 }]));

describe('endgameSummary', () => {
  it('starts at the first position, also while progress is loading', () => {
    const first = { id: ENDGAMES[0]!.id, title: ENDGAMES[0]!.title };
    expect(endgameSummary({})).toEqual({ solved: 0, total: ENDGAMES.length, next: first });
    expect(endgameSummary(undefined)).toEqual({ solved: 0, total: ENDGAMES.length, next: first });
  });

  it('skips solved positions and ignores unknown ids', () => {
    const s = endgameSummary(solved([ENDGAMES[0]!.id, ENDGAMES[2]!.id, 'gone']));
    expect(s.solved).toBe(2);
    expect(s.next?.id).toBe(ENDGAMES[1]!.id);
  });

  it('has nothing next when everything is solved', () => {
    expect(endgameSummary(solved(ENDGAMES.map((p) => p.id)))).toEqual({ solved: ENDGAMES.length, total: ENDGAMES.length, next: null });
  });
});
