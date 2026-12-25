import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@knightfall/core';
import { BACKUP_TABLES, DEVICE_KEYS, buildBackup, parseBackup } from '../backup/backupLogic.ts';
import { db, KEYS } from '../db.ts';
import { ratingSeries } from '../../features/stats/statsLogic.ts';
import { modeHistory } from '../../features/rush/rushLogic.ts';
import { DEFAULT_SETTINGS } from '../settingsLogic.ts';
import { baseOf, KV_RULES, localDiffers, LOCAL_KV, merge, validTables, writesFor, type SyncBase, type SyncTables } from './mergeLogic.ts';
import { applyWrites, DB_VERSION, tablesOf } from './testing.ts';

/* ---------- rows ---------- */

const attempt = (id: number, at: number, puzzleId = `p${at}`, extra: object = {}) => ({
  id, at, puzzleId, mode: 'rated', solved: true, puzzleRating: 1500, hintsUsed: 0, timeMs: 1000, ...extra,
});
const custom = (id: string, updatedAt = 1, extra: object = {}) => ({
  id, fen: 'x', moves: ['e2e4'], opponentFirst: false, rating: 1000, themes: [], source: 'custom', createdAt: 1, updatedAt, ...extra,
});
const game = (key: string, extra: object = {}) => ({
  key, source: 'pgn', pgn: '1. e4', white: { name: 'a' }, black: { name: 'b' }, result: '*', playedAt: 1, importedAt: 1, plies: 1, ...extra,
});
const analysis = (gameKey: string, analysedAt = 1, extra: object = {}) => ({
  gameKey, analysedAt, engine: 'lite', depth: 12, report: { version: 1, startFen: 'x', moves: [], evals: [] }, ...extra,
});
const daily = (date: string, solved: boolean, clean: boolean, at: number, extra: object = {}) => ({ date, puzzleId: 'd', solved, clean, at, ...extra });
const review = (puzzleId: string, lastAt: number | null = null, lapses = 0) => ({
  puzzleId, puzzleRating: 1, box: 0, due: 1, addedAt: 1, lastAt, lapses, reps: 0,
});
const kv = (values: Record<string, unknown>) => Object.entries(values).map(([key, value]) => ({ key, value }));
const rating = (n: number) => ({ rating: n, rd: 80, vol: 0.06 });

const value = (t: SyncTables, key: string) => t.kv.find((r) => r.key === key)?.value;
/** The synced form of everything, ids aside. */
const form = (t: SyncTables) => {
  const b = baseOf(validTables(t));
  return { rows: Object.fromEntries(Object.entries(b.rows).map(([k, v]) => [k, Object.keys(v!).sort().map((x) => [x, v![x]])])), kv: b.kv };
};

/** A device that has other progress too, so it is not treated as brand new. */
const used = (part: Parameters<typeof tablesOf>[0]) => tablesOf({ achievements: [{ id: 'x', at: 1 }], ...part });

describe('every table and key', () => {
  it('knows every database table', () => {
    expect([...BACKUP_TABLES].sort()).toEqual(db.tables.map((t) => t.name).sort());
  });

  it('has a rule for every KEYS entry that syncs', () => {
    for (const key of Object.values(KEYS)) {
      if (LOCAL_KV.has(key)) continue;
      expect(Object.hasOwn(KV_RULES, key), key).toBe(true);
    }
    for (const key of ['openingFamilies', 'openingLessons']) expect(Object.hasOwn(KV_RULES, key), key).toBe(true);
    expect(DEVICE_KEYS).toContain('sync');
  });
});

