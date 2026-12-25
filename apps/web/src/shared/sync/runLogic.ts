import { SYNC_MAX_BYTES } from '@knightfall/core';
import { openProgress, sealProgress } from '../backup/transferLogic.ts';
import { newSyncCode, syncSecrets } from './codeLogic.ts';
import { baseOf, localDiffers, merge, validTables, writesFor, type SyncBase, type SyncTables, type Writes } from './mergeLogic.ts';
import { buildPayload, parsePayload, type Payload } from './payloadLogic.ts';

/**
 * One sync run, without Dexie or fetch: syncStore.ts supplies both. The order is what keeps progress safe: the merge is
 * written to this device first, remembering only what the server is known to hold, and the upload comes after. A run
 * that dies in between leaves this device ahead, and the next run sends it.
 */

/** Stored in KV `sync`. */
export interface SyncState {
  code: string;
  etag: string | null;
  base: SyncBase | null;
  copyId: string | null;
  omitted: Record<string, string>;
  lastSyncAt: number | null;
  lastUploadAt: number | null;
}

export interface Step<T> {
  writes?: Writes;
  /** undefined leaves the sync state alone; null turns sync off. */
  state?: SyncState | null;
  result: T;
}

export interface LocalStore {
  dbVersion: number;
  read(): Promise<{ state: SyncState | null; tables: SyncTables }>;
  /** One read-write transaction over every table: `step` runs synchronously on what was read, and its writes go in. */
  transact<T>(step: (state: SyncState | null, tables: SyncTables) => Step<T>): Promise<T>;
}

export type Failure = 'offline' | 'unavailable' | 'busy' | 'full' | 'too-large' | 'error';

export type GetReply = { kind: 'ok'; body: Uint8Array; etag: string } | { kind: 'unchanged' | 'missing' | 'deleted' | Failure };
export type PutReply = { kind: 'ok'; etag: string } | { kind: 'conflict' | 'deleted' | Failure };

export interface Remote {
  get(id: string, etag: string | null): Promise<GetReply>;
  put(id: string, body: Uint8Array, condition: { ifMatch: string } | { create: true }): Promise<PutReply>;
  remove(id: string): Promise<{ kind: 'ok' | Failure }>;
}

export interface Env {
  local: LocalStore;
  remote: Remote;
  now: () => number;
  /** Whether this device's data may be changed at this moment (asked inside the transaction). */
  mayApply: () => boolean;
  newId?: () => string;
  maxBytes?: number;
}

export type Status =
  | 'synced' | 'unchanged' | 'waiting' | 'off' | 'deleted' | 'newer' | 'unreadable' | 'not-found' | Failure;

export interface Outcome {
  status: Status;
  /** This device's data changed: what pages hold in memory is out of date. */
  changedLocal: boolean;
  code?: string;
}

const MAX_TRIES = 3;

const newId = (env: Env): string =>
  env.newId?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

type Opened = { ok: true; payload: Payload } | { ok: false; status: 'newer' | 'unreadable' };

async function open(env: Env, body: Uint8Array, key: CryptoKey): Promise<Opened> {
  let text: string;
  try {
    text = await openProgress(body, key);
  } catch {
    return { ok: false, status: 'unreadable' };
  }
  const r = parsePayload(text, env.local.dbVersion);
  return r.ok ? r : { ok: false, status: r.reason };
}

function build(env: Env, tables: SyncTables, copyId: string, omitted: Record<string, string>, key: CryptoKey) {
  return buildPayload(
    { tables, dbVersion: env.local.dbVersion, now: env.now(), copyId, omitted },
    (text) => sealProgress(text, key),
    env.maxBytes ?? SYNC_MAX_BYTES,
  );
}

/** Change the sync state, unless sync was turned off (or restarted with another code) meanwhile. */
function setState(env: Env, code: string, next: (cur: SyncState) => SyncState | null): Promise<void> {
  return env.local.transact((cur) => (cur?.code === code ? { state: next(cur), result: undefined } : { result: undefined }));
}

