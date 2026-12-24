import { isTrainableTheme } from '../../shared/themes.ts';
import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { Puzzle } from '@knightfall/core';
import {
  TEMPLATES, MAX_PUZZLES as TEMPLATE_MAX,
  MAX_LINK_CHARS,
  MAX_PUZZLES,
  addResult,
  assignmentPath,
  coachView,
  decodeAssignment,
  decodeResult,
  encodeAssignment,
  encodeResult,
  hardest,
  linkPath,
  memberSummary,
  newAssignmentId,
  newMemberId,
  nextIndex,
  puzzleStats,
  recordProgress,
  resultPath,
  type Assignment,
  type PuzzleResult,
} from './assignLogic.ts';

/* ---------- helpers ---------- */

/** Small deterministic generator so the test positions never change. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** A legal line from a random-looking position. With opponentFirst the line is 4 plies, otherwise 3. */
function makePuzzle(i: number, opponentFirst: boolean): Puzzle {
  const rand = seeded(i + 1);
  const chess = new Chess();
  for (let n = 0; n < 12 + (i % 7); n++) {
    const legal = chess.moves({ verbose: true });
    if (!legal.length) break;
    chess.move(legal[Math.floor(rand() * legal.length)]);
  }
  const fen = chess.fen();
  const moves: string[] = [];
  const total = opponentFirst ? 4 : 3;
  for (let n = 0; n < total; n++) {
    const legal = chess.moves({ verbose: true });
    if (!legal.length) throw new Error('test position has no legal moves');
    const m = legal[Math.floor(rand() * legal.length)];
    chess.move(m);
    moves.push(m.from + m.to + (m.promotion ?? ''));
  }
  return {
    id: `src-${i}`, fen, moves, opponentFirst, rating: 800 + i * 50, themes: i % 2 ? ['fork', 'middlegame'] : ['pin'],
    source: 'lichess', gameUrl: `https://lichess.org/training/src-${i}`,
  };
}

const puzzles = (n: number, opponentFirst = true): Puzzle[] => Array.from({ length: n }, (_, i) => makePuzzle(i, opponentFirst));

const ID = 'AbCdEf1234';
const MEMBER = 'mem12345';
const base = { id: ID, title: 'Forks week', by: 'Coach Sam', createdAt: 1700000000000 };