describe('rows', () => {
  it('unites rows and gives the other device\'s rows new ids in time order', () => {
    const local = used({ attempts: [attempt(1, 10), attempt(7, 30)] });
    const remote = used({ attempts: [attempt(1, 40), attempt(2, 20), attempt(3, 10)] });
    const r = merge(null, local, remote);
    expect(r.merged.attempts.map((a) => [a.id, a.at])).toEqual([[1, 10], [7, 30], [8, 20], [9, 40]]);
    expect(r.changedLocal).toBe(true);
    expect(r.changedRemote).toBe(true);
    expect(writesFor(local, r.merged).put.kv).toContainEqual({ key: 'reviewCursor', value: 9 });
  });

  it('never collapses two rows that share a time', () => {
    const twice = [attempt(1, 5, 'same', { mode: 'rush' }), attempt(2, 5, 'same', { mode: 'rush' })];
    const other = [attempt(9, 5, 'same', { mode: 'rush', solved: false })];
    const r = merge(null, used({ attempts: twice }), used({ attempts: other }));
    expect(r.merged.attempts).toHaveLength(3);
    const again = merge(baseOf(r.merged), r.merged, r.merged);
    expect(again.merged.attempts).toHaveLength(3);
    expect(again.changedLocal || again.changedRemote).toBe(false);
  });

  it('ignores ids when comparing numbered rows', () => {
    const r = merge(null, used({ attempts: [attempt(1, 10)] }), used({ attempts: [attempt(55, 10)] }));
    expect(r.merged.attempts).toEqual([attempt(1, 10)]);
    expect(r.changedLocal || r.changedRemote).toBe(false);
  });

  it('never removes a row of a table the player cannot delete from', () => {
    const a = used({ attempts: [attempt(1, 1), attempt(2, 2)], coachDays: [{ date: '2026-01-01', ticks: ['a'], blitz: [] }] });
    const without = used({ attempts: [attempt(1, 1)] });
    for (const r of [merge(baseOf(a), a, without), merge(baseOf(a), without, a)]) {
      expect(r.merged.attempts).toHaveLength(2);
      expect(r.merged.coachDays).toHaveLength(1);
    }
  });

  it('deletes a deletable row only when the other side left it unchanged', () => {
    const before = used({ customPuzzles: [custom('a'), custom('b')] });
    const gone = used({ customPuzzles: [custom('b')] });
    expect(merge(baseOf(before), before, gone).merged.customPuzzles.map((p) => p.id)).toEqual(['b']);
    expect(merge(baseOf(before), gone, before).merged.customPuzzles.map((p) => p.id)).toEqual(['b']);
    const edited = used({ customPuzzles: [custom('a', 2), custom('b')] });
    expect(merge(baseOf(before), edited, gone).merged.customPuzzles).toHaveLength(2);
    expect(merge(baseOf(before), gone, edited).merged.customPuzzles).toHaveLength(2);
  });

  it('never deletes without a base, from a wiped side, from a new device or from a copy it could not fully read', () => {
    const before = used({ customPuzzles: [custom('a'), custom('b')] });
    const one = used({ customPuzzles: [custom('b')] });
    expect(merge(null, before, one).merged.customPuzzles).toHaveLength(2);
    expect(merge(baseOf(before), before, tablesOf({})).merged.customPuzzles).toHaveLength(2);
    expect(merge(baseOf(before), tablesOf({ kv: kv({ puzzleRating: rating(1500) }) }), before).merged.customPuzzles).toHaveLength(2);
    expect(merge(baseOf(before), tablesOf({}), before).merged.customPuzzles).toHaveLength(2);
    expect(merge(baseOf(before), before, one, { noDeletes: true }).merged.customPuzzles).toHaveLength(2);
  });

  it('lets the last row of a table go: the last mistake cleared, the only custom puzzle deleted', () => {
    const before = used({ customPuzzles: [custom('a')], reviews: [review('p1'), review('p2')] });
    const cleared = used({});
    for (const r of [merge(baseOf(before), cleared, before), merge(baseOf(before), before, cleared)]) {
      expect(r.merged.customPuzzles).toEqual([]);
      expect(r.merged.reviews).toEqual([]);
    }
  });

  it('deletes a review and a self review only together with their game', () => {
    const before = used({
      games: [game('g'), game('h')],
      analyses: [analysis('g'), analysis('h')],
      selfReviews: [{ gameKey: 'g', at: 1, side: 'w', turningPly: null, reason: null, lesson: '', skipped: true }],
    });
    const gone = used({ games: [game('h')], analyses: [analysis('h')] });
    for (const r of [merge(baseOf(before), before, gone), merge(baseOf(before), gone, before)]) {
      expect(r.merged.games.map((g) => g.key)).toEqual(['h']);
      expect(r.merged.analyses.map((g) => g.gameKey)).toEqual(['h']);
      expect(r.merged.selfReviews).toEqual([]);
    }
    const missingReview = used({ games: [game('g'), game('h')], analyses: [analysis('h')] });
    expect(merge(baseOf(before), before, missingReview).merged.analyses).toHaveLength(2);
  });

  it('settles a row both sides changed by its table', () => {
    const run = (table: string, a: object, b: object) =>
      (merge(null, used({ [table]: [a] }), used({ [table]: [b] })).merged as unknown as Record<string, unknown[]>)[table][0];
    expect(run('daily', daily('2026-01-01', false, false, 1, { playedLate: true }), daily('2026-01-01', true, false, 9))).toEqual(
      daily('2026-01-01', true, false, 9, { playedLate: true }),
    );
    expect(run('daily', daily('2026-01-01', true, false, 1), daily('2026-01-01', true, true, 9))).toEqual(daily('2026-01-01', true, true, 9));
    expect(run('customPuzzles', custom('a', 1, { title: 'old' }), custom('a', 2, { title: 'new' }))).toMatchObject({ title: 'new' });
    expect(run('customPuzzles', custom('a', 1, { plays: 3, solves: 0 }), custom('a', 1, { plays: 1, solves: 1 }))).toMatchObject({ plays: 3, solves: 1 });
    expect(run('games', game('g', { speed: 'blitz' }), game('g', { speed: 'rapid', url: 'u' }))).toMatchObject({ speed: 'blitz', url: 'u' });
    expect(run('analyses', analysis('g', 1, { engine: 'deep' }), analysis('g', 2))).toMatchObject({ analysedAt: 2 });
    expect(run('analyses', analysis('g', 1), analysis('g', 1, { engine: 'deep' }))).toMatchObject({ engine: 'deep' });
    expect(run('reviews', review('p'), review('p', 5))).toMatchObject({ lastAt: 5 });
    expect(run('reviews', review('p', 5, 1), review('p', 5, 2))).toMatchObject({ lapses: 2 });
    expect(run('achievements', { id: 'x', at: 9 }, { id: 'x', at: 3 })).toEqual({ id: 'x', at: 3 });
    expect(run('ratingLog', { id: 'r', date: '2026-01-01', site: 'chesscom', speed: 'rapid', rating: 1 }, { id: 'r', date: '2026-01-01', site: 'chesscom', speed: 'rapid', rating: 2 })).toMatchObject({ rating: 2 });
    expect(run('coachDays', { date: '2026-01-01', ticks: ['a'], blitz: [{ at: 2, result: 'win' }] }, { date: '2026-01-01', ticks: ['b'], blitz: [{ at: 1, result: 'loss' }] })).toEqual(
      { date: '2026-01-01', ticks: ['a', 'b'], blitz: [{ at: 1, result: 'loss' }, { at: 2, result: 'win' }] },
    );
    const set = (cycles: object[]) => ({ id: 's', createdAt: 1, name: 'n', items: [{ ...custom('a'), source: 'lichess' }], cycles });
    expect(
      run('woodSets', set([{ n: 1, startedAt: 5, finishedAt: null, targetDays: 7 }]), set([{ n: 1, startedAt: 3, finishedAt: 8, targetDays: 7 }, { n: 2, startedAt: 9, finishedAt: null, targetDays: 4 }])),
    ).toMatchObject({ cycles: [{ n: 1, startedAt: 3, finishedAt: 8 }, { n: 2 }] });
    const res = (hints: number) => ({ solved: true, hints, mistakes: 0, timeMs: 1 });
    const assignment = (progress: unknown[], results: object[], sentAt: number) => ({
      id: 'ABCDEFGHIJ', role: 'member', title: 't', by: 'b', createdAt: 1, link: 'l', puzzles: [{ ...custom('a'), source: 'lichess' }, { ...custom('b'), source: 'lichess' }], progress, results, sentAt,
    });
    const member = (at: number) => ({ memberId: 'm', name: 'n', at, receivedAt: at, results: [null, null] });
    expect(run('assignments', assignment([res(1), null], [member(1)], 9), assignment([res(2), res(3)], [member(5)], 4))).toMatchObject({
      progress: [res(1), res(3)],
      results: [member(5)],
      sentAt: 4,
    });
  });

  it('keeps the full report of an analysis the other side only has in short form', () => {
    const full = analysis('g', 1, { report: { version: 5, startFen: 'x', moves: [1], evals: [] } });
    const slim = analysis('g', 1, { report: { version: 0, startFen: 'x', moves: [], evals: [] } });
    const local = used({ games: [game('g')], analyses: [full] });
    const r = merge(null, local, used({ games: [game('g')], analyses: [slim] }));
    expect(r.changedLocal || r.changedRemote).toBe(false);
    expect(writesFor(local, r.merged)).toEqual({ put: {}, remove: {} });
  });

  it('does not upload again for a review left out for size', () => {
    const local = used({ games: [game('g')], analyses: [analysis('g')] });
    const remote = used({ games: [game('g')] });
    const omitted = { g: baseOf(local).rows.analyses!.g };
    expect(merge(null, local, remote, { omitted }).changedRemote).toBe(false);
    expect(merge(null, local, remote).changedRemote).toBe(true);
    expect(localDiffers(baseOf(remote), local, omitted)).toBe(false);
    expect(localDiffers(baseOf(remote), local)).toBe(true);
  });

  it('leaves a row this app cannot read where it is', () => {
    const bad = { id: 3, at: 'broken' };
    const local = used({ attempts: [bad] });
    const r = merge(baseOf(used({})), local, used({ attempts: [attempt(1, 1)] }));
    expect(r.merged.attempts.map((a) => a.id)).toEqual([4]);
    expect(writesFor(local, r.merged).remove.attempts).toBeUndefined();
  });

  it('writes nothing over a row or value it cannot read, and does not take it for deleted', () => {
    const before = used({ customPuzzles: [custom('a'), custom('b')], kv: kv({ coachPlan: { username: 'x' }, playerName: 'Ana' }) });
    const local = used({ customPuzzles: [{ id: 'a' }, custom('b')], kv: kv({ coachPlan: 'broken', playerName: 'Ana' }) });
    const r = merge(baseOf(before), local, before);
    expect(r.changedLocal || r.changedRemote).toBe(false);
    expect(r.merged.customPuzzles.map((p) => p.id).sort()).toEqual(['a', 'b']);
    expect(value(r.merged, 'coachPlan')).toEqual({ username: 'x' });
    expect(writesFor(local, r.merged)).toEqual({ put: {}, remove: {} });
  });
});