export function turnOff(env: Env): Promise<void> {
  return env.local.transact(() => ({ state: null, result: undefined }));
}

interface Upload {
  tables: SyncTables;
  etag: string | null;
  copyId: string;
  omitted: Record<string, string>;
}

type Merged = { status: 'off' } | { status: 'waiting' } | { status: 'newer'; changed: boolean } | { status: 'ok'; changed: boolean; upload: Upload | null };

/** The sync of a device that already has a copy. */
export async function runSync(env: Env): Promise<Outcome> {
  let changedLocal = false;
  const done = (status: Status): Outcome => ({ status, changedLocal });

  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const { state, tables } = await env.local.read();
    if (!state) return done('off');
    const { code } = state;
    const { id, key } = await syncSecrets(code);
    // With nothing new here, an unchanged copy needs no download.
    const differs = localDiffers(state.base, tables, state.omitted);
    const reply = await env.remote.get(id, differs ? null : state.etag);

    if (reply.kind === 'unchanged') {
      await setState(env, code, (cur) => ({ ...cur, lastSyncAt: env.now() }));
      return done(changedLocal ? 'synced' : 'unchanged');
    }
    if (reply.kind === 'deleted') {
      await setState(env, code, () => null);
      return done('deleted');
    }
    if (reply.kind !== 'ok' && reply.kind !== 'missing') return done(reply.kind);

    let remote: { payload: Payload; etag: string } | null = null;
    if (reply.kind === 'ok') {
      const opened = await open(env, reply.body, key);
      if (!opened.ok) return done(opened.status);
      remote = { payload: opened.payload, etag: reply.etag };
    }

    const merged = await env.local.transact<Merged>((cur, now) => {
      if (cur?.code !== code) return { result: { status: 'off' } };
      if (!remote) {
        // The copy was lost (never a reason to delete here): send this device's progress as a new one.
        const upload = { tables: validTables(now), etag: null, copyId: newId(env), omitted: {} };
        return { state: { ...cur, etag: null, base: null, copyId: null, omitted: {} }, result: { status: 'ok', changed: false, upload } };
      }
      const { payload } = remote;
      // What was remembered belongs to one copy: after a re-made copy, nothing in it says what was deleted.
      const base = cur.copyId === payload.copyId ? cur.base : null;
      const r = merge(base, now, payload.tables, { noDeletes: payload.skipped > 0, omitted: payload.omitted });
      if (r.changedLocal && !env.mayApply()) return { result: { status: 'waiting' } };
      const writes = r.changedLocal ? writesFor(now, r.merged) : undefined;
      // Rows this version cannot read would be lost by replacing the copy: take what can be read and send nothing.
      if (payload.skipped > 0) return { writes, result: { status: 'newer', changed: r.changedLocal } };
      const upload = r.changedRemote
        ? { tables: r.merged, etag: remote.etag, copyId: payload.copyId ?? newId(env), omitted: payload.omitted }
        : null;
      return {
        writes,
        state: { ...cur, etag: remote.etag, base: baseOf(payload.tables), copyId: payload.copyId, omitted: payload.omitted, lastSyncAt: env.now() },
        result: { status: 'ok', changed: r.changedLocal, upload },
      };
    });

    if (merged.status === 'off' || merged.status === 'waiting') return done(merged.status);
    changedLocal ||= merged.changed;
    if (merged.status === 'newer') return done('newer');
    const { upload } = merged;
    if (!upload) return done(changedLocal ? 'synced' : 'unchanged');

    const built = await build(env, upload.tables, upload.copyId, upload.omitted, key);
    if (!built.ok) return done('too-large');
    const put = await env.remote.put(id, built.body, upload.etag ? { ifMatch: upload.etag } : { create: true });
    if (put.kind === 'conflict') continue;
    if (put.kind === 'deleted') {
      await setState(env, code, () => null);
      return done('deleted');
    }
    if (put.kind !== 'ok') return done(put.kind);
    await setState(env, code, (cur) => ({
      ...cur,
      etag: put.etag,
      base: baseOf(built.uploaded),
      copyId: upload.copyId,
      omitted: built.omitted,
      lastSyncAt: env.now(),
      lastUploadAt: env.now(),
    }));
    return done('synced');
  }
  // Another device kept writing at the same time: the next trigger tries again.
  return done('busy');
}

