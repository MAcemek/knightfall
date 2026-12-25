import { DEVICE_KEYS, BACKUP_TABLES, isFreshDevice, isValidRow, type CleanBackup, type TableName } from '../backup/backupLogic.ts';
import type { Attempt, BattleRecord, KV } from '../db.ts';
import { isGeneratedName } from '../profile.ts';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../settingsLogic.ts';

/**
 * Pure three-way merge of two devices' progress (no Dexie, React or DOM). `base` is what the server held when this
 * device last looked, as a hash per row (and the kv values); `local` is this device; `remote` is what the server
 * holds now. Nothing here can be repaired once lost, so every doubt is settled by keeping the row.
 */

export type SyncTables = CleanBackup['tables'];
export type RowTable = Exclude<TableName, 'kv'>;

export interface SyncBase {
  rows: Partial<Record<RowTable, Record<string, string>>>;
  kv: Record<string, unknown>;
}

export interface MergeOptions {
  /** The remote copy could not be read in full: a row missing from it is not a deletion. */
  noDeletes?: boolean;
  /** Game reviews the remote copy left out to fit the size limit: game key to row hash. */
  omitted?: Record<string, string>;
}

export interface MergeResult {
  /** Full rows as this device should hold them; kv without device keys and the review cursor. */
  merged: SyncTables;
  changedLocal: boolean;
  changedRemote: boolean;
}

/**
 * Only these lose rows in a merge, because only these can be deleted by the player. analyses and selfReviews are
 * deleted only together with their game, so their deletion follows the game and is never read from their absence.
 */
export const DELETABLE_TABLES: ReadonlySet<RowTable> = new Set<RowTable>(['customPuzzles', 'games', 'woodSets', 'reviews', 'assignments']);
const DELETABLE_KV: ReadonlySet<string> = new Set(['coachPlan', 'coachActivity']);
/** Attempt ids differ per device, so the cursor into them does too. */
export const LOCAL_KV: ReadonlySet<string> = new Set([...DEVICE_KEYS, 'reviewCursor']);

const ROW_TABLES = BACKUP_TABLES.filter((t): t is RowTable => t !== 'kv');
/** Rows whose id is given by this device's database. */
const NUMBERED: ReadonlySet<RowTable> = new Set<RowTable>(['attempts', 'rushRuns', 'battles']);

export function emptyTables(): SyncTables {
  return Object.fromEntries(BACKUP_TABLES.map((t) => [t, []])) as unknown as SyncTables;
}

/* ---------- comparing ---------- */

type Row = Record<string, unknown>;

const isObj = (x: unknown): x is Row => typeof x === 'object' && x !== null && !Array.isArray(x);