describe('kv', () => {
  const both = (a: Record<string, unknown>, b: Record<string, unknown>, extraA: object = {}, extraB: object = {}) =>
    merge(null, used({ kv: kv(a), ...extraA }), used({ kv: kv(b), ...extraB })).merged;

  it('takes the side that changed', () => {
    const base = used({ kv: kv({ playerName: 'Ana', dailyNotes: [] }) });
    const changed = used({ kv: kv({ playerName: 'Bea', dailyNotes: [] }) });
    expect(value(merge(baseOf(base), base, changed).merged, 'playerName')).toBe('Bea');
    expect(value(merge(baseOf(base), changed, base).merged, 'playerName')).toBe('Bea');
  });

  it('takes the rating and streak of the device that played last', () => {
    const r = both(
      { puzzleRating: rating(1000), puzzleStreak: { current: 9, best: 12 } },
      { puzzleRating: rating(1100), puzzleStreak: { current: 1, best: 3 } },
      { attempts: [attempt(1, 1)] },
      { attempts: [attempt(1, 2)] },
    );
    expect(value(r, 'puzzleRating')).toEqual(rating(1100));
    expect(value(r, 'puzzleStreak')).toEqual({ current: 1, best: 12 });
  });

  it('never sends a new device\'s random name or default settings to the others', () => {
    const phone = tablesOf({ kv: kv({ playerName: 'SwiftKnight42', settings: DEFAULT_SETTINGS }) });
    const mine = { ...DEFAULT_SETTINGS, sound: !DEFAULT_SETTINGS.sound };
    const remote = used({ kv: kv({ playerName: 'Ana', settings: mine }) });
    const fresh = merge(null, phone, remote).merged;
    expect(value(fresh, 'playerName')).toBe('Ana');
    expect(value(fresh, 'settings')).toEqual(mine);
    // A new phone that already took the tour counts as used, and still does not win.
    const toured = merge(null, tablesOf({ kv: [...phone.kv, ...kv({ tourState: { status: 'done', at: 1 } })] }), remote).merged;
    expect(value(toured, 'playerName')).toBe('Ana');
    expect(value(toured, 'settings')).toEqual(mine);
  });

  it('keeps removals from a list both sides changed', () => {
    const base = used({ kv: kv({ woodNext: ['a', 'b'] }) });
    const r = merge(baseOf(base), used({ kv: kv({ woodNext: ['b', 'c'] }) }), used({ kv: kv({ woodNext: ['a', 'b', 'd'] }) }));
    expect(value(r.merged, 'woodNext')).toEqual(['b', 'c', 'd']);
    expect(value(both({ woodNext: ['a'] }, { woodNext: ['b'] }), 'woodNext')).toEqual(['a', 'b']);
  });

  it('unites progress values', () => {
    const r = both(
      {
        endgameProgress: { x: { solved: true, best: 9 } }, visionBest: { 'find-w': 4 }, openingLessons: { voice: true, done: { l: ['learn'] } },
        themeGuidesRead: ['fork'], achievementsSeeded: false, blunderCheck: { days: { '2026-01-01': { correct: 2 } } },
        patternStats: { stats: { f: '1' }, days: { '2026-01-01': 1 } }, workout: { date: '2026-01-02', steps: [{ kind: 'vision', target: '' }] },
      },
      {
        endgameProgress: { x: { solved: true, best: 5 }, y: { solved: true, best: 2 } }, visionBest: { 'find-w': 2, 'find-b': 1 },
        openingLessons: { voice: false, done: { l: ['watch'] } }, themeGuidesRead: ['pin'], achievementsSeeded: true,
        blunderCheck: { days: { '2026-01-01': { correct: 1, missed: 3 } } }, patternStats: { stats: { f: '101' }, days: { '2026-01-01': 3 } },
        workout: { date: '2026-01-01', steps: [] },
      },
    );
    expect(value(r, 'endgameProgress')).toEqual({ x: { solved: true, best: 5 }, y: { solved: true, best: 2 } });
    expect(value(r, 'visionBest')).toEqual({ 'find-w': 4, 'find-b': 1 });
    expect(value(r, 'openingLessons')).toEqual({ voice: true, done: { l: ['learn', 'watch'] } });
    expect(value(r, 'themeGuidesRead')).toEqual(['fork', 'pin']);
    expect(value(r, 'achievementsSeeded')).toBe(true);
    expect(value(r, 'blunderCheck')).toEqual({ days: { '2026-01-01': { correct: 2, missed: 3 } } });
    expect(value(r, 'patternStats')).toEqual({ stats: { f: '101' }, days: { '2026-01-01': 3 } });
    expect(value(r, 'workout')).toMatchObject({ date: '2026-01-02' });
  });

  it('merges the games of one coach player and removes the plan only on purpose', () => {
    const g = (key: string, at: number) => ({ key, at, speed: 'blitz', result: 'win' });
    const r = both({ coachActivity: { user: 'a', lastSync: 1, games: [g('2', 2)] } }, { coachActivity: { user: 'a', lastSync: 9, games: [g('1', 1)] } });
    expect(value(r, 'coachActivity')).toEqual({ user: 'a', lastSync: 9, games: [g('1', 1), g('2', 2)] });
    const before = used({ kv: kv({ coachPlan: { username: 'a' }, playerName: 'Ana' }) });
    const gone = used({ kv: kv({ playerName: 'Ana' }) });
    expect(value(merge(baseOf(before), before, gone).merged, 'coachPlan')).toBeUndefined();
    expect(value(merge(baseOf(before), gone, before).merged, 'coachPlan')).toBeUndefined();
    expect(value(merge(null, before, gone).merged, 'coachPlan')).toBeDefined();
  });

  it('never carries device keys or the review cursor', () => {
    const local = used({ kv: kv({ reviewCursor: 9, battleToken: 't' }) });
    const r = merge(null, local, used({ kv: kv({ reviewCursor: 1, sync: {} }) }));
    expect(r.merged.kv).toEqual([]);
    expect(writesFor(local, r.merged)).toEqual({ put: {}, remove: {} });
  });
});

