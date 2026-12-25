import { describe, expect, it } from 'vitest';
import { REPORT_VERSION } from '@knightfall/core';
import { db } from '../db.ts';
import { BACKUP_FORMAT, sanitizeNameForFile, BACKUP_TABLES, BACKUP_VERSION, DEVICE_KEYS, backupFileName, buildBackup, parseBackup, type TableName, isFreshDevice } from './backupLogic.ts';
import { emptyTables } from '../sync/mergeLogic.ts';

const DB_VERSION = 6;

const move = (ply: number) => ({
  ply, color: ply % 2 === 0 ? 'w' : 'b', moveNumber: Math.floor(ply / 2) + 1, san: 'e4', uci: 'e2e4',
  fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  class: 'best', phase: 'opening', winBefore: 50, winAfter: 51, epLoss: 0, accuracy: 100, cpLoss: 0, best: { uci: 'e2e4', san: 'e4' },
  insight: { motif: 'fork' },
});
const evalOf = (i: number) => ({ fen: `fen ${i}`, depth: 12, source: 'engine', lines: [{ score: { cp: 20 }, pv: ['e2e4'] }], score: { cp: 20 } });
const side = { white: 90, black: null };
const report = {
  version: REPORT_VERSION, startFen: 'startpos', moves: [move(0)], evals: [evalOf(0), evalOf(1)],
  accuracy: side, ratingAccuracy: side, estimatedRating: side, acpl: side,
  advanced: { opening: side, tactics: side, strategy: side, endgame: side },
  counts: { white: { best: 1 }, black: {} }, phases: { opening: side, middlegame: side, endgame: side },
  keyMoments: [0], opening: { eco: 'B00', name: 'King pawn', ply: 1 },
};

