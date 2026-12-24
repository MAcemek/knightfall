import { getKV, KEYS } from '../../shared/db.ts';
import type { SavedGame, SavedKind } from './homeLogic.ts';

type Check = (raw: unknown) => { startedAt: number; status: string } | null;

/** Each game's own reader, loaded only when something is saved, so the game code stays out of the Home bundle. */
const SOURCES: { kind: SavedKind; key: string; load: () => Promise<Check> }[] = [
  { kind: 'bot', key: KEYS.botGame, load: async () => (await import('../play/playLogic.ts')).sanitizeBotGame },
  { kind: 'computer', key: KEYS.legacyAiGame, load: async () => (await import('../../legacy/ai/aiLogic.ts')).sanitizeAiGame },
  { kind: 'otb', key: KEYS.otbGame, load: async () => (await import('../../legacy/otb/otbLogic.ts')).sanitizeOtbGame },
];

/** The unfinished saved games. Only reads. Anything corrupt, finished or unreadable counts as none. */
export async function readSavedGames(): Promise<SavedGame[]> {
  const found = await Promise.all(
    SOURCES.map(async ({ kind, key, load }): Promise<SavedGame | null> => {
      try {
        const raw = await getKV<unknown>(key, null);
        if (!raw) return null;
        const game = (await load())(raw);
        return game && game.status !== 'over' ? { kind, startedAt: game.startedAt } : null;
      } catch {
        return null;
      }
    }),
  );
  return found.filter((g): g is SavedGame => g !== null);
}