/** JSON with sorted object keys; undefined fields are dropped, as a round trip through the server drops them. */
export function stableStringify(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(stableStringify).join(',')}]`;
  if (isObj(x)) {
    return `{${Object.keys(x)
      .filter((k) => x[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(x[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(x) ?? 'null';
}

/** A 64-bit hash (two 32-bit lanes, cyrb53 style). Synchronous, so it can run inside a Dexie transaction. */
export function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/**
 * The part of a row that two devices compare. Ids of numbered tables are per device. A review's report is rebuilt
 * from its evaluations whenever the rules change (and travels without its moves), so only what identifies the
 * analysis counts.
 */
export function syncedRow(table: RowTable, row: object): unknown {
  if (NUMBERED.has(table)) {
    const { id: _id, ...rest } = row as Row;
    return rest;
  }
  if (table === 'analyses') {
    const { report: _report, ...rest } = row as Row;
    return rest;
  }
  return row;
}

export function rowHash(table: RowTable, row: object): string {
  return hashText(stableStringify(syncedRow(table, row)));
}

function baseKey(table: RowTable, row: Row): string {
  switch (table) {
    case 'attempts':
      return `${row.at}|${row.puzzleId}|${row.mode}`;
    case 'rushRuns':
      return `${row.at}|${row.mode}`;
    case 'battles':
      return `${row.at}|${row.opponentName}`;
    case 'daily':
    case 'coachDays':
      return String(row.date);
    case 'reviews':
      return String(row.puzzleId);
    case 'analyses':
    case 'selfReviews':
      return String(row.gameKey);
    case 'games':
      return String(row.key);
    default:
      return String(row.id);
  }
}

interface Entry {
  row: Row;
  hash: string;
}

/**
 * Rows by key. Rows of the numbered tables are never edited, so their content is part of the key and two rows that
 * share a time (or are identical) are counted, never collapsed into one.
 */
function keyed(table: RowTable, rows: readonly object[]): Map<string, Entry> {
  const out = new Map<string, Entry>();
  const seen = new Map<string, number>();
  for (const r of rows) {
    const row = r as Row;
    const hash = rowHash(table, row);
    let key = baseKey(table, row);
    if (NUMBERED.has(table)) {
      key = `${key}|${hash}`;
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      key = `${key}#${n}`;
    }
    out.set(key, { row, hash });
  }
  return out;
}

/** The kv rows that sync: valid, not device-only, not the review cursor. */
function syncedKv(rows: readonly KV[]): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const r of rows) if (!LOCAL_KV.has(r.key) && isValidRow('kv', r)) out.set(r.key, r.value);
  return out;
}

/** Only what another device would accept. */
export function validTables(tables: SyncTables): SyncTables {
  const out = emptyTables();
  for (const t of ROW_TABLES) (out as Record<string, unknown[]>)[t] = (tables[t] as unknown[]).filter((r) => isValidRow(t, r));
  out.kv = tables.kv.filter((r) => !LOCAL_KV.has(r.key) && isValidRow('kv', r));
  return out;
}

/** What to remember about a copy the server holds. */
export function baseOf(tables: SyncTables): SyncBase {
  const rows: SyncBase['rows'] = {};
  for (const t of ROW_TABLES) {
    const map: Record<string, string> = {};
    for (const [k, e] of keyed(t, tables[t])) map[k] = e.hash;
    rows[t] = map;
  }
  return { rows, kv: Object.fromEntries(syncedKv(tables.kv)) };
}

/** Whether this device has anything the copy described by `base` does not (or lacks something it has). */
export function localDiffers(base: SyncBase | null, local: SyncTables, omitted: Record<string, string> = {}): boolean {
  if (!base) return true;
  const now = baseOf(validTables(local));
  for (const t of ROW_TABLES) {
    const a = now.rows[t] ?? {};
    const b = base.rows[t] ?? {};
    for (const [k, h] of Object.entries(a)) {
      if (b[k] === h) continue;
      if (t === 'analyses' && b[k] === undefined && omitted[k] === h) continue;
      return true;
    }
    if (Object.keys(b).some((k) => a[k] === undefined)) return true;
  }
  return stableStringify(now.kv) !== stableStringify(base.kv);
}

/* ---------- both sides changed a row ---------- */

type Rule = (local: Row, remote: Row) => Row;

const num = (x: unknown, fallback = -Infinity): number => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);

/** The row with the larger score; the next score breaks a tie; local when all tie. */
function best(local: Row, remote: Row, ...scores: ((r: Row) => number)[]): Row {
  for (const s of scores) {
    const a = s(local);
    const b = s(remote);
    if (a !== b) return b > a ? remote : local;
  }
  return local;
}

function unionBy<T>(local: readonly T[], remote: readonly T[], key: (x: T) => unknown, both: (a: T, b: T) => T): T[] {
  const out = new Map<unknown, T>();
  for (const x of local) out.set(key(x), x);
  for (const x of remote) {
    const have = out.get(key(x));
    out.set(key(x), have === undefined ? x : both(have, x));
  }
  return [...out.values()];
}

const earliest = (a: unknown, b: unknown): number | null => {
  const x = num(a, Infinity);
  const y = num(b, Infinity);
  const m = Math.min(x, y);
  return Number.isFinite(m) ? m : null;
};

const defined = (row: Row): Row => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined && v !== null));