function rows(): Record<TableName, unknown[]> {
  return {
    kv: [
      { key: 'puzzleRating', value: { rating: 1543.6, rd: 80, vol: 0.06 } },
      { key: 'puzzleStreak', value: { current: 2, best: 9 } },
      { key: 'battleRating', value: 1310 },
      { key: 'playerName', value: 'SwiftKnight42' },
      { key: 'settings', value: { sound: false } },
      { key: 'openingFamilies', value: ['Sicilian Defense'] },
      { key: 'reviewCursor', value: 2 },
      { key: 'achievementsSeeded', value: true },
      { key: 'battleCode', value: 'ABCD' },
      { key: 'battleToken', value: 'secret' },
      { key: 'botGame', value: { id: 'b1' } },
      { key: 'otbGame', value: { id: 'o1' } },
      { key: 'legacyAiGame', value: { id: 'a1' } },
      { key: 'legacyAiPrefs', value: { level: 3 } },
      { key: 'legacyOtbPrefs', value: { variant: 'atomic' } },
      { key: 'coachPlan', value: { startDate: '2026-11-24' } },
      { key: 'coachActivity', value: { games: [] } },
      { key: 'blunderCheck', value: { days: {} } },
      { key: 'patternStats', value: { stats: {}, days: {} } },
      { key: 'dailyNotes', value: [] },
      { key: 'coachLibrary', value: ['book-1'] },
      { key: 'woodNext', value: ['game-li-a-12'] },
      { key: 'assignMemberId', value: 'mem12345' },
      { key: 'tourState', value: { status: 'done', at: 1700000000000 } },
      { key: 'ratedPending', value: { puzzleId: 'x', puzzleRating: 1500, at: 1 } },
    ],
    attempts: [
      { id: 1, puzzleId: 'p1', mode: 'rated', solved: false, puzzleRating: 1500, ratingBefore: 1500, ratingAfter: 1490, delta: -10, hintsUsed: 0, timeMs: 5000, at: 1700000000000, themes: ['fork'] },
      { id: 2, puzzleId: 'p2', mode: 'rush', solved: true, puzzleRating: 1400, hintsUsed: 1, timeMs: 3000, at: 1700000001000 },
      { id: 5, puzzleId: 'p3', mode: 'daily', solved: true, puzzleRating: 1450, hintsUsed: 0, timeMs: 3000, at: 1700000002000 },
      { id: 4, puzzleId: 'p1', mode: 'woodpecker', solved: true, puzzleRating: 1500, hintsUsed: 0, timeMs: 3000, at: 1700000001500, setId: 'w1', cycle: 2 },
    ],
    daily: [{ date: '2026-11-20', puzzleId: 'd1', solved: true, clean: true, at: 1700000000000, solvedLate: false }],
    rushRuns: [{ id: 1, mode: '3min', score: 12, strikes: 3, bestCombo: 5, highestRating: 1600, puzzles: [{ id: 'p1', rating: 1500, solved: true }], at: 1700000000000 }],
    battles: [
      { id: 1, at: 1700000000000, result: 'win', reason: 'time', opponentName: 'Rival', opponentRating: 1250, you: { solved: 8, strikes: 1 }, opponent: { solved: 6, strikes: 3 }, ratingBefore: 1200, ratingAfter: 1216 },
      {
        id: 2, at: 1700000100000, result: 'draw', reason: 'time', opponentName: 'Friend', opponentRating: 1200, you: { solved: 5, strikes: 2 }, opponent: { solved: 5, strikes: 2 },
        ratingBefore: 1216, ratingAfter: 1216, friendly: true, opponentCode: 'WXYZ', settings: { durationMs: 180000, level: 'normal' },
        series: { length: 3, game: 1, me: 0.5, opp: 0.5 }, club: { place: 2, players: 4 },
      },
    ],
    customPuzzles: [
      { id: 'c-1', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', moves: ['a1a2'], opponentFirst: false, rating: 1500, themes: ['endgame'], source: 'custom', createdAt: 1, updatedAt: 2, title: 'T', author: 'Me', plays: 3, solves: 2, alts: { 0: ['a1b1'] } },
    ],
    reviews: [{ puzzleId: 'p1', puzzleRating: 1500, themes: ['fork'], box: 1, due: 1700000500000, addedAt: 1700000000000, lastAt: null, lapses: 1, reps: 0 }],
    achievements: [{ id: 'first-solve', at: 1700000000000 }],
    games: [
      {
        key: 'li-abcd1234', source: 'lichess', url: 'https://lichess.org/abcd1234', pgn: '1. e4 e5 *', white: { name: 'Me', rating: 1500 }, black: { name: 'Rival', title: 'FM' },
        result: '1-0', playedAt: 1700000000000, importedAt: 1700000001000, plies: 2, speed: 'blitz', timeControl: '180+0', opening: { eco: 'C20', name: 'King pawn' },
        siteAccuracy: { white: 90, black: 80 }, importedFor: 'me',
      },
      { key: 'bot-1', source: 'bot', pgn: '1. e4 e5 *', white: { name: 'You' }, black: { name: 'Bot' }, result: '1-0', playedAt: 1, importedAt: 1, plies: 2, speed: 'rapid', importedFor: 'you' },
    ],
    analyses: [{ gameKey: 'li-abcd1234', analysedAt: 1700000002000, engine: 'lite', depth: 12, report, engineBuild: 'sf17' }],
    openingLines: [{ id: 'line-1', family: 'Sicilian Defense', color: 'b', box: 2, due: 1700000000000, lastAt: 1699990000000, misses: 1 }],
    woodSets: [
      {
        id: 'w1', createdAt: 5, name: 'Set 1', items: [{ id: 'p1', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', moves: ['a1a2'], opponentFirst: false, rating: 1500, themes: [], source: 'lichess' }],
        cycles: [{ n: 1, startedAt: 5, finishedAt: 9, targetDays: 28 }, { n: 2, startedAt: 10, finishedAt: null, targetDays: 14 }],
      },
    ],
    selfReviews: [
      { gameKey: 'li-abcd1234', at: 6, side: 'w', turningPly: 12, reason: 'capture', lesson: 'Look at captures.', skipped: false },
      { gameKey: 'li-other', at: 7, side: 'b', turningPly: null, reason: null, lesson: '', skipped: true },
    ],
    ratingLog: [{ id: 'chesscom-rapid-2026-11-24', date: '2026-11-24', site: 'chesscom', speed: 'rapid', rating: 1500, user: 'someone' }],
    coachDays: [{ date: '2026-11-24', ticks: ['study'], blitz: [{ at: 8, result: 'loss' }] }],
    assignments: [
      {
        id: 'AbCdEf1234', role: 'owner', title: 'Forks week', by: 'Coach', createdAt: 9, link: 'abc',
        puzzles: [{ id: 'asg-AbCdEf1234-0', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', moves: ['a1a2'], opponentFirst: false, rating: 1000, themes: ['fork'], source: 'custom' }],
        results: [{ memberId: 'mem12345', name: 'Sam', results: [{ solved: true, hints: 0, mistakes: 1, timeMs: 12000 }], at: 10, receivedAt: 11 }],
      },
      {
        id: 'ZyXwVu9876', role: 'member', title: 'Pins', by: '', createdAt: 12, link: 'def', sentAt: 20,
        puzzles: [
          { id: 'asg-ZyXwVu9876-0', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', moves: ['a1a2'], opponentFirst: false, rating: 1000, themes: [], source: 'custom' },
          { id: 'asg-ZyXwVu9876-1', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', moves: ['a1b1'], opponentFirst: false, rating: 1100, themes: [], source: 'custom' },
        ],
        progress: [{ solved: false, hints: 1, mistakes: 2, timeMs: 5000 }, null],
      },
    ],
  };
}

const NOW = '2026-11-23T10:00:00.000Z';
const wrap = (tables: Partial<Record<TableName, unknown[]>>, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, dbVersion: DB_VERSION, exportedAt: NOW, tables, ...extra });
const parse = (text: string) => parseBackup(text, DB_VERSION);

describe('backup tables', () => {
  it('lists exactly the tables of db.ts', () => {
    expect([...BACKUP_TABLES].sort()).toEqual(db.tables.map((t) => t.name).sort());
  });
});

describe('buildBackup', () => {
  it('drops device keys and keeps every other kv row', () => {
    const file = buildBackup(rows(), DB_VERSION, NOW);
    const keys = file.tables.kv.map((r) => (r as { key: string }).key);
    for (const k of DEVICE_KEYS) expect(keys).not.toContain(k);
    expect(keys).toContain('openingFamilies');
    expect(file).toMatchObject({ format: BACKUP_FORMAT, version: BACKUP_VERSION, dbVersion: DB_VERSION, exportedAt: NOW });
  });
});

describe('parseBackup', () => {
  it('round-trips every table through JSON', () => {
    const src = rows();
    const r = parse(JSON.stringify(buildBackup(src, DB_VERSION, NOW)));
    if (!r.ok) throw new Error(r.error);
    for (const name of BACKUP_TABLES) {
      if (name === 'kv') continue;
      expect(r.backup.tables[name]).toEqual(src[name]);
    }
    expect(r.summary.skipped).toBe(0);
    const kvKeys = r.backup.tables.kv.map((x) => x.key).sort();
    expect(kvKeys).toEqual(['achievementsSeeded', 'assignMemberId', 'battleRating', 'blunderCheck', 'coachActivity', 'coachLibrary', 'coachPlan', 'dailyNotes', 'openingFamilies', 'patternStats', 'playerName', 'puzzleRating', 'puzzleStreak', 'reviewCursor', 'settings', 'tourState', 'woodNext']);
  });

  it('ignores device keys found in a file', () => {
    const r = parse(wrap({ kv: rows().kv, attempts: rows().attempts }));
    if (!r.ok) throw new Error(r.error);
    const keys = r.backup.tables.kv.map((x) => x.key);
    for (const k of DEVICE_KEYS) expect(keys).not.toContain(k);
    expect(r.summary.skipped).toBe(0);
  });

  it('keeps unknown kv keys', () => {
    const r = parse(wrap({ kv: [{ key: 'someFutureThing', value: { a: 1 } }, { key: 'battleRating', value: 1200 }] }));
    if (!r.ok) throw new Error(r.error);
    expect(r.backup.tables.kv).toContainEqual({ key: 'someFutureThing', value: { a: 1 } });
  });

  it('reads a backup made before version 5: the new tables are simply empty', () => {
    const { woodSets: _w, selfReviews: _s, ratingLog: _r, coachDays: _c, assignments: _a, ...old } = rows();
    const r = parse(wrap(old, { dbVersion: 4 }));
    if (!r.ok) throw new Error(r.error);
    expect(r.summary.skipped).toBe(0);
    expect(r.backup.tables.attempts).toEqual(old.attempts);
    for (const name of ['woodSets', 'selfReviews', 'ratingLog', 'coachDays', 'assignments'] as const) expect(r.backup.tables[name]).toEqual([]);
  });

  it('skips damaged assignment rows and a bad member id', () => {
    const src = rows();
    const [owner, member] = src.assignments as Record<string, unknown>[];
    const puzzle = (owner.puzzles as Record<string, unknown>[])[0];
    const bad = [
      { ...owner, id: 'short' },
      { ...owner, id: 'AAAAAAAAA1', role: 'admin' },
      { ...owner, id: 'AAAAAAAAA2', title: '  ' },
      { ...owner, id: 'AAAAAAAAA3', puzzles: [] },
      { ...owner, id: 'AAAAAAAAA4', puzzles: [{ ...puzzle, moves: [] }] },
      { ...owner, id: 'AAAAAAAAA5', results: [{ memberId: 'mem12345', name: 'Sam', results: [], at: 1, receivedAt: 2 }] },
      { ...member, id: 'AAAAAAAAA6', progress: [null] },
      { ...member, id: 'AAAAAAAAA7', progress: [{ solved: 'yes', hints: 0, mistakes: 0, timeMs: 1 }, null] },
      { ...owner },
    ];
    const r = parse(wrap({ assignments: [owner, member, ...bad], kv: [{ key: 'assignMemberId', value: 'x' }] }));
    if (!r.ok) throw new Error(r.error);
    expect(r.backup.tables.assignments).toEqual([owner, member]);
    expect(r.backup.tables.kv).toEqual([]);
    expect(r.summary.skipped).toBe(bad.length + 1);
  });

  it('skips damaged rows of the version 5 tables', () => {
    const src = rows();
    const set = src.woodSets[0] as Record<string, unknown>;
    const item = (set.items as Record<string, unknown>[])[0];
    const review = src.selfReviews[0] as Record<string, unknown>;
    const day = src.coachDays[0] as Record<string, unknown>;
    const rating = src.ratingLog[0] as Record<string, unknown>;
    const attempt = src.attempts[3] as Record<string, unknown>;
    const bad = {
      woodSets: [{ ...set, id: 'a', items: [] }, { ...set, id: 'b', items: [{ ...item, moves: [] }] }, { ...set, id: 'c', cycles: [] }, { ...set, id: 'd', cycles: [{ n: 2, startedAt: 1, finishedAt: null, targetDays: 3 }] }, { ...set, id: 'e', cycles: [{ n: 1, startedAt: 1, finishedAt: null, targetDays: 0 }] }],
      selfReviews: [{ ...review, gameKey: 'a', side: 'x' }, { ...review, gameKey: 'b', turningPly: -1 }, { ...review, gameKey: 'c', reason: 'bad luck' }, { ...review, gameKey: 'd', lesson: null }],
      ratingLog: [{ ...rating, id: 'a', speed: 'classical' }, { ...rating, id: 'b', rating: '1500' }, { ...rating, id: 'c', date: 'today' }, { ...rating, id: 'd', user: 5 }],
      coachDays: [{ ...day, date: '24.11.2026' }, { ...day, date: '2026-11-25', ticks: [1] }, { ...day, date: '2026-11-26', blitz: [{ at: 1, result: 'draw' }] }],
      attempts: [{ ...attempt, id: 20, cycle: 0 }, { ...attempt, id: 21, setId: 7 }],
      kv: [{ key: 'coachPlan', value: 'x' }, { key: 'woodNext', value: [1] }, { key: 'dailyNotes', value: {} }, { key: 'blunderCheck', value: null }],
    };
    const r = parse(wrap({ ...bad, woodSets: [set, ...bad.woodSets] }));
    if (!r.ok) throw new Error(r.error);
    expect(r.backup.tables.woodSets).toEqual([set]);
    for (const name of ['selfReviews', 'ratingLog', 'coachDays', 'attempts', 'kv'] as const) expect(r.backup.tables[name]).toEqual([]);
    expect(r.summary.skipped).toBe(5 + 4 + 4 + 3 + 2 + 4);
  });

  it('refuses a newer db version and a newer format version', () => {
    const a = parse(wrap({ kv: rows().kv }, { dbVersion: DB_VERSION + 1 }));
    const b = parse(wrap({ kv: rows().kv }, { version: BACKUP_VERSION + 1 }));
    for (const r of [a, b]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain('newer version of Knightfall. Reload the page and try again.');
    }
  });

  it('gives friendly errors for non-JSON, wrong format and custom exports', () => {
    const notJson = parse('hello');
    const wrongFormat = parse(JSON.stringify({ format: 'other', version: 1 }));
    const array = parse('[1,2]');
    const custom = parse(JSON.stringify({ format: 'knightfall-custom-puzzles', version: 1, puzzles: [] }));
    expect(notJson.ok || notJson.error).toMatch(/not valid JSON/);
    expect(wrongFormat.ok || wrongFormat.error).toMatch(/not a Knightfall backup/);
    expect(array.ok || array.error).toMatch(/not a Knightfall backup/);
    expect(custom.ok || custom.error).toMatch(/custom puzzles/);
  });

  it('rejects missing tables and tables that are not lists; treats a missing table as empty', () => {
    expect(parse(JSON.stringify({ format: BACKUP_FORMAT, version: 1, dbVersion: DB_VERSION })).ok).toBe(false);
    expect(parse(wrap({ attempts: {} as unknown as unknown[], kv: rows().kv })).ok).toBe(false);
    const r = parse(wrap({ kv: rows().kv }));
    if (!r.ok) throw new Error(r.error);
    expect(r.backup.tables.games).toEqual([]);
    expect(r.backup.tables.openingLines).toEqual([]);
  });

  it('ignores unknown extra tables', () => {
    const r = parse(wrap({ kv: rows().kv, mystery: [{ a: 1 }] } as never));
    expect(r.ok).toBe(true);
    if (r.ok) expect(Object.keys(r.backup.tables).sort()).toEqual([...BACKUP_TABLES].sort());
  });

  it('keeps a battle with puzzles and club standings, and loads old rows without them', () => {
    const base = rows().battles[0] as object;
    const puzzles = [{ id: 'p', fen: 'f', moves: ['a1a2'], rating: 1200, result: 'missed' }, { id: 'q', fen: 'f', moves: ['a1a2'], rating: 1300, result: 'unfinished', themes: ['fork'], opponentFirst: false }];
    const club = { place: 1, players: 2, standings: [{ name: 'A', solved: 3, strikes: 1, place: 1 }, { name: 'B', solved: 1, strikes: 3, place: 2 }] };
    const good = { ...base, id: 7, puzzles, club };
    const r = parse(wrap({ battles: [good, base], kv: rows().kv }));
    if (!r.ok) throw new Error(r.error);
    expect(r.backup.tables.battles).toEqual([good, base]);
    expect(r.summary.skipped).toBe(0);
  });
  it('skips a battle whose puzzles or standings are malformed', () => {
    const base = rows().battles[0] as object;
    const badPuzzles = { ...base, id: 8, puzzles: [{ id: 'p', fen: 'f', moves: ['a1a2'], rating: 1200, result: 'won' }] };
    const badStandings = { ...base, id: 9, club: { place: 1, players: 2, standings: [{ name: 'A' }] } };
    const r = parse(wrap({ battles: [base, badPuzzles, badStandings], kv: rows().kv }));
    if (!r.ok) throw new Error(r.error);
    expect(r.backup.tables.battles).toEqual([base]);
    expect(r.summary.skipped).toBe(2);
  });
  it('skips a battle without "you" and counts it', () => {
    const [good, bad] = [rows().battles[0], { ...(rows().battles[1] as object), you: undefined }];
    const r = parse(wrap({ battles: [good, bad], kv: rows().kv }));
    if (!r.ok) throw new Error(r.error);
    expect(r.backup.tables.battles).toEqual([good]);
    expect(r.summary.skipped).toBe(1);
    expect(r.summary.battles).toBe(1);
  });

  it('skips bad enums, ids and nested fields', () => {
    const a = rows().attempts[0] as Record<string, unknown>;
    const bad = [
      { ...a, id: 10, mode: 'blitz' },
      { ...a, id: 0 },
      { ...a, id: 1.5 },
      { ...a, id: 11, puzzleRating: NaN },
      { ...a, id: 12, themes: 'fork' },
      { ...a, id: 13, timeMs: '5' },
      null,
      'x',
    ];
    const r = parse(wrap({ attempts: [a, ...bad], kv: [] }));
    if (!r.ok) throw new Error(r.error);
    expect(r.backup.tables.attempts).toEqual([a]);
    expect(r.summary.skipped).toBe(bad.length);
  });

  it('keeps the first row of a duplicate primary key', () => {
    const a = rows().attempts[0] as Record<string, unknown>;
    const r = parse(wrap({ attempts: [a, { ...a, puzzleId: 'other' }] }));
    if (!r.ok) throw new Error(r.error);
    expect(r.backup.tables.attempts).toEqual([a]);
    expect(r.summary.skipped).toBe(1);
  });

  it('drops kv values of the wrong type and keeps good ones', () => {
    const r = parse(
      wrap({
        kv: [
          { key: 'puzzleRating', value: { rating: 'high', rd: 80, vol: 0.06 } },
          { key: 'battleRating', value: null },
          { key: 'puzzleStreak', value: { current: -1, best: 3 } },
          { key: 'playerName', value: 'A' },
          { key: 'achievementsSeeded', value: 'yes' },
          { key: 'tourState', value: { status: 'later', at: 1 } },
          { key: 'puzzleStreak', value: { current: 1, best: 3 } },
          { key: 7, value: 1 },
        ],
        daily: rows().daily,
      }),
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.backup.tables.kv).toEqual([{ key: 'puzzleStreak', value: { current: 1, best: 3 } }]);
    expect(r.summary.skipped).toBe(7);
    expect(r.summary.puzzleRating).toBeNull();
  });

  it('keeps the list of theme guides already read', () => {
    const good = { key: 'themeGuidesRead', value: ['fork', 'pin'] };
    const kept = parse(wrap({ kv: [good], daily: rows().daily }));
    if (!kept.ok) throw new Error('backup rejected');
    expect(kept.backup.tables.kv).toEqual([good]);
    expect(kept.summary.skipped).toBe(0);
  });

  it('keeps lesson progress and drops a damaged one', () => {
    const good = { key: 'openingLessons', value: { voice: false, done: { 'italian-game': ['watch'] } } };
    const kept = parse(wrap({ kv: [good], daily: rows().daily }));
    const dropped = parse(wrap({ kv: [{ key: 'openingLessons', value: { done: { 'italian-game': 3 } } }], daily: rows().daily }));
    if (!kept.ok || !dropped.ok) throw new Error('backup rejected');
    expect(kept.backup.tables.kv).toEqual([good]);
    expect(dropped.backup.tables.kv).toEqual([]);
  });

  it('rejects a NaN rating serialised as null', () => {
    const r = parse(wrap({ kv: [{ key: 'puzzleRating', value: JSON.parse('{"rating":null,"rd":1,"vol":1}') }] }));
    expect(r.ok).toBe(false);
  });

  it('clamps reviewCursor to the largest attempt id and fills it when missing', () => {
    const attempts = rows().attempts; // largest id 5
    const clamped = parse(wrap({ attempts, kv: [{ key: 'reviewCursor', value: 900 }] }));
    const filled = parse(wrap({ attempts, kv: [{ key: 'battleRating', value: 1200 }] }));
    const kept = parse(wrap({ attempts, kv: [{ key: 'reviewCursor', value: 2 }] }));
    const none = parse(wrap({ daily: rows().daily, kv: [{ key: 'reviewCursor', value: 7 }] }));
    const cursor = (r: ReturnType<typeof parse>) => (r.ok ? r.backup.tables.kv.find((x) => x.key === 'reviewCursor')?.value : 'error');
    expect(cursor(clamped)).toBe(5);
    expect(cursor(filled)).toBe(5);
    expect(cursor(kept)).toBe(2);
    expect(cursor(none)).toBe(0);
  });

  it('accepts an older report version without the new fields but rejects a broken current one', () => {
    const old = { gameKey: 'g-old', analysedAt: 1, engine: 'deep', depth: 20, report: { version: 1, startFen: 's', moves: [], evals: [evalOf(0)] } };
    const broken = { ...(rows().analyses[0] as object), gameKey: 'g-bad', report: { ...report, counts: undefined } };
    const noEvals = { ...(rows().analyses[0] as object), gameKey: 'g-bad2', report: { ...report, evals: [] } };
    const r = parse(wrap({ analyses: [old, broken, noEvals] }));
    if (!r.ok) throw new Error(r.error);
    expect(r.backup.tables.analyses).toEqual([old]);
    expect(r.summary.skipped).toBe(2);
  });

  it('rejects a file with no valid row at all', () => {
    expect(parse(wrap({ attempts: [{ id: 1 }] })).ok).toBe(false);
    expect(parse(wrap({})).ok).toBe(false);
  });

  it('builds the summary', () => {
    const r = parse(JSON.stringify(buildBackup(rows(), DB_VERSION, NOW)));
    if (!r.ok) throw new Error(r.error);
    expect(r.summary).toEqual({
      exportedAt: NOW, playerName: 'SwiftKnight42', puzzleRating: 1544, attempts: 4, battles: 2, games: 2, customPuzzles: 1, skipped: 0,
    });
  });
});

describe('backupFileName', () => {
  it('uses the local date', () => {
    expect(backupFileName(new Date(2026, 0, 5, 23, 59))).toBe('knightfall-backup-2026-01-05.json');
    expect(backupFileName(new Date(2026, 10, 23))).toBe('knightfall-backup-2026-11-23.json');
  });
});

describe('backup file name with a player name', () => {
  it('puts a sanitised name before the date', () => {
    expect(backupFileName(new Date(2026, 0, 5), 'Swift Knight 42')).toBe('knightfall-backup-swift-knight-42-2026-01-05.json');
    expect(backupFileName(new Date(2026, 0, 5), 'Zoë / Ünal!')).toBe('knightfall-backup-zo-nal-2026-01-05.json');
  });
  it('falls back to the plain name when nothing usable is left', () => {
    expect(backupFileName(new Date(2026, 0, 5), '日本')).toBe('knightfall-backup-2026-01-05.json');
    expect(sanitizeNameForFile(null)).toBe('');
  });
  it('lastBackupAt is device-only', () => {
    expect(DEVICE_KEYS).toContain('lastBackupAt');
  });
});

describe('isFreshDevice', () => {
  const empty = Object.fromEntries(BACKUP_TABLES.filter((t) => t !== 'kv').map((t) => [t, 0]));
  it('is fresh with no rows and only settings, the name and device keys', () => {
    expect(isFreshDevice(empty, ['settings', 'playerName', 'battleCode', 'battleToken', 'achievementsSeeded'])).toBe(true);
    expect(isFreshDevice(empty, [])).toBe(true);
  });
  it('is not fresh with any row or any progress key (so a safety copy is made first)', () => {
    expect(isFreshDevice({ ...empty, rushRuns: 1 }, [])).toBe(false);
    expect(isFreshDevice(empty, ['coachPlan'])).toBe(false);
    expect(isFreshDevice(empty, ['puzzleRating'])).toBe(false);
  });
});

describe('the theme guides a player has read', () => {
  it('survive a backup and restore', () => {
    const file = buildBackup({ ...emptyTables(), kv: [{ key: 'themeGuidesRead', value: ['fork', 'pin'] }] }, 6, '2026-01-01T00:00:00.000Z');
    const r = parseBackup(JSON.stringify(file), 6);
    expect(r.ok && r.backup.tables.kv).toEqual([{ key: 'themeGuidesRead', value: ['fork', 'pin'] }]);
    expect(r.ok && r.summary.skipped).toBe(0);
  });
});
