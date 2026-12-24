import { db, getKV, KEYS, setKV } from '../../shared/db.ts';

/** Which theme guides the player has closed, so a session only opens the guide the first time. */
export function readGuides(): Promise<string[]> {
  return getKV<string[]>(KEYS.themeGuidesRead, []).catch(() => []);
}

export async function markGuideRead(theme: string): Promise<void> {
  try {
    await db.transaction('rw', db.kv, async () => {
      const read = await getKV<string[]>(KEYS.themeGuidesRead, []);
      if (!read.includes(theme)) await setKV(KEYS.themeGuidesRead, [...read, theme]);
    });
  } catch {
    /* storage unavailable: the guide opens again next time */
  }
}