const RULES: Record<RowTable, Rule> = {
  // Numbered rows are keyed by their content, so two different rows never share a key.
  attempts: (l) => l,
  rushRuns: (l) => l,
  battles: (l) => l,
  daily: (l, r) => {
    const winner = best(l, r, (x) => (x.solved ? 1 : 0), (x) => (x.clean ? 1 : 0), (x) => -num(x.at, Infinity));
    return {
      ...winner,
      ...(l.solvedLate || r.solvedLate ? { solvedLate: true } : {}),
      ...(l.playedLate || r.playedLate ? { playedLate: true } : {}),
    };
  },
  customPuzzles: (l, r) => {
    if (l.updatedAt !== r.updatedAt) return best(l, r, (x) => num(x.updatedAt));
    // Playing a puzzle counts plays and solves without touching updatedAt.
    return { ...l, plays: Math.max(num(l.plays, 0), num(r.plays, 0)), solves: Math.max(num(l.solves, 0), num(r.solves, 0)) };
  },
  games: (l, r) => ({ ...r, ...defined(l) }),
  analyses: (l, r) => best(l, r, (x) => num(x.analysedAt), (x) => (x.engine === 'deep' ? 1 : 0)),
  reviews: (l, r) => best(l, r, (x) => num(x.lastAt), (x) => num(x.lapses)),
  openingLines: (l, r) => best(l, r, (x) => num(x.lastAt), (x) => num(x.misses)),
  achievements: (l, r) => best(l, r, (x) => -num(x.at, Infinity)),
  woodSets: (l, r) => ({
    ...l,
    cycles: unionBy(l.cycles as Row[], r.cycles as Row[], (c) => c.n, (a, b) => ({
      ...a,
      startedAt: earliest(a.startedAt, b.startedAt),
      finishedAt: earliest(a.finishedAt, b.finishedAt),
    })).sort((a, b) => num(a.n) - num(b.n)),
  }),
  selfReviews: (l, r) => best(l, r, (x) => num(x.at)),
  ratingLog: (_l, r) => r,
  coachDays: (l, r) => ({
    ...l,
    ticks: [...new Set([...(l.ticks as string[]), ...(r.ticks as string[])])],
    blitz: unionBy(l.blitz as Row[], r.blitz as Row[], (b) => b.at, (a) => a).sort((a, b) => num(a.at) - num(b.at)),
  }),
  assignments: (l, r) => {
    const out: Row = { ...l };
    if (l.results || r.results) {
      out.results = unionBy((l.results ?? []) as Row[], (r.results ?? []) as Row[], (m) => m.memberId, (a, b) => (num(b.at) > num(a.at) ? b : a));
    }
    if (l.progress || r.progress) {
      const a = (l.progress ?? []) as unknown[];
      const b = (r.progress ?? []) as unknown[];
      out.progress = Array.from({ length: Math.max(a.length, b.length) }, (_, i) => a[i] ?? b[i] ?? null);
    }
    const sent = earliest(l.sentAt, r.sentAt);
    if (sent !== null) out.sentAt = sent;
    return out;
  },
};

/* ---------- kv ---------- */

interface KvContext {
  local: SyncTables;
  remote: SyncTables;
  /** The merged training plan, already decided. */
  plan: unknown;
  baseValue: unknown;
}

type KvRule = (local: unknown, remote: unknown, ctx: KvContext) => unknown;

const obj = (x: unknown): Row => (isObj(x) ? x : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** Every key of both objects; `both` settles the ones in both. */
function mapUnion(local: unknown, remote: unknown, both: (a: unknown, b: unknown) => unknown): Row {
  const a = obj(local);
  const b = obj(remote);
  return Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, !(k in b) ? a[k] : !(k in a) ? b[k] : both(a[k], b[k])]));
}

const strings = (l: unknown, r: unknown): unknown[] => [...new Set([...arr(l), ...arr(r)])];
const max = (a: unknown, b: unknown): number => Math.max(num(a, 0), num(b, 0));

/**
 * A list the player can also remove from: an element gone from one side and unchanged on the other since the last
 * sync stays removed. Anything else is kept; without a base it is a plain union.
 */