describe('readers do not depend on id order', () => {
  it('sorts attempts and rush runs by time', () => {
    const attempts = [attempt(1, 30, 'a', { ratingAfter: 3 }), attempt(2, 10, 'b', { ratingAfter: 1 })] as never;
    expect(ratingSeries(attempts).map((p) => p.rating)).toEqual([1, 3]);
    const run = (id: number, at: number) => ({ id, at, mode: '3min' as const, score: at, strikes: 0, bestCombo: 0, highestRating: 0, puzzles: [] });
    expect(modeHistory([run(2, 10), run(1, 30)], '3min').last).toEqual([30, 10]);
  });
});

/* ---------- properties ---------- */

type Rng = () => number;
const int = (rng: Rng, n: number) => Math.floor(rng() * n);
const pickOne = <T,>(rng: Rng, list: T[]): T => list[int(rng, list.length)];

/** One thing a player does on one device. Times are unique across devices. */
function act(rng: Rng, t: SyncTables, clock: { at: number }): void {
  const at = ++clock.at;
  const rows = t as unknown as Record<string, Record<string, unknown>[]>;
  const nextId = (name: string) => rows[name].reduce((m, r) => Math.max(m, r.id as number), 0) + 1;
  const put = (name: string, key: string, row: object) => {
    rows[name] = [...rows[name].filter((r) => r[key] !== (row as Record<string, unknown>)[key]), row as Record<string, unknown>];
  };
  const drop = (name: string, key: string, k: unknown) => {
    rows[name] = rows[name].filter((r) => r[key] !== k);
  };
  const k = `k${int(rng, 6)}`;
  const day = `2026-01-0${1 + int(rng, 3)}`;
  switch (int(rng, 10)) {
    case 0:
      rows.attempts.push(attempt(nextId('attempts'), at, k, { solved: rng() < 0.5 }));
      put('kv', 'key', { key: 'puzzleRating', value: rating(1000 + int(rng, 500)) });
      break;
    case 1:
      put('customPuzzles', 'id', custom(k, at));
      break;
    case 2:
      if (rows.customPuzzles.length) drop('customPuzzles', 'id', pickOne(rng, rows.customPuzzles).id);
      break;
    case 3:
      put('games', 'key', game(k));
      put('analyses', 'gameKey', analysis(k, at));
      break;
    case 4:
      if (rows.games.length) {
        const key = pickOne(rng, rows.games).key;
        drop('games', 'key', key);
        drop('analyses', 'gameKey', key);
      }
      break;
    case 5:
      put('daily', 'date', daily(day, rng() < 0.5, rng() < 0.5, at));
      break;
    case 6:
      put('reviews', 'puzzleId', review(k, at, int(rng, 3)));
      break;
    case 7:
      if (rows.reviews.length) drop('reviews', 'puzzleId', pickOne(rng, rows.reviews).puzzleId);
      break;
    case 8:
      put('kv', 'key', { key: 'woodNext', value: [...new Set([k, `k${int(rng, 6)}`])] });
      break;
    default:
      put('kv', 'key', pickOne(rng, [
        { key: 'playerName', value: `Name ${int(rng, 9)}` },
        { key: 'visionBest', value: { 'find-w': int(rng, 20) } },
        { key: 'puzzleStreak', value: { current: int(rng, 9), best: 9 + int(rng, 9) } },
        { key: 'themeGuidesRead', value: [k] },
      ]));
  }
}

