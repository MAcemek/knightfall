import { useSyncExternalStore } from 'react';
import { isAnalysisRunning } from '../analysis/busy.ts';
import { BACKUP_TABLES } from '../backup/backupLogic.ts';
import { db, getKV, KEYS } from '../db.ts';
import { syncReviewQueue } from '../progress/reviews.ts';
import { canReloadNow, isTypingTarget } from '../pwa/updateLogic.ts';
import { toast } from '../toast.tsx';
import { emptyTables, localDiffers, type SyncTables, type Writes } from './mergeLogic.ts';
import {
  createSync, deleteOnline, joinSync, runSync, turnOff,
  type Env, type LocalStore, type Outcome, type Remote, type Status, type SyncState,
} from './runLogic.ts';
import { isPlayingPath, mayChangeData, MANUAL_GAP_MS, uploadDue } from './scheduleLogic.ts';

/** The app's side of sync: the database, the server, and keeping several tabs out of each other's way. */

/* ---------- this device ---------- */

async function readAll(): Promise<{ state: SyncState | null; tables: SyncTables }> {
  const tables = emptyTables() as unknown as Record<string, unknown[]>;
  for (const t of BACKUP_TABLES) tables[t] = await db.table(t).toArray();
  return { state: await getKV<SyncState | null>(KEYS.sync, null), tables: tables as unknown as SyncTables };
}

async function apply(writes: Writes): Promise<void> {
  for (const t of BACKUP_TABLES) {
    const remove = writes.remove[t];
    const put = writes.put[t];
    if (remove?.length) await db.table(t).bulkDelete(remove);
    if (put?.length) await db.table(t).bulkPut(put);
  }
}

const local: LocalStore = {
  dbVersion: db.verno,
  read: () => db.transaction('r', db.tables, readAll),
  transact: (step) =>
    db.transaction('rw', db.tables, async () => {
      // Misses not yet in the review queue go in first: merging may move the cursor past them.
      await syncReviewQueue();
      const { state, tables } = await readAll();
      const r = step(state, tables);
      if (r.writes) await apply(r.writes);
      if (r.state === null) await db.kv.delete(KEYS.sync);
      else if (r.state !== undefined) await db.kv.put({ key: KEYS.sync, value: r.state });
      return r.result;
    }),
};

/* ---------- the server ---------- */

const PATH = '/api/sync';