function mergeList(local: unknown, remote: unknown, base: unknown, key: (x: unknown) => string, both: (a: unknown, b: unknown) => unknown): unknown[] {
  const index = (x: unknown) => new Map(arr(x).map((e) => [key(e), e]));
  const l = index(local);
  const r = index(remote);
  const b = index(base);
  const kept = (k: string, e: unknown) => !b.has(k) || stableStringify(b.get(k)) !== stableStringify(e);
  const out: unknown[] = [];
  for (const [k, e] of l) {
    if (r.has(k)) out.push(both(e, r.get(k)));
    else if (kept(k, e)) out.push(e);
  }
  for (const [k, e] of r) if (!l.has(k) && kept(k, e)) out.push(e);
  return out;
}

const newestAt = (rows: readonly { at: number }[]) => rows.reduce((m, x) => Math.max(m, x.at), -Infinity);
const ratedAt = (t: SyncTables) => newestAt((t.attempts as Attempt[]).filter((a) => a.mode === 'rated'));
/** Friend battles and club races leave the battle rating alone. */
const battleAt = (t: SyncTables) => newestAt((t.battles as BattleRecord[]).filter((b) => !b.friendly && !b.club));

const byString = (x: unknown) => String(x);
const byField = (f: string) => (x: unknown) => String(obj(x)[f]);
const newer = (f: string) => (a: unknown, b: unknown) => (num(obj(b)[f]) > num(obj(a)[f]) ? b : a);
const keepLocal: KvRule = (l) => l;

/**
 * One rule per synced kv key, used only when both sides changed it (or there is no base). A test checks that every
 * key in KEYS is device-only or listed here; an unknown key keeps the local value.
 *
 *   puzzleRating        side with the newest rated attempt
 *   puzzleStreak        current from the side with the newest rated attempt, best = larger
 *   battleRating        side with the newest battle that moved the rating
 *   playerName          a chosen name beats a generated one, else local
 *   settings            untouched defaults lose to the other side, else local
 *   analysisPrefs       local, but an empty username is filled from the other side
 *   puzzleRated, puzzleDifficulty, tourState, coachPlan, assignMemberId    local
 *   achievementsSeeded  true if either
 *   endgameProgress     per drill: solved if either, fewest moves
 *   visionBest          per drill and side: larger score
 *   openingLessons      union of finished stages, local voice
 *   themeGuidesRead     union
 *   openingFamilies, coachLibrary, woodNext    union, removals since the last sync stay removed
 *   recentOpponents     per friend: newest entry, larger record; removals stay removed; 8 newest
 *   dailyNotes          per note: newer updatedAt; removals stay removed; 10 newest
 *   blunderCheck        per day and counter: larger
 *   patternStats        per day: larger; per pattern: the longer result string
 *   coachActivity       same player: union of games, later sync; else the plan's player
 *   workout             newer day; same day and same steps: a step done on either is done
 */