/** Turn sync on: a new code and a first copy. Nothing is stored here unless the upload succeeded. */
export async function createSync(env: Env): Promise<Outcome> {
  const fail = (status: Status): Outcome => ({ status, changedLocal: false });
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const { state, tables } = await env.local.read();
    if (state) return { status: 'synced', changedLocal: false, code: state.code };
    const code = newSyncCode();
    const { id, key } = await syncSecrets(code);
    const copyId = newId(env);
    const built = await build(env, validTables(tables), copyId, {}, key);
    if (!built.ok) return fail('too-large');
    const put = await env.remote.put(id, built.body, { create: true });
    if (put.kind === 'conflict' || put.kind === 'deleted') continue;
    if (put.kind !== 'ok') return fail(put.kind);
    await env.local.transact((cur) =>
      cur
        ? { result: undefined }
        : {
            state: { code, etag: put.etag, base: baseOf(built.uploaded), copyId, omitted: built.omitted, lastSyncAt: env.now(), lastUploadAt: env.now() },
            result: undefined,
          },
    );
    return { status: 'synced', changedLocal: false, code };
  }
  return fail('error');
}

/** Join with a code from another device: both sets of progress are combined. A wrong code never creates a copy. */
export async function joinSync(env: Env, code: string): Promise<Outcome> {
  const fail = (status: Status): Outcome => ({ status, changedLocal: false });
  const { id, key } = await syncSecrets(code);
  const reply = await env.remote.get(id, null);
  if (reply.kind === 'missing') return fail('not-found');
  if (reply.kind === 'unchanged') return fail('error');
  if (reply.kind !== 'ok') return fail(reply.kind);
  const opened = await open(env, reply.body, key);
  if (!opened.ok) return fail(opened.status);
  const { payload } = opened;
  if (payload.skipped > 0) return fail('newer');

  const changed = await env.local.transact<boolean | 'waiting' | 'joined'>((cur, tables) => {
    if (cur) return { result: 'joined' as const };
    const r = merge(null, tables, payload.tables, { omitted: payload.omitted });
    if (r.changedLocal && !env.mayApply()) return { result: 'waiting' as const };
    return {
      writes: r.changedLocal ? writesFor(tables, r.merged) : undefined,
      state: { code, etag: reply.etag, base: baseOf(payload.tables), copyId: payload.copyId, omitted: payload.omitted, lastSyncAt: env.now(), lastUploadAt: null },
      result: r.changedLocal,
    };
  });
  if (changed === 'waiting') return fail('waiting');
  if (changed === 'joined') return fail('error');
  // Send what only this device had. If that fails the next run does it: the join itself is done.
  const after = await runSync(env).catch((): Outcome => ({ status: 'error', changedLocal: false }));
  return { status: after.status === 'deleted' ? 'deleted' : 'synced', changedLocal: changed || after.changedLocal };
}

/** Delete the online copy, then turn sync off here. Other devices find out on their next run. */
export async function deleteOnline(env: Env): Promise<Outcome> {
  const { state } = await env.local.read();
  if (!state) return { status: 'off', changedLocal: false };
  const { id } = await syncSecrets(state.code);
  const r = await env.remote.remove(id);
  if (r.kind !== 'ok') return { status: r.kind, changedLocal: false };
  await turnOff(env);
  return { status: 'deleted', changedLocal: false };
}
