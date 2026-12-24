import type { EndgameProgress } from './endgameLogic.ts';
import { ENDGAMES } from './positions.ts';

export interface EndgameSummary {
  solved: number;
  total: number;
  /** The first unsolved position in library order; null when everything is solved. */
  next: { id: string; title: string } | null;
}

/** How far the player is through the endgame library. Takes undefined while progress is still loading. */
export function endgameSummary(progress: EndgameProgress | undefined): EndgameSummary {
  let solved = 0;
  let next: EndgameSummary['next'] = null;
  for (const p of ENDGAMES) {
    if (progress?.[p.id]?.solved) solved++;
    else next ??= { id: p.id, title: p.title };
  }
  return { solved, total: ENDGAMES.length, next };
}