export const KV_RULES: Record<string, KvRule> = {
  puzzleRating: (l, r, c) => (ratedAt(c.remote) > ratedAt(c.local) ? r : l),
  puzzleStreak: (l, r, c) => {
    const winner = obj(ratedAt(c.remote) > ratedAt(c.local) ? r : l);
    return { ...winner, best: max(obj(l).best, obj(r).best) };
  },
  battleRating: (l, r, c) => (battleAt(c.remote) > battleAt(c.local) ? r : l),
  playerName: (l, r) => (isGeneratedName(String(l)) && !isGeneratedName(String(r)) ? r : l),
  settings: (l, r) => (stableStringify(sanitizeSettings(l)) === stableStringify(DEFAULT_SETTINGS) ? r : l),
  analysisPrefs: (l, r) => {
    const a = obj(l);
    const b = obj(r);
    return { ...a, lichessUser: a.lichessUser || b.lichessUser || '', chesscomUser: a.chesscomUser || b.chesscomUser || '' };
  },
  puzzleRated: keepLocal,
  puzzleDifficulty: keepLocal,
  tourState: keepLocal,
  coachPlan: keepLocal,
  assignMemberId: keepLocal,
  achievementsSeeded: (l, r) => l === true || r === true,
  endgameProgress: (l, r) =>
    mapUnion(l, r, (a, b) => ({ ...obj(a), solved: !!(obj(a).solved || obj(b).solved), best: Math.min(num(obj(a).best, Infinity), num(obj(b).best, Infinity)) })),
  visionBest: (l, r) => mapUnion(l, r, max),
  openingLessons: (l, r) => ({ ...obj(l), done: mapUnion(obj(l).done, obj(r).done, strings) }),
  themeGuidesRead: strings,
  openingFamilies: (l, r, c) => mergeList(l, r, c.baseValue, (x) => `${obj(x).name}|${obj(x).color}`, (a) => a),
  coachLibrary: (l, r, c) => mergeList(l, r, c.baseValue, byString, (a) => a),
  woodNext: (l, r, c) => mergeList(l, r, c.baseValue, byString, (a) => a),
  recentOpponents: (l, r, c) =>
    mergeList(l, r, c.baseValue, byField('code'), (a, b) => {
      const x = obj(a);
      const y = obj(b);
      return { ...obj(newer('lastAt')(a, b)), w: max(x.w, y.w), l: max(x.l, y.l), d: max(x.d, y.d) };
    })
      .sort((a, b) => num(obj(b).lastAt) - num(obj(a).lastAt))
      .slice(0, 8),
  dailyNotes: (l, r, c) => {
    const all = mergeList(l, r, c.baseValue, byField('id'), newer('updatedAt'));
    if (all.length <= 10) return all;
    const keep = new Set([...all].sort((a, b) => num(obj(b).updatedAt) - num(obj(a).updatedAt)).slice(0, 10));
    return all.filter((n) => keep.has(n));
  },
  blunderCheck: (l, r) => ({ days: mapUnion(obj(l).days, obj(r).days, (a, b) => mapUnion(a, b, max)) }),
  patternStats: (l, r) => ({
    stats: mapUnion(obj(l).stats, obj(r).stats, (a, b) => (String(b).length > String(a).length ? b : a)),
    days: mapUnion(obj(l).days, obj(r).days, max),
  }),
  coachActivity: (l, r, c) => {
    const a = obj(l);
    const b = obj(r);
    if (a.user === b.user) {
      const games = unionBy(arr(a.games) as Row[], arr(b.games) as Row[], (g) => g.key, (x) => x);
      games.sort((x, y) => num(x.at) - num(y.at) || (String(x.key) < String(y.key) ? -1 : 1));
      return { ...a, lastSync: a.lastSync === null && b.lastSync === null ? null : max(a.lastSync, b.lastSync), games };
    }
    const user = String(obj(c.plan).username ?? '').toLowerCase();
    if (a.user === user) return a;
    if (b.user === user) return b;
    return num(b.lastSync) > num(a.lastSync) ? b : a;
  },
  workout: (l, r) => {
    const a = obj(l);
    const b = obj(r);
    if (a.date !== b.date) return String(b.date) > String(a.date) ? b : a;
    const steps = arr(a.steps) as Row[];
    const other = arr(b.steps) as Row[];
    const same = (s: Row, o: Row | undefined) => !!o && s.kind === o.kind && s.target === o.target;
    if (steps.length !== other.length || !steps.every((s, i) => same(s, other[i]))) return a;
    return { ...a, steps: steps.map((s, i) => (s.done || other[i].done ? { ...s, done: true } : s)) };
  },
};

/** On a device with nothing of its own yet, what it wrote at startup (a random name, default settings) never wins. */
const STARTUP_KEYS: ReadonlySet<string> = new Set(['playerName', 'settings', 'analysisPrefs', 'tourState', 'puzzleRated', 'puzzleDifficulty']);

/* ---------- merge ---------- */

/**
 * Primary keys held by local rows this app cannot read. They stay as they are: nothing is written over them, and
 * their absence from the valid rows is not a deletion.
 */
function unreadableKeys(table: TableName, rows: readonly object[]): Set<string> {
  const pk = table === 'kv' ? 'key' : PRIMARY[table];
  return new Set(rows.filter((r) => !isValidRow(table, r)).map((r) => String((r as Row)[pk])));
}

function freshDevice(local: SyncTables): boolean {
  const counts: Partial<Record<TableName, number>> = {};
  for (const t of ROW_TABLES) counts[t] = local[t].length;
  return isFreshDevice(counts, local.kv.map((r) => r.key));
}