function bytesToUrl(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64(text: string): string {
  return bytesToUrl(new TextEncoder().encode(text));
}

/** Build a raw assignment link from any JSON value, to test what the decoder refuses. */
async function pack(value: unknown): Promise<string> {
  const cs = new CompressionStream('deflate-raw');
  const w = cs.writable.getWriter();
  void w.write(new TextEncoder().encode(JSON.stringify(value)));
  void w.close();
  return bytesToUrl(new Uint8Array(await new Response(cs.readable).arrayBuffer()));
}

const row = (p: Puzzle) => [p.fen, p.moves.join(' '), p.opponentFirst ? 1 : 0, p.rating, p.themes.join(' ')];
const payload = (over: Record<string, unknown> = {}) => ({
  v: 1, i: ID, t: 'Forks week', b: 'Coach Sam', c: 1700000000000, p: puzzles(3).map(row), ...over,
});

async function owner(n = 3, results: Assignment['results'] = []): Promise<Assignment> {
  const link = await encodeAssignment({ ...base, puzzles: puzzles(n) });
  const d = await decodeAssignment(link);
  if (!d.ok) throw new Error(d.error);
  return { ...d.a, role: 'owner', results };
}

const pr = (solved: boolean, hints = 0, mistakes = 0, timeMs = 10000): PuzzleResult => ({ solved, hints, mistakes, timeMs });

/* ---------- ids ---------- */

describe('ids', () => {
  it('makes a 10 character assignment id and an 8 character member id', () => {
    expect(newAssignmentId()).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(newMemberId()).toMatch(/^[A-Za-z0-9]{8}$/);
    expect(newAssignmentId(() => 0)).toBe('AAAAAAAAAA');
  });
});

/* ---------- assignment links ---------- */

describe('encodeAssignment / decodeAssignment', () => {
  it('round-trips 20 lichess-style puzzles', async () => {
    const src = puzzles(20, true);
    const link = await encodeAssignment({ ...base, puzzles: src });
    expect(link).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(link.length).toBeLessThan(3000);
    const d = await decodeAssignment(link);
    if (!d.ok) throw new Error(d.error);
    expect(d.a).toMatchObject({ id: ID, title: 'Forks week', by: 'Coach Sam', createdAt: 1700000000000, link });
    expect(d.a.puzzles).toHaveLength(20);
    d.a.puzzles.forEach((p, i) => {
      expect(p).toMatchObject({
        id: `asg-${ID}-${i}`, fen: src[i].fen, moves: src[i].moves, opponentFirst: true, rating: src[i].rating, themes: src[i].themes, source: 'custom',
      });
    });
  });

  it('round-trips a custom puzzle where the solver moves first', async () => {
    const src = makePuzzle(40, false);
    const link = await encodeAssignment({ ...base, puzzles: [src] });
    const d = await decodeAssignment(link);
    if (!d.ok) throw new Error(d.error);
    expect(d.a.puzzles[0]).toMatchObject({ opponentFirst: false, moves: src.moves, source: 'custom' });
  });

  it('accepts a leading # and surrounding spaces', async () => {
    const link = await encodeAssignment({ ...base, puzzles: puzzles(2) });
    const d = await decodeAssignment(`  #${link} `);
    expect(d.ok).toBe(true);
    if (d.ok) expect(d.a.link).toBe(link);
  });

  it('allows an empty leader name', async () => {
    const d = await decodeAssignment(await encodeAssignment({ ...base, by: '', puzzles: puzzles(1) }));
    expect(d.ok).toBe(true);
  });

  it('says there is no assignment when the text is empty', async () => {
    expect(await decodeAssignment('')).toEqual({ ok: false, error: 'This link has no assignment in it.' });
    expect(await decodeAssignment('#')).toEqual({ ok: false, error: 'This link has no assignment in it.' });
  });

  const damaged = { ok: false, error: 'This assignment link is damaged or incomplete.' };

  it('rejects characters outside base64url', async () => {
    expect(await decodeAssignment('abc def')).toEqual(damaged);
    expect(await decodeAssignment('abc+/=')).toEqual(damaged);
    expect(await decodeAssignment('héllo')).toEqual(damaged);
  });

  it('rejects text that is too long', async () => {
    expect(await decodeAssignment('a'.repeat(MAX_LINK_CHARS + 1))).toEqual(damaged);
  });

  it('rejects text that is not a compressed assignment', async () => {
    expect(await decodeAssignment('AAAA')).toEqual(damaged);
    expect(await decodeAssignment(b64('{"v":1}'))).toEqual(damaged);
  });

  it('rejects a payload that unpacks to far more than any assignment', async () => {
    const link = await pack({ v: 1, filler: 'x'.repeat(200_000) });
    expect(link.length).toBeLessThan(MAX_LINK_CHARS);
    expect(await decodeAssignment(link)).toEqual(damaged);
  });

  it('rejects the wrong version, id, title, name and date', async () => {
    expect(await decodeAssignment(await pack(payload({ v: 2 })))).toEqual(damaged);
    expect(await decodeAssignment(await pack(payload({ i: 'short' })))).toEqual(damaged);
    expect(await decodeAssignment(await pack(payload({ i: 'abc$efghij' })))).toEqual(damaged);
    expect(await decodeAssignment(await pack(payload({ t: '   ' })))).toEqual(damaged);
    expect(await decodeAssignment(await pack(payload({ t: 'x'.repeat(61) })))).toEqual(damaged);
    expect(await decodeAssignment(await pack(payload({ b: 'x'.repeat(31) })))).toEqual(damaged);
    expect(await decodeAssignment(await pack(payload({ b: 7 })))).toEqual(damaged);
    expect(await decodeAssignment(await pack(payload({ c: 'yesterday' })))).toEqual(damaged);
  });

  it('accepts the longest title and name', async () => {
    const d = await decodeAssignment(await pack(payload({ t: 'x'.repeat(60), b: 'y'.repeat(30) })));
    expect(d.ok).toBe(true);
  });

  it('rejects no puzzles and more than 20 puzzles', async () => {
    expect(await decodeAssignment(await pack(payload({ p: [] })))).toEqual(damaged);
    expect(await decodeAssignment(await pack(payload({ p: puzzles(MAX_PUZZLES + 1).map(row) })))).toEqual(damaged);
    expect(await decodeAssignment(await pack(payload({ p: 'nope' })))).toEqual(damaged);
  });

  it('rejects a puzzle with an illegal move or a bad row', async () => {
    const good = puzzles(2).map(row);
    const illegal = [...good, [good[0][0], 'a1a8 a8a1', 1, 1000, '']];
    expect(await decodeAssignment(await pack(payload({ p: illegal })))).toEqual(damaged);
    expect(await decodeAssignment(await pack(payload({ p: [...good, 'not a row'] })))).toEqual(damaged);
    expect(await decodeAssignment(await pack(payload({ p: [...good, ['not a fen', 'e2e4', 0, 1000, '']] })))).toEqual(damaged);
  });
});

/* ---------- result links ---------- */

describe('encodeResult / decodeResult', () => {
  const results: (PuzzleResult | null)[] = [pr(true, 0, 0, 12400), pr(false, 2, 3, 65000), null, pr(true, 1, 0, 9000)];

  it('round-trips a result with seconds precision', () => {
    const text = encodeResult({ assignmentId: ID, memberId: MEMBER, name: 'Sam', results, at: 1700000005000 });
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    const d = decodeResult(`#${text}`);
    if (!d.ok) throw new Error(d.error);
    expect(d.r).toEqual({
      assignmentId: ID, memberId: MEMBER, name: 'Sam', at: 1700000005000,
      results: [pr(true, 0, 0, 12000), pr(false, 2, 3, 65000), null, pr(true, 1, 0, 9000)],
    });
  });

  it('caps the time at one hour and counts at their limits', () => {
    const text = encodeResult({ assignmentId: ID, memberId: MEMBER, name: 'Sam', results: [pr(true, 99, 99, 99_999_000)], at: 1 });
    const d = decodeResult(text);
    if (!d.ok) throw new Error(d.error);
    expect(d.r.results[0]).toEqual(pr(true, 10, 50, 3_600_000));
  });

  const damaged = { ok: false, error: 'This result link is damaged or incomplete.' };
  const raw = (over: Record<string, unknown> = {}) =>
    b64(JSON.stringify({ v: 1, a: ID, m: MEMBER, n: 'Sam', at: 5, r: [[1, 0, 0, 12], 0], ...over }));

  it('accepts a hand-built valid link', () => {
    expect(decodeResult(raw()).ok).toBe(true);
  });

  it('rejects empty, odd characters and over-long text', () => {
    expect(decodeResult('')).toEqual(damaged);
    expect(decodeResult('a b')).toEqual(damaged);
    expect(decodeResult('a'.repeat(2001))).toEqual(damaged);
    expect(decodeResult('!!!!')).toEqual(damaged);
    expect(decodeResult(b64('not json'))).toEqual(damaged);
  });

  it('rejects bad ids, names and versions', () => {
    expect(decodeResult(raw({ v: 2 }))).toEqual(damaged);
    expect(decodeResult(raw({ a: 'short' }))).toEqual(damaged);
    expect(decodeResult(raw({ m: 'toolongmemberid' }))).toEqual(damaged);
    expect(decodeResult(raw({ n: '  ' }))).toEqual(damaged);
    expect(decodeResult(raw({ n: 'x'.repeat(31) }))).toEqual(damaged);
    expect(decodeResult(raw({ at: 'now' }))).toEqual(damaged);
  });

  it('rejects bad result tuples', () => {
    expect(decodeResult(raw({ r: [] }))).toEqual(damaged);
    expect(decodeResult(raw({ r: Array(21).fill(0) }))).toEqual(damaged);
    expect(decodeResult(raw({ r: 'x' }))).toEqual(damaged);
    expect(decodeResult(raw({ r: [[2, 0, 0, 5]] }))).toEqual(damaged);
    expect(decodeResult(raw({ r: [[1, 11, 0, 5]] }))).toEqual(damaged);
    expect(decodeResult(raw({ r: [[1, 0, 51, 5]] }))).toEqual(damaged);
    expect(decodeResult(raw({ r: [[1, 0, 0, 3601]] }))).toEqual(damaged);
    expect(decodeResult(raw({ r: [[1, 0, 0]] }))).toEqual(damaged);
    expect(decodeResult(raw({ r: [[1, 0, 0, 5, 9]] }))).toEqual(damaged);
    expect(decodeResult(raw({ r: [[1, 0.5, 0, 5]] }))).toEqual(damaged);
    expect(decodeResult(raw({ r: [[1, -1, 0, 5]] }))).toEqual(damaged);
    expect(decodeResult(raw({ r: [1] }))).toEqual(damaged);
  });
});

/* ---------- applying results ---------- */

describe('addResult', () => {
  const result = (over: Partial<{ assignmentId: string; memberId: string; name: string; results: (PuzzleResult | null)[]; at: number }> = {}) => ({
    assignmentId: ID, memberId: MEMBER, name: 'Sam', results: [pr(true), pr(false), null], at: 100, ...over,
  });

  it('adds a new member and stamps the time it was received', async () => {
    const a = await owner();
    const r = addResult(a, result(), 500);
    expect(r.status).toBe('added');
    expect(r.a.results).toEqual([{ memberId: MEMBER, name: 'Sam', results: [pr(true), pr(false), null], at: 100, receivedAt: 500 }]);
    expect(a.results).toEqual([]);
  });

  it('replaces the same member and keeps others', async () => {
    const a0 = await owner();
    const a1 = addResult(a0, result({ memberId: 'other123', name: 'Ann' }), 400).a;
    const a2 = addResult(a1, result(), 500).a;
    const r = addResult(a2, result({ name: 'Samuel', results: [pr(true), pr(true), pr(true)], at: 200 }), 600);
    expect(r.status).toBe('updated');
    expect(r.a.results).toHaveLength(2);
    expect(r.a.results?.find((m) => m.memberId === MEMBER)).toMatchObject({ name: 'Samuel', at: 200, receivedAt: 600 });
    expect(r.a.results?.find((m) => m.memberId === 'other123')?.name).toBe('Ann');
  });

  it('keeps two members called the same', async () => {
    const a = await owner();
    const a1 = addResult(a, result({ memberId: 'aaaaaaaa' }), 1).a;
    expect(addResult(a1, result({ memberId: 'bbbbbbbb' }), 2).a.results).toHaveLength(2);
  });

  it('refuses a member copy, another assignment and a different length', async () => {
    const a = await owner();
    expect(addResult({ ...a, role: 'member' }, result(), 1).status).toBe('not-owner');
    expect(addResult(a, result({ assignmentId: 'ZzZzZzZzZz' }), 1).status).toBe('wrong-assignment');
    const short = addResult(a, result({ results: [pr(true)] }), 1);
    expect(short.status).toBe('wrong-length');
    expect(short.a).toBe(a);
  });
});

/* ---------- member progress ---------- */

describe('recordProgress / nextIndex', () => {
  it('starts at the first puzzle and moves on', async () => {
    let a: Assignment = { ...(await owner()), role: 'member' };
    expect(nextIndex(a)).toBe(0);
    a = recordProgress(a, 0, pr(true));
    expect(nextIndex(a)).toBe(1);
    a = recordProgress(a, 1, pr(false));
    a = recordProgress(a, 2, pr(true));
    expect(nextIndex(a)).toBeNull();
  });

  it('keeps the first outcome of a puzzle', async () => {
    const a0: Assignment = { ...(await owner()), role: 'member' };
    const a1 = recordProgress(a0, 1, pr(false, 1, 2, 5000));
    const a2 = recordProgress(a1, 1, pr(true));
    expect(a2).toBe(a1);
    expect(a2.progress?.[1]).toEqual(pr(false, 1, 2, 5000));
    expect(a0.progress).toBeUndefined();
  });

  it('pads the list to the number of puzzles and ignores an index out of range', async () => {
    const a0: Assignment = { ...(await owner()), role: 'member' };
    const a1 = recordProgress(a0, 2, pr(true));
    expect(a1.progress).toEqual([null, null, pr(true)]);
    expect(nextIndex(a1)).toBe(0);
    expect(recordProgress(a1, 3, pr(true))).toBe(a1);
    expect(recordProgress(a1, -1, pr(true))).toBe(a1);
  });
});

/* ---------- summaries ---------- */

describe('memberSummary', () => {
  it('counts played, solved, first try and time', () => {
    const s = memberSummary([pr(true, 0, 0, 4000), pr(true, 1, 0, 6000), pr(false, 0, 2, 10000), null]);
    expect(s).toEqual({ played: 3, solved: 2, firstTry: 1, timeMs: 20000 });
  });

  it('is all zero for nothing played', () => {
    expect(memberSummary([null, null])).toEqual({ played: 0, solved: 0, firstTry: 0, timeMs: 0 });
  });
});

describe('puzzleStats / hardest', () => {
  async function withResults(): Promise<Assignment> {
    const a = await owner(4);
    const m = (id: string, results: (PuzzleResult | null)[]) => ({ memberId: id, name: id, results, at: 1, receivedAt: 2 });
    return {
      ...a,
      results: [
        m('aaaaaaaa', [pr(true, 0, 0, 4000), pr(true, 1, 0, 8000), pr(false, 0, 3, 20000), null]),
        m('bbbbbbbb', [pr(true, 0, 0, 6000), pr(false, 0, 2, 10000), pr(false, 2, 0, 30000), null]),
        m('cccccccc', [pr(true, 0, 0, 5000), pr(true, 0, 1, 6000), pr(true, 0, 0, 9000), null]),
      ],
    };
  }

  it('totals every puzzle over all members', async () => {
    const stats = puzzleStats(await withResults());
    expect(stats).toHaveLength(4);
    expect(stats[0]).toEqual({ index: 0, played: 3, solved: 3, firstTry: 3, avgTimeMs: 5000 });
    expect(stats[1]).toEqual({ index: 1, played: 3, solved: 2, firstTry: 0, avgTimeMs: 8000 });
    expect(stats[2]).toEqual({ index: 2, played: 3, solved: 1, firstTry: 1, avgTimeMs: 19667 });
    expect(stats[3]).toEqual({ index: 3, played: 0, solved: 0, firstTry: 0, avgTimeMs: 0 });
  });

  it('orders the hardest by first try rate, then solved rate, and skips unplayed puzzles', async () => {
    expect(hardest(await withResults())).toEqual([1, 2, 0]);
  });

  it('breaks a tie on first try by the solved rate', async () => {
    const a = await owner(2);
    const m = (id: string, results: (PuzzleResult | null)[]) => ({ memberId: id, name: id, results, at: 1, receivedAt: 2 });
    const t = { ...a, results: [m('aaaaaaaa', [pr(true, 1), pr(false)]), m('bbbbbbbb', [pr(false), pr(false)])] };
    expect(hardest(t)).toEqual([1, 0]);
  });

  it('is empty without results', async () => {
    expect(hardest(await owner())).toEqual([]);
    expect(puzzleStats(await owner(2))).toEqual([
      { index: 0, played: 0, solved: 0, firstTry: 0, avgTimeMs: 0 },
      { index: 1, played: 0, solved: 0, firstTry: 0, avgTimeMs: 0 },
    ]);
  });
});

describe('paths', () => {
  it('puts the payload after the hash', () => {
    expect(assignmentPath('abc')).toBe('/train/assignments/open#abc');
    expect(resultPath('xyz')).toBe('/train/assignments/result#xyz');
  });
});

describe('linkPath', () => {
  it('finds an assignment or result link in a pasted URL or a whole shared message', () => {
    expect(linkPath('https://knightfall.example/train/assignments/open#aB3_-x')).toBe('/train/assignments/open#aB3_-x');
    expect(linkPath("Ana's result for \"Forks\" https://knightfall.example/train/assignments/result#eyJ2Ijox ")).toBe('/train/assignments/result#eyJ2Ijox');
    expect(linkPath('/train/assignments/open#abc')).toBe('/train/assignments/open#abc');
  });

  it('returns null for anything else', () => {
    expect(linkPath('')).toBeNull();
    expect(linkPath('https://knightfall.example/battle?club=ABC123')).toBeNull();
    expect(linkPath('https://knightfall.example/train/assignments/open#')).toBeNull();
    expect(linkPath('https://knightfall.example/train/assignments/open')).toBeNull();
  });
});

/* ---------- coach view ---------- */

describe('coachView', () => {
  const ok: PuzzleResult = { solved: true, hints: 0, mistakes: 0, timeMs: 10_000 };
  const slow: PuzzleResult = { solved: true, hints: 1, mistakes: 0, timeMs: 20_000 };
  const miss: PuzzleResult = { solved: false, hints: 0, mistakes: 2, timeMs: 5_000 };
  const owner = (id: string, createdAt: number, count: number, results: { memberId: string; name: string; results: (PuzzleResult | null)[]; at?: number }[]): Assignment => ({
    id, role: 'owner', title: `T${id}`, by: '', createdAt, link: '',
    puzzles: Array.from({ length: count }, (_, i) => makePuzzle(i, false)),
    results: results.map((r) => ({ at: 1, receivedAt: 1, ...r })),
  });

  it('is empty without results and ignores member assignments', () => {
    const member: Assignment = { ...owner('m', 1, 2, []), role: 'member' };
    expect(coachView([]).members).toEqual([]);
    expect(coachView([owner('a', 1, 2, []), member]).members).toEqual([]);
    expect(coachView([owner('a', 1, 2, []), member]).columns.map((c) => c.id)).toEqual(['a']);
  });

  it('orders columns newest first and merges members by trimmed, case-insensitive name', () => {
    const a1 = owner('a', 100, 2, [{ memberId: 'm1', name: 'Ana', results: [ok, ok] }]);
    const a2 = owner('b', 200, 2, [{ memberId: 'm9', name: '  ana ', results: [ok, miss] }, { memberId: 'm2', name: 'Bo', results: [null, slow] }]);
    const v = coachView([a1, a2]);
    expect(v.columns.map((c) => c.id)).toEqual(['b', 'a']);
    expect(v.members.map((m) => m.key)).toEqual(['ana', 'bo']);
    const ana = v.members[0];
    expect(ana.cells[0]).toMatchObject({ solved: 1, total: 2, firstTryPct: 50, timeMs: 15_000, missed: [2] });
    expect(ana.cells[1]).toMatchObject({ solved: 2, total: 2, firstTryPct: 100 });
    expect(ana.finished).toBe(2);
    expect(ana.avgFirstTryPct).toBe(75);
  });

  it('gives null cells and completion counts for members who have not sent', () => {
    const a1 = owner('a', 100, 2, [{ memberId: 'm1', name: 'Ana', results: [ok, ok] }]);
    const a2 = owner('b', 200, 2, [{ memberId: 'm2', name: 'Bo', results: [ok, ok] }]);
    const v = coachView([a1, a2]);
    const bo = v.members.find((m) => m.key === 'bo')!;
    expect(bo.cells).toEqual([expect.objectContaining({ solved: 2 }), null]);
    expect(v.columns[0].sent).toBe(1);
    expect(v.columns[0].members).toBe(2);
    expect(bo.finished).toBe(1);
  });

  it('keeps the latest result when a name appears twice in one assignment', () => {
    const a = owner('a', 1, 1, [
      { memberId: 'm1', name: 'Ana', results: [miss], at: 5 },
      { memberId: 'm2', name: 'ana', results: [ok], at: 9 },
    ]);
    const v = coachView([a]);
    expect(v.members).toHaveLength(1);
    expect(v.members[0].cells[0]).toMatchObject({ solved: 1 });
    expect(v.columns[0].sent).toBe(1);
  });

  it('has a null average for a member with no sets and counts unplayed puzzles as not solved', () => {
    const a = owner('a', 1, 2, [{ memberId: 'm1', name: 'Ana', results: [ok, null] }]);
    const c = coachView([a]).members[0].cells[0]!;
    expect(c).toMatchObject({ solved: 1, total: 2, firstTryPct: 50, missed: [] });
  });
});

describe('TEMPLATES', () => {
  it('only use themes and sizes the builder offers', () => {
    for (const t of TEMPLATES) {
      expect(t.themes.every(isTrainableTheme)).toBe(true);
      expect(Number(t.count)).toBeLessThanOrEqual(TEMPLATE_MAX);
      expect(t.title.length).toBeLessThanOrEqual(60);
    }
  });
});