const unquote = (tag: string) => tag.replace(/^W\//, '').replace(/^"(.*)"$/, '$1');

async function code(res: Response): Promise<string> {
  try {
    return ((await res.json()) as { code?: string }).code ?? '';
  } catch {
    return '';
  }
}

async function failure(res: Response): Promise<'busy' | 'full' | 'too-large' | 'unavailable'> {
  if (res.status === 429) return 'busy';
  if (res.status === 413) return 'too-large';
  return res.status === 503 && (await code(res)) === 'full' ? 'full' : 'unavailable';
}

/** Relative on purpose: the deployed site has its own /api, separate from the battle server. */
const remote: Remote = {
  async get(id, etag) {
    try {
      const res = await fetch(`${PATH}/${id}`, { cache: 'no-store', headers: etag ? { 'If-None-Match': `"${etag}"` } : {} });
      if (res.status === 304) return { kind: 'unchanged' };
      if (res.status === 410) return { kind: 'deleted' };
      // Only the server's own "not found" means there is no copy; any other 404 is a site without sync.
      if (res.status === 404) return { kind: (await code(res)) === 'not_found' ? 'missing' : 'unavailable' };
      if (res.status !== 200) return { kind: await failure(res) };
      const tag = res.headers.get('ETag');
      if (!tag || !res.headers.get('Content-Type')?.startsWith('application/octet-stream')) return { kind: 'unavailable' };
      return { kind: 'ok', body: new Uint8Array(await res.arrayBuffer()), etag: unquote(tag) };
    } catch {
      return { kind: 'offline' };
    }
  },
  async put(id, body, condition) {
    try {
      const res = await fetch(`${PATH}/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
          ...('create' in condition ? { 'If-None-Match': '*' } : { 'If-Match': `"${condition.ifMatch}"` }),
        },
        body: body as Uint8Array<ArrayBuffer>,
      });
      if (res.status === 412) return { kind: 'conflict' };
      if (res.status === 410) return { kind: 'deleted' };
      if (res.status !== 200 && res.status !== 201) return { kind: await failure(res) };
      const tag = res.headers.get('ETag');
      return tag ? { kind: 'ok', etag: unquote(tag) } : { kind: 'unavailable' };
    } catch {
      return { kind: 'offline' };
    }
  },
  async remove(id) {
    try {
      const res = await fetch(`${PATH}/${id}`, { method: 'DELETE' });
      return { kind: res.status === 204 ? 'ok' : await failure(res) };
    } catch {
      return { kind: 'offline' };
    }
  },
};

/** Whether this site offers sync at all. */
export async function syncAvailable(): Promise<boolean> {
  try {
    const res = await fetch(PATH, { cache: 'no-store' });
    return res.ok && ((await res.json()) as { ok?: boolean }).ok === true;
  } catch {
    return false;
  }
}

/* ---------- what the panel shows ---------- */

export interface SyncStatus {
  running: boolean;
  last: Status | null;
}

let status: SyncStatus = { running: false, last: null };
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
function setStatus(next: Partial<SyncStatus>): void {
  status = { ...status, ...next };
  for (const fn of listeners) fn();
}
export const useSyncStatus = (): SyncStatus => useSyncExternalStore(subscribe, () => status);

export const MESSAGES: Partial<Record<Status, string>> = {
  offline: 'Sync is unavailable right now. Your progress is safe on this device.',
  unavailable: 'Sync is unavailable right now. Your progress is safe on this device.',
  full: 'Sync is unavailable right now. Your progress is safe on this device.',
  error: 'Sync is unavailable right now. Your progress is safe on this device.',
  busy: 'Too many tries. Wait a little and try again.',
  newer: 'Another device has a newer version of Knightfall. Reload this page to update, then sync again.',
  unreadable: 'The online copy could not be opened. Your progress on this device has not changed.',
  'not-found': 'No synced progress was found for that code. Check it and try again.',
  'too-large': 'Your progress is too large to sync. It is still safe on this device.',
  waiting: 'Sync is waiting: finish what you are playing, in every tab, then try again.',
};

/* ---------- when data may change, and reloading afterwards ---------- */

let interacted = false;
export const noteInteraction = (): void => {
  interacted = true;
};

type Trigger = 'start' | 'auto' | 'manual';

function mayChange(trigger: Trigger): boolean {
  return mayChangeData({
    pathname: window.location.pathname,
    manual: trigger === 'manual',
    atStart: trigger === 'start',
    interacted,
    dialogOpen: !!document.querySelector('[role="dialog"]'),
    typing: isTypingTarget(document.activeElement as HTMLElement | null),
    analysing: isAnalysisRunning(),
    canReload: reloadAllowed(),
  });
}

const RELOADED_KEY = 'kf-sync-reloaded';
let reloadPending = false;

/** A loop is impossible: one reload for this per 20 seconds, and none where that cannot be remembered. */
function reloadAllowed(): boolean {
  try {
    return Date.now() - Number(sessionStorage.getItem(RELOADED_KEY) ?? 0) >= 20_000;
  } catch {
    return false;
  }
}

/** Pages hold the rating, settings and streak in memory, so they are loaded again, but only where that costs nothing. */
export function reloadIfPending(): void {
  if (!reloadPending) return;
  const path = window.location.pathname;
  const calm = path === '/' || path === '/settings' ? true : !interacted && canReloadNow(path);
  if (!calm || document.querySelector('[role="dialog"]') || isTypingTarget(document.activeElement as HTMLElement | null) || isAnalysisRunning()) return;
  if (!reloadAllowed()) return;
  try {
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return;
  }
  window.location.reload();
}

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('kf-sync');
if (channel) {
  channel.onmessage = () => {
    reloadPending = true;
    reloadIfPending();
  };
}

/* ---------- one run at a time ---------- */

let running = false;

/** One run across all tabs. An automatic one is skipped while another is going; a requested one waits its turn. */
async function exclusive<T>(wait: boolean, fn: () => Promise<T>): Promise<T | null> {
  if (!navigator.locks) {
    if (running) return null;
    running = true;
    try {
      return await fn();
    } finally {
      running = false;
    }
  }
  return navigator.locks.request('kf-sync', { ifAvailable: !wait }, async (lock) => (lock ? fn() : null));
}

/** Run with "is any tab playing something?" answered, and held that way until the run ends. */
function alone<T>(fn: (nobodyPlaying: boolean) => Promise<T>): Promise<T> {
  if (!navigator.locks) return fn(!isPlayingPath(window.location.pathname));
  return navigator.locks.request('kf-sync-playing', { ifAvailable: true }, (lock) => fn(!!lock)) as Promise<T>;
}

/** Hold this while the tab is on a page something is played on. Returns the release. */
export function holdPlaying(): () => void {
  if (!navigator.locks) return () => {};
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  void navigator.locks.request('kf-sync-playing', { mode: 'shared' }, () => held);
  return release;
}

async function perform(trigger: Trigger, wait: boolean, action: (env: Env) => Promise<Outcome>): Promise<Outcome | null> {
  return exclusive(wait, () =>
    alone(async (nobodyPlaying) => {
      setStatus({ running: true });
      let outcome: Outcome;
      try {
        outcome = await action({ local, remote, now: Date.now, mayApply: () => nobodyPlaying && mayChange(trigger) });
      } catch {
        outcome = { status: 'error', changedLocal: false };
      }
      setStatus({ running: false, last: outcome.status });
      if (outcome.changedLocal) channel?.postMessage('changed');
      return outcome;
    }),
  );
}

export const syncState = (): Promise<SyncState | null> => getKV<SyncState | null>(KEYS.sync, null);

/** A run nobody asked for: silent unless sync had to be turned off. */
export async function syncAuto(trigger: 'start' | 'auto'): Promise<void> {
  if (!(await syncState())) return;
  const outcome = await perform(trigger, false, runSync);
  if (!outcome) return;
  if (outcome.status === 'deleted') {
    toast({ title: 'Sync turned off', body: 'The online copy was deleted. Your progress is still on this device.' });
  }
  if (outcome.changedLocal) {
    reloadPending = true;
    reloadIfPending();
  }
}

/** Whether there is something to send and the last upload is old enough. */
export async function uploadWaiting(): Promise<boolean> {
  // Most players have no sync: do not read the whole database for them.
  if (!(await syncState())) return false;
  const { state, tables } = await local.read();
  return !!state && uploadDue(state.lastUploadAt, Date.now()) && localDiffers(state.base, tables, state.omitted);
}

let lastManualAt = 0;

/** "Sync now". The caller reloads when this device's data changed. */
export async function syncNow(): Promise<Outcome | null> {
  if (Date.now() - lastManualAt < MANUAL_GAP_MS) return null;
  lastManualAt = Date.now();
  return perform('manual', true, runSync);
}

export const turnSyncOn = () => perform('manual', true, createSync);
export const joinWithCode = (syncCode: string) => perform('manual', true, (env) => joinSync(env, syncCode));
export const deleteOnlineCopy = () => perform('manual', true, deleteOnline);
export const turnSyncOff = () =>
  exclusive(true, async () => {
    await turnOff({ local, remote, now: Date.now, mayApply: () => true });
    setStatus({ last: null });
  });