interface Device {
  tables: SyncTables;
  base: SyncBase | null;
}
interface Server {
  tables: SyncTables | null;
  writes: number;
}

/** One sync run: merge, write here, upload when the server's copy would change. */
function sync(d: Device, server: Server): void {
  if (!server.tables) {
    server.tables = structuredClone(validTables(d.tables));
    server.writes++;
    d.base = baseOf(server.tables);
    return;
  }
  const r = merge(d.base, d.tables, server.tables);
  if (r.changedLocal) applyWrites(d.tables, writesFor(d.tables, r.merged));
  d.base = baseOf(server.tables);
  if (r.changedRemote) {
    server.tables = structuredClone(r.merged);
    server.writes++;
    d.base = baseOf(server.tables);
  }
}

const settle = (devices: Device[], server: Server) => {
  for (let round = 0; round < 3; round++) for (const d of devices) sync(d, server);
};

const seeds = Array.from({ length: 150 }, (_, i) => i + 1);

describe('properties', { timeout: 60_000 }, () => {
  const play = (seed: number) => {
    const rng = mulberry32(seed);
    const clock = { at: 0 };
    const server: Server = { tables: null, writes: 0 };
    const devices: Device[] = [0, 1, 2].map(() => ({ tables: tablesOf({}), base: null }));
    for (let i = 0; i < 80; i++) {
      const d = pickOne(rng, devices);
      if (rng() < 0.2) sync(d, server);
      else act(rng, d.tables, clock);
    }
    return { rng, clock, server, devices };
  };

  it('merging a device with itself changes nothing', () => {
    for (const seed of seeds) {
      const { devices } = play(seed);
      const x = devices[0].tables;
      for (const base of [null, baseOf(validTables(x))]) {
        const r = merge(base, x, x);
        expect({ seed, local: r.changedLocal, remote: r.changedRemote }).toEqual({ seed, local: false, remote: false });
        expect(form(r.merged)).toEqual(form(x));
      }
    }
  });

  it('devices converge to the same data, and then nothing is uploaded or changed again', () => {
    for (const seed of seeds) {
      const { devices, server } = play(seed);
      settle(devices, server);
      for (const d of devices) expect(form(d.tables), `seed ${seed}`).toEqual(form(server.tables!));
      const writes = server.writes;
      const snapshot = devices.map((d) => form(d.tables));
      settle(devices, server);
      expect(server.writes, `seed ${seed}`).toBe(writes);
      expect(devices.map((d) => form(d.tables))).toEqual(snapshot);
    }
  });

  it('loses no attempt, whatever happens', () => {
    for (const seed of seeds) {
      const { devices, server } = play(seed);
      const all = new Set(devices.flatMap((d) => (d.tables.attempts as { at: number }[]).map((a) => a.at)));
      settle(devices, server);
      expect(new Set((server.tables!.attempts as { at: number }[]).map((a) => a.at)), `seed ${seed}`).toEqual(all);
    }
  });

  it('a third, stale device does not bring a deleted row back', () => {
    for (const seed of seeds) {
      const { devices, server } = play(seed);
      const [a, b, stale] = devices;
      for (const name of ['p', 'q']) a.tables.customPuzzles.push(custom(`fixed-${name}`, 1) as never);
      settle(devices, server);
      a.tables.customPuzzles = a.tables.customPuzzles.filter((p) => p.id !== 'fixed-p');
      sync(a, server);
      sync(b, server);
      sync(stale, server);
      for (const t of [server.tables!, a.tables, b.tables, stale.tables]) expect(t.customPuzzles.map((p) => p.id), `seed ${seed}`).not.toContain('fixed-p');
    }
  });

  it('an emptied device never deletes anything from the copy', () => {
    for (const seed of seeds) {
      const { devices, server } = play(seed);
      settle(devices, server);
      const before = form(server.tables!).rows;
      devices[0].tables = tablesOf({});
      sync(devices[0], server);
      expect(form(server.tables!).rows, `seed ${seed}`).toEqual(before);
    }
  });

  it('everything merged passes the backup checks with nothing skipped', () => {
    for (const seed of seeds) {
      const { devices, server } = play(seed);
      settle(devices, server);
      const r = parseBackup(JSON.stringify(buildBackup(server.tables!, DB_VERSION, '2026-01-01T00:00:00.000Z')), DB_VERSION);
      if (r.ok) expect(r.summary.skipped, `seed ${seed}`).toBe(0);
      else expect(r.error).toBe('This backup is empty.');
    }
  });
});