export function merge(base: SyncBase | null, local: SyncTables, remote: SyncTables, opts: MergeOptions = {}): MergeResult {
  const fresh = freshDevice(local);
  const mine = validTables(local);
  const theirs = validTables(remote);
  // A side with no rows at all was wiped, not deleted row by row. One empty table is not that: it is how clearing the
  // last mistake or deleting the only custom puzzle looks.
  const wiped = (side: SyncTables) => ROW_TABLES.every((t) => !side[t].length);
  const from = fresh || wiped(local) || wiped(remote) ? null : base;
  const merged = emptyTables();
  const out = merged as unknown as Record<RowTable, Row[]>;
  let changedLocal = false;
  let changedRemote = false;
  const goneGames = new Set<string>();

  // games comes before analyses and selfReviews in BACKUP_TABLES, so the deleted games are known by then.
  for (const t of ROW_TABLES) {
    const l = keyed(t, mine[t]);
    const r = keyed(t, theirs[t]);
    const known = from?.rows[t];
    const deletable = DELETABLE_TABLES.has(t);
    // Numbered rows get new ids above every local one, so they cannot land on an unreadable row.
    const unreadable = NUMBERED.has(t) ? new Set<string>() : unreadableKeys(t, local[t]);
    const rows: Row[] = [];
    const incoming: Entry[] = [];

    for (const [k, a] of l) {
      const b = r.get(k);
      if (!b) {
        if (deletable && !opts.noDeletes && known?.[k] === a.hash) continue;
        rows.push(a.row);
      } else if (a.hash === b.hash) {
        rows.push(a.row);
      } else {
        const was = known?.[k];
        let row = was === a.hash ? b.row : was === b.hash ? a.row : RULES[t](a.row, b.row);
        // The server's copy of a review carries no moves: it never replaces the full report of the same analysis.
        if (t === 'analyses' && row === b.row && a.row.analysedAt === b.row.analysedAt && obj(b.row.report).version === 0) {
          row = { ...b.row, report: a.row.report };
        }
        rows.push(row);
      }
    }
    for (const [k, b] of r) {
      if (l.has(k)) continue;
      if (deletable && known?.[k] === b.hash && !unreadable.has(k)) continue;
      incoming.push(b);
    }

    if (NUMBERED.has(t)) {
      let id = (local[t] as { id?: number }[]).reduce((m, x) => Math.max(m, x.id ?? 0), 0);
      incoming.sort((a, b) => num(a.row.at) - num(b.row.at) || (a.hash < b.hash ? -1 : 1));
      for (const e of incoming) rows.push({ ...e.row, id: ++id });
    } else {
      for (const e of incoming) rows.push(e.row);
    }

    let result = rows;
    if (t === 'games') {
      const have = new Set(rows.map((x) => String(x.key)));
      for (const k of Object.keys(known ?? {})) if (!have.has(k)) goneGames.add(k);
    } else if (t === 'analyses' || t === 'selfReviews') {
      result = rows.filter((x) => !goneGames.has(String(x.gameKey)));
    }
    out[t] = result;

    const m = keyed(t, result);
    const readable = [...m].filter(([k]) => !unreadable.has(k));
    if (readable.length !== l.size || readable.some(([k, e]) => l.get(k)?.hash !== e.hash)) changedLocal = true;
    const skippedForSize = (k: string, e: Entry) => t === 'analyses' && !r.has(k) && opts.omitted?.[k] === e.hash;
    if ([...m].some(([k, e]) => r.get(k)?.hash !== e.hash && !skippedForSize(k, e)) || [...r.keys()].some((k) => !m.has(k))) changedRemote = true;
  }

  const l = syncedKv(mine.kv);
  const r = syncedKv(theirs.kv);
  const known = from && !(Object.keys(from.kv).length && (!l.size || !r.size)) ? from.kv : undefined;
  const unreadableKv = unreadableKeys('kv', local.kv);
  const kv = new Map<string, unknown>();
  // coachPlan first: coachActivity's rule needs the merged plan.
  const keys = [...new Set(['coachPlan', ...l.keys(), ...r.keys()])];
  for (const key of keys) {
    const inL = l.has(key);
    const inR = r.has(key);
    if (!inL && !inR) continue;
    const a = l.get(key);
    const b = r.get(key);
    const was = known && key in known ? stableStringify(known[key]) : undefined;
    if (!inL || !inR) {
      const present = inL ? a : b;
      if (DELETABLE_KV.has(key) && !(inL && opts.noDeletes) && !unreadableKv.has(key) && was === stableStringify(present)) continue;
      kv.set(key, present);
      continue;
    }
    const sa = stableStringify(a);
    const sb = stableStringify(b);
    if (sa === sb || was === sb) kv.set(key, a);
    else if (was === sa) kv.set(key, b);
    else if (fresh && STARTUP_KEYS.has(key)) kv.set(key, b);
    else {
      const rule = Object.hasOwn(KV_RULES, key) ? KV_RULES[key] : keepLocal;
      kv.set(key, rule(a, b, { local: mine, remote: theirs, plan: kv.get('coachPlan'), baseValue: known?.[key] }));
    }
  }
  merged.kv = [...kv].map(([key, value]) => ({ key, value }));

  const differs = (other: Map<string, unknown>) => kv.size !== other.size || [...kv].some(([k, v]) => !other.has(k) || stableStringify(other.get(k)) !== stableStringify(v));
  if ([...l.keys()].some((k) => !kv.has(k)) || [...kv].some(([k, v]) => !unreadableKv.has(k) && (!l.has(k) || stableStringify(l.get(k)) !== stableStringify(v)))) changedLocal = true;
  if (differs(r)) changedRemote = true;

  return { merged, changedLocal, changedRemote };
}

