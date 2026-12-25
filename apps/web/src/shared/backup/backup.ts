import { db, getKV, KEYS, setKV } from '../db.ts';
import { downloadJson } from '../download.ts';
import { BACKUP_TABLES, DEVICE_KEYS, backupFileName, buildBackup, isFreshDevice, type CleanBackup, type TableName } from './backupLogic.ts';

/** Dexie side of the progress backup. The rules and validation live in backupLogic.ts. */

/** Every table in one read transaction, so the file is a consistent snapshot. Returns JSON text. */
export async function createBackup(): Promise<string> {
  const tables = await db.transaction('r', db.tables, async () => {
    const out = {} as Record<TableName, unknown[]>;
    for (const name of BACKUP_TABLES) out[name] = await db.table(name).toArray();
    return out;
  });
  return JSON.stringify(buildBackup(tables, db.verno, new Date().toISOString()));
}

/** Download a backup of this device. Returns the file name. */
export async function saveBackup(): Promise<string> {
  const text = await createBackup();
  const now = new Date();
  const name = backupFileName(now, await getKV<string | null>(KEYS.playerName, null));
  downloadJson(name, text);
  // Device-only key: never written into a backup file and never restored from one.
  try {
    await setKV(KEYS.lastBackupAt, now.toISOString());
  } catch {
    /* the file was saved; only the reminder timestamp is lost */
  }
  return name;
}

export interface DeviceCounts {
  attempts: number;
  battles: number;
  games: number;
  customPuzzles: number;
  rating: number | null;
  playerName: string | null;
}

/** What this device holds now, shown beside the backup file's numbers before a replace. */
export async function deviceCounts(): Promise<DeviceCounts> {
  const [attempts, battles, games, customPuzzles, rating, playerName] = await Promise.all([
    db.attempts.count(),
    db.battles.count(),
    db.games.count(),
    db.customPuzzles.count(),
    getKV<{ rating?: number } | null>(KEYS.puzzleRating, null),
    getKV<string | null>(KEYS.playerName, null),
  ]);
  return { attempts, battles, games, customPuzzles, rating: typeof rating?.rating === 'number' ? Math.round(rating.rating) : null, playerName };
}

/** True when replacing this device's data loses nothing (see isFreshDevice). */
export async function isThisDeviceFresh(): Promise<boolean> {
  const counts: Partial<Record<TableName, number>> = {};
  for (const name of BACKUP_TABLES) if (name !== 'kv') counts[name] = await db.table(name).count();
  return isFreshDevice(counts, (await db.kv.toCollection().primaryKeys()) as string[]);
}

/**
 * Replace everything on this device with a validated backup, in ONE transaction: any error aborts it and nothing changes.
 * This device's own battle code and token are kept, ratedPending is never restored.
 * Sync is turned off (its key is not kept): an old backup would otherwise look like mass deletion. Resolves to true when it was on.
 * When a later db.version(n) adds an upgrade() function, older backups must be migrated here too before they are written.
 */
export async function restoreBackup(clean: CleanBackup): Promise<boolean> {
  return db.transaction('rw', db.tables, async () => {
    const wasSynced = !!(await db.kv.get(KEYS.sync));
    const own = (await db.kv.bulkGet([...DEVICE_KEYS.filter((k) => k !== 'ratedPending' && k !== KEYS.sync)])).filter((r) => r !== undefined);
    for (const name of BACKUP_TABLES) await db.table(name).clear();
    for (const name of BACKUP_TABLES) {
      if (clean.tables[name].length) await db.table(name).bulkAdd(clean.tables[name]);
    }
    if (own.length) await db.kv.bulkPut(own);
    return wasSynced;
  });
}
