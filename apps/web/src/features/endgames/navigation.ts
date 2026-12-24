/** Moving through the endgame library: topic by topic, in library order. */
import type { EndgameProgress } from './endgameLogic.ts';
import { ENDGAMES, TOPICS, type EndgamePosition, type EndgameSectionId, type EndgameTopic } from './positions.ts';

export const positionsOfTopic = (topic: string): EndgamePosition[] => ENDGAMES.filter((p) => p.topic === topic);

export const topicsOfSection = (section: EndgameSectionId): EndgameTopic[] => TOPICS.filter((t) => t.section === section);

export const positionsOfSection = (section: EndgameSectionId): EndgamePosition[] =>
  topicsOfSection(section).flatMap((t) => positionsOfTopic(t.id));

/** The position after this one: the next in its topic, then the next topic, and round to the start. */
export function nextPosition(id: string): { position: EndgamePosition; newTopic: boolean } {
  const i = ENDGAMES.findIndex((p) => p.id === id);
  const position = ENDGAMES[(i + 1) % ENDGAMES.length]!;
  return { position, newTopic: position.topic !== ENDGAMES[i]?.topic };
}

/** Where "Start" or "Continue" goes in a topic: the first unsolved position, or the first when all are solved. */
export function continueIn(topic: string, progress: EndgameProgress): EndgamePosition | undefined {
  const items = positionsOfTopic(topic);
  return items.find((p) => !progress[p.id]?.solved) ?? items[0];
}

export const taskLine = (p: Pick<EndgamePosition, 'side' | 'goal'>): string =>
  `${p.side === 'w' ? 'White' : 'Black'} to move and ${p.goal}`;