/* ---------- what to write ---------- */

export interface Writes {
  put: Partial<Record<TableName, object[]>>;
  /** Primary keys. */
  remove: Partial<Record<TableName, (string | number)[]>>;
}

const PRIMARY: Record<RowTable, string> = {
  attempts: 'id', daily: 'date', rushRuns: 'id', battles: 'id', customPuzzles: 'id', reviews: 'puzzleId', achievements: 'id', games: 'key',
  analyses: 'gameKey', openingLines: 'id', woodSets: 'id', selfReviews: 'gameKey', ratingLog: 'id', coachDays: 'date', assignments: 'id',
};

/** The smallest set of changes that turns this device into `merged`. Rows another device would not accept are left alone. */
export function writesFor(local: SyncTables, merged: SyncTables): Writes {
  const put: Writes['put'] = {};
  const remove: Writes['remove'] = {};
  const mine = validTables(local);
  for (const t of ROW_TABLES) {
    const pk = (x: object) => (x as Row)[PRIMARY[t]] as string | number;
    const have = new Map((mine[t] as object[]).map((x) => [pk(x), x]));
    const rows: object[] = [];
    const unreadable = unreadableKeys(t, local[t]);
    for (const row of merged[t] as object[]) {
      if (unreadable.has(String(pk(row)))) continue;
      const old = have.get(pk(row));
      if (!old || rowHash(t, old) !== rowHash(t, row)) rows.push(row);
      have.delete(pk(row));
    }
    if (rows.length) put[t] = rows;
    if (have.size) remove[t] = [...have.keys()];
  }
  const have = syncedKv(mine.kv);
  const rows: KV[] = [];
  const unreadableKv = unreadableKeys('kv', local.kv);
  for (const row of merged.kv) {
    if (unreadableKv.has(row.key)) continue;
    if (!have.has(row.key) || stableStringify(have.get(row.key)) !== stableStringify(row.value)) rows.push(row);
    have.delete(row.key);
  }
  if (rows.length) put.kv = rows;
  if (have.size) remove.kv = [...have.keys()];
  // New attempts came from another device, which already folded their misses into the review queue it sent along.
  if (put.attempts) {
    const cursor = (merged.attempts as { id?: number }[]).reduce((m, a) => Math.max(m, a.id ?? 0), 0);
    put.kv = [...(put.kv ?? []), { key: 'reviewCursor', value: cursor } as KV];
  }
  return { put, remove };
}
