/** Stand-ins for the database, used by the sync tests only. */
import type { TableName } from '../backup/backupLogic.ts';
import { BACKUP_TABLES } from '../backup/backupLogic.ts';
import { emptyTables, type SyncTables, type Writes } from './mergeLogic.ts';
import type { LocalStore, Step, SyncState } from './runLogic.ts';

export const DB_VERSION = 6;

const PRIMARY: Partial<Record<TableName, string>> = { kv: 'key', daily: 'date', coachDays: 'date', reviews: 'puzzleId', games: 'key', analyses: 'gameKey', selfReviews: 'gameKey' };

/** bulkDelete then bulkPut by primary key, as the Dexie side does. Changes `tables`. */
export function applyWrites(tables: SyncTables, writes: Writes): void {
  for (const t of BACKUP_TABLES) {
    const pk = PRIMARY[t] ?? 'id';
    const rows = new Map((tables[t] as unknown as Record<string, unknown>[]).map((r) => [r[pk], r]));
    for (const k of writes.remove[t] ?? []) rows.delete(k);
    for (const r of (writes.put[t] ?? []) as Record<string, unknown>[]) rows.set(r[pk], structuredClone(r));
    (tables as unknown as Record<string, unknown[]>)[t] = [...rows.values()];
  }
}

export function tablesOf(part: Partial<Record<TableName, unknown[]>>): SyncTables {
  return { ...emptyTables(), ...part } as SyncTables;
}

export class FakeLocal implements LocalStore {
  dbVersion = DB_VERSION;
  state: SyncState | null = null;
  tables: SyncTables;
  constructor(tables: SyncTables = emptyTables()) {
    this.tables = tables;
  }
  async read() {
    return structuredClone({ state: this.state, tables: this.tables });
  }
  async transact<T>(step: (state: SyncState | null, tables: SyncTables) => Step<T>): Promise<T> {
    const r = step(structuredClone(this.state), structuredClone(this.tables));
    if (r.writes) applyWrites(this.tables, r.writes);
    if (r.state !== undefined) this.state = structuredClone(r.state);
    return r.result;
  }
}
