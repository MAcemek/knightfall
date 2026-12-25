import { BACKUP_TABLES, BACKUP_VERSION, buildBackup, parseBackup } from '../backup/backupLogic.ts';
import type { StoredAnalysis } from '../db.ts';
import { emptyTables, rowHash, type SyncTables } from './mergeLogic.ts';

/**
 * What a synced copy holds (pure): the shape of a backup file, so every row is checked on the way in, plus the id of
 * this copy and the reviews left out to fit the size limit.
 */

export interface Payload {
  tables: SyncTables;
  /** Made when the copy is created. A different id means the copy was lost and made again. */
  copyId: string | null;
  /** Reviews left out for size: game key to row hash. */
  omitted: Record<string, string>;
  /** Rows this version of the app could not read. */
  skipped: number;
}

export type ParsedPayload = { ok: true; payload: Payload } | { ok: false; reason: 'newer' | 'unreadable' };

/** A report without its moves: the labels and accuracy are rebuilt from the evaluations (shared/analysis/refresh.ts). */
export function slimAnalysis(row: StoredAnalysis): StoredAnalysis {
  return { ...row, report: { ...row.report, version: 0 as StoredAnalysis['report']['version'], moves: [], keyMoments: [] } };
}

export interface BuildInput {
  tables: SyncTables;
  dbVersion: number;
  now: number;
  copyId: string;
  /** What the copy being replaced had left out. */
  omitted: Record<string, string>;
}

export type Built = { ok: true; body: Uint8Array; uploaded: SyncTables; omitted: Record<string, string> } | { ok: false };

/** Seal the copy, leaving out the oldest reviews if that is what it takes to fit. No other table is ever shortened. */
export async function buildPayload(input: BuildInput, seal: (text: string) => Promise<Uint8Array>, maxBytes: number): Promise<Built> {
  const reviews = [...input.tables.analyses].sort((a, b) => b.analysedAt - a.analysedAt).map(slimAnalysis);
  const games = new Set(input.tables.games.map((g) => g.key));
  let count = reviews.length;
  for (;;) {
    const kept = reviews.slice(0, count);
    const included = new Set(kept.map((a) => a.gameKey));
    const omitted: Record<string, string> = {};
    for (const [key, hash] of Object.entries(input.omitted)) if (games.has(key) && !included.has(key)) omitted[key] = hash;
    for (const a of reviews.slice(count)) omitted[a.gameKey] = rowHash('analyses', a);
    const uploaded: SyncTables = { ...input.tables, analyses: kept };
    const file = buildBackup(uploaded, input.dbVersion, new Date(input.now).toISOString());
    const body = await seal(JSON.stringify({ ...file, copyId: input.copyId, omitted }));
    if (body.byteLength <= maxBytes) return { ok: true, body, uploaded, omitted };
    if (count === 0) return { ok: false };
    count = Math.min(count - 1, Math.floor(count * 0.85));
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export function parsePayload(text: string, dbVersion: number): ParsedPayload {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  if (!isObj(raw) || !isObj(raw.tables) || typeof raw.dbVersion !== 'number' || typeof raw.version !== 'number') return { ok: false, reason: 'unreadable' };
  if (raw.dbVersion > dbVersion || raw.version > BACKUP_VERSION) return { ok: false, reason: 'newer' };
  const copyId = typeof raw.copyId === 'string' ? raw.copyId : null;
  const omitted: Record<string, string> = {};
  if (isObj(raw.omitted)) for (const [k, v] of Object.entries(raw.omitted)) if (typeof v === 'string') omitted[k] = v;
  const tables = raw.tables;
  // A device with no progress yet has an empty copy, which parseBackup refuses for a file.
  if (BACKUP_TABLES.every((t) => Array.isArray(tables[t]) && (tables[t] as unknown[]).length === 0)) {
    return { ok: true, payload: { tables: emptyTables(), copyId, omitted, skipped: 0 } };
  }
  const r = parseBackup(text, dbVersion);
  if (!r.ok) return { ok: false, reason: 'unreadable' };
  return { ok: true, payload: { tables: r.backup.tables, copyId, omitted, skipped: r.summary.skipped } };
}
