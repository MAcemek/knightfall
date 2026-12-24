import type { Puzzle } from '@knightfall/core';
import { validateDraft } from '../custom/logic.ts';

/**
 * Pure logic for club assignments: a leader packs a set of puzzles into a link, members solve it and send a short
 * result link back, and the leader's device collects the results. Everything travels in the part of the URL after `#`,
 * so nothing is stored on a server. No React and no IndexedDB here.
 */

export interface PuzzleResult {
  solved: boolean;
  hints: number;
  mistakes: number;
  timeMs: number;
}

export interface MemberResult {
  /** Random id of the member's device, so two members with the same name do not overwrite each other. */
  memberId: string;
  name: string;
  /** One per puzzle; null = not played. */
  results: (PuzzleResult | null)[];
  /** When the member made the link (epoch ms). */
  at: number;
  /** When the leader opened it. */
  receivedAt: number;
}

/** One assignment on this device (also the row type of the `assignments` table). */
export interface Assignment {
  id: string;
  role: 'owner' | 'member';
  title: string;
  by: string;
  createdAt: number;
  puzzles: Puzzle[];
  /** The encoded payload (no `#`), to share again. */
  link: string;
  /** Member: the first outcome of each puzzle. */
  progress?: (PuzzleResult | null)[];
  /** Member: the last time a result link was made. */
  sentAt?: number;
  /** Owner: what members sent back. */
  results?: MemberResult[];
}

export const MAX_PUZZLES = 20;
export const TITLE_MAX = 60;
export const NAME_MAX = 30;
export const MAX_LINK_CHARS = 8000;
const MAX_RESULT_CHARS = 2000;
/** An assignment of 20 puzzles is a few KB of JSON; anything past this is not one. */
const MAX_UNPACKED_BYTES = 64 * 1024;
const MAX_SECONDS = 3600;
const MAX_HINTS = 10;
const MAX_MISTAKES = 50;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const ID_RE = /^[A-Za-z0-9]{10}$/;
const MEMBER_RE = /^[A-Za-z0-9]{8}$/;
const URL_SAFE_RE = /^[A-Za-z0-9_-]+$/;

const NO_ASSIGNMENT = 'This link has no assignment in it.';
const BAD_ASSIGNMENT = 'This assignment link is damaged or incomplete.';
const BAD_RESULT = 'This result link is damaged or incomplete.';
const OLD_BROWSER = 'This browser is too old to open assignments. Update your phone (iOS 16.4 or newer) or Chrome and try again.';

function randomId(length: number, rand: () => number): string {
  let s = '';
  for (let i = 0; i < length; i++) s += ALPHABET[Math.min(ALPHABET.length - 1, Math.floor(rand() * ALPHABET.length))];
  return s;
}

export function newAssignmentId(rand: () => number = Math.random): string {
  return randomId(10, rand);
}

export function newMemberId(rand: () => number = Math.random): string {
  return randomId(8, rand);
}

/* ---------- base64url of bytes ---------- */

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deflate(text: string): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  void writer.write(new TextEncoder().encode(text));
  void writer.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}

/** Inflate, giving up as soon as more than `limit` bytes come out. Returns null for bad or oversized data. */
async function inflate(bytes: Uint8Array<ArrayBuffer>, limit: number): Promise<string | null> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(bytes).catch(() => {});
  writer.close().catch(() => {});
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(all);
  } catch {
    return null;
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/* ---------- assignment links ---------- */

export async function encodeAssignment(a: { id: string; title: string; by: string; createdAt: number; puzzles: Puzzle[] }): Promise<string> {
  const json = JSON.stringify({
    v: 1,
    i: a.id,
    t: a.title,
    b: a.by,
    c: a.createdAt,
    p: a.puzzles.map((p) => [p.fen, p.moves.join(' '), p.opponentFirst ? 1 : 0, p.rating, p.themes.join(' ')]),
  });
  return toBase64Url(await deflate(json));
}

export type DecodedAssignment = Omit<Assignment, 'role' | 'progress' | 'sentAt' | 'results'>;

export async function decodeAssignment(text: string): Promise<{ ok: true; a: DecodedAssignment } | { ok: false; error: string }> {
  const link = text.trim().replace(/^#/, '');
  if (!link) return { ok: false, error: NO_ASSIGNMENT };
  // iOS before 16.4 (and other old browsers) cannot unpack the link.
  if (typeof DecompressionStream === 'undefined') return { ok: false, error: OLD_BROWSER };
  const bad = { ok: false as const, error: BAD_ASSIGNMENT };
  if (link.length > MAX_LINK_CHARS || !URL_SAFE_RE.test(link)) return bad;

  let json: string | null;
  try {
    json = await inflate(fromBase64Url(link), MAX_UNPACKED_BYTES);
  } catch {
    return bad;
  }
  if (json === null) return bad;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return bad;
  }
  if (!isObj(raw) || raw.v !== 1) return bad;

  const id = raw.i;
  if (typeof id !== 'string' || !ID_RE.test(id)) return bad;
  const title = typeof raw.t === 'string' ? raw.t.trim() : '';
  if (title.length < 1 || title.length > TITLE_MAX) return bad;
  const by = typeof raw.b === 'string' ? raw.b.trim() : null;
  if (by === null || by.length > NAME_MAX) return bad;
  const createdAt = raw.c;
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return bad;
  if (!Array.isArray(raw.p) || raw.p.length < 1 || raw.p.length > MAX_PUZZLES) return bad;

  const puzzles: Puzzle[] = [];
  for (const entry of raw.p) {
    if (!Array.isArray(entry)) return bad;
    const [fen, moves, opponentFirst, rating, themes] = entry as unknown[];
    const r = validateDraft({
      fen,
      moves,
      opponentFirst,
      themes: typeof themes === 'string' ? themes.split(' ').filter(Boolean) : [],
      rating,
    });
    if (!r.ok) return bad;
    const d = r.draft;
    puzzles.push({
      id: `asg-${id}-${puzzles.length}`,
      fen: d.fen,
      moves: d.moves,
      opponentFirst: d.opponentFirst,
      rating: d.rating,
      themes: d.themes,
      source: 'custom',
    });
  }
  return { ok: true, a: { id, title, by, createdAt, puzzles, link } };
}

/* ---------- result links ---------- */

export interface ResultPayload {
  assignmentId: string;
  memberId: string;
  name: string;
  results: (PuzzleResult | null)[];
  at: number;
}

const clamp = (n: number, max: number): number => Math.max(0, Math.min(max, Math.round(n)));

export function encodeResult(r: ResultPayload): string {
  const json = JSON.stringify({
    v: 1,
    a: r.assignmentId,
    m: r.memberId,
    n: r.name.trim().slice(0, NAME_MAX),
    at: r.at,
    r: r.results.map((p) => (p ? [p.solved ? 1 : 0, clamp(p.hints, MAX_HINTS), clamp(p.mistakes, MAX_MISTAKES), clamp(p.timeMs / 1000, MAX_SECONDS)] : 0)),
  });
  return toBase64Url(new TextEncoder().encode(json));
}

const isInt = (x: unknown, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max;

export function decodeResult(text: string): { ok: true; r: ResultPayload } | { ok: false; error: string } {
  const link = text.trim().replace(/^#/, '');
  const bad = { ok: false as const, error: BAD_RESULT };
  if (!link || link.length > MAX_RESULT_CHARS || !URL_SAFE_RE.test(link)) return bad;
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(link)));
  } catch {
    return bad;
  }
  if (!isObj(raw) || raw.v !== 1) return bad;
  const { a, m, n, at, r } = raw;
  if (typeof a !== 'string' || !ID_RE.test(a) || typeof m !== 'string' || !MEMBER_RE.test(m)) return bad;
  const name = typeof n === 'string' ? n.trim() : '';
  if (name.length < 1 || name.length > NAME_MAX) return bad;
  if (typeof at !== 'number' || !Number.isFinite(at)) return bad;
  if (!Array.isArray(r) || r.length < 1 || r.length > MAX_PUZZLES) return bad;

  const results: (PuzzleResult | null)[] = [];
  for (const e of r) {
    if (e === 0) {
      results.push(null);
      continue;
    }
    if (!Array.isArray(e) || e.length !== 4) return bad;
    const [solved, hints, mistakes, seconds] = e as unknown[];
    if (!isInt(solved, 1) || !isInt(hints, MAX_HINTS) || !isInt(mistakes, MAX_MISTAKES) || !isInt(seconds, MAX_SECONDS)) return bad;
    results.push({ solved: solved === 1, hints, mistakes, timeMs: seconds * 1000 });
  }
  return { ok: true, r: { assignmentId: a, memberId: m, name, results, at } };
}

/* ---------- applying results and progress ---------- */

export type AddStatus = 'added' | 'updated' | 'wrong-assignment' | 'wrong-length' | 'not-owner';

export function addResult(a: Assignment, r: ResultPayload, now: number): { a: Assignment; status: AddStatus } {
  if (a.role !== 'owner') return { a, status: 'not-owner' };
  if (r.assignmentId !== a.id) return { a, status: 'wrong-assignment' };
  if (r.results.length !== a.puzzles.length) return { a, status: 'wrong-length' };
  const entry: MemberResult = { memberId: r.memberId, name: r.name, results: r.results, at: r.at, receivedAt: now };
  const list = a.results ?? [];
  const at = list.findIndex((m) => m.memberId === r.memberId);
  const results = at >= 0 ? list.map((m, i) => (i === at ? entry : m)) : [...list, entry];
  return { a: { ...a, results }, status: at >= 0 ? 'updated' : 'added' };
}

/** Keeps the FIRST outcome of a puzzle: an index that is already set is not overwritten. */
export function recordProgress(a: Assignment, index: number, r: PuzzleResult): Assignment {
  if (!Number.isInteger(index) || index < 0 || index >= a.puzzles.length) return a;
  if (a.progress?.[index]) return a;
  const progress: (PuzzleResult | null)[] = Array.from({ length: a.puzzles.length }, (_, i) => a.progress?.[i] ?? null);
  progress[index] = r;
  return { ...a, progress };
}

/** The first puzzle without an outcome, or null when every puzzle is done. */
export function nextIndex(a: Assignment): number | null {
  for (let i = 0; i < a.puzzles.length; i++) if (!a.progress?.[i]) return i;
  return null;
}

/* ---------- summaries ---------- */

const isFirstTry = (p: PuzzleResult): boolean => p.solved && p.hints === 0 && p.mistakes === 0;

export function memberSummary(results: (PuzzleResult | null)[]): { played: number; solved: number; firstTry: number; timeMs: number } {
  let played = 0;
  let solved = 0;
  let firstTry = 0;
  let timeMs = 0;
  for (const p of results) {
    if (!p) continue;
    played++;
    if (p.solved) solved++;
    if (isFirstTry(p)) firstTry++;
    timeMs += p.timeMs;
  }
  return { played, solved, firstTry, timeMs };
}

export interface PuzzleStat {
  index: number;
  played: number;
  solved: number;
  firstTry: number;
  avgTimeMs: number;
}

export function puzzleStats(a: Assignment): PuzzleStat[] {
  return a.puzzles.map((_, index) => {
    let played = 0;
    let solved = 0;
    let firstTry = 0;
    let time = 0;
    for (const m of a.results ?? []) {
      const p = m.results[index];
      if (!p) continue;
      played++;
      if (p.solved) solved++;
      if (isFirstTry(p)) firstTry++;
      time += p.timeMs;
    }
    return { index, played, solved, firstTry, avgTimeMs: played ? Math.round(time / played) : 0 };
  });
}

/** Puzzle indexes, hardest first: lowest first-try rate, then lowest solved rate. Puzzles nobody played are left out. */
export function hardest(a: Assignment): number[] {
  return puzzleStats(a)
    .filter((s) => s.played > 0)
    .sort((x, y) => x.firstTry / x.played - y.firstTry / y.played || x.solved / x.played - y.solved / y.played || x.index - y.index)
    .map((s) => s.index);
}

/* ---------- coach view ---------- */

export interface CoachCell {
  solved: number;
  total: number;
  /** Share of the set's puzzles solved at the first try with no hint, 0-100. */
  firstTryPct: number;
  timeMs: number;
  /** Puzzle numbers (1-based) that were played and not solved. */
  missed: number[];
}

export interface CoachColumn {
  id: string;
  title: string;
  createdAt: number;
  /** Members who sent results for this assignment, and all members known across assignments. */
  sent: number;
  members: number;
}

export interface CoachMember {
  key: string;
  name: string;
  /** One per column, null = not sent. */
  cells: (CoachCell | null)[];
  finished: number;
  avgFirstTryPct: number | null;
}

const nameKey = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** Every owner assignment (newest first) against every member who ever sent results, matched by name. */
export function coachView(all: Assignment[]): { columns: CoachColumn[]; members: CoachMember[] } {
  const owned = all.filter((a) => a.role === 'owner').sort((x, y) => y.createdAt - x.createdAt);
  const names = new Map<string, string>();
  const perColumn = owned.map((a) => {
    const latest = new Map<string, MemberResult>();
    for (const m of a.results ?? []) {
      const key = nameKey(m.name);
      const prev = latest.get(key);
      if (!prev || m.at >= prev.at) latest.set(key, m);
      if (!names.has(key)) names.set(key, m.name.trim().replace(/\s+/g, ' '));
    }
    return latest;
  });
  const members = [...names.entries()]
    .map(([key, name]): CoachMember => {
      const cells = owned.map((a, i) => {
        const m = perColumn[i].get(key);
        if (!m) return null;
        const s = memberSummary(m.results);
        const total = a.puzzles.length;
        const missed: number[] = [];
        m.results.forEach((p, n) => {
          if (p && !p.solved) missed.push(n + 1);
        });
        return { solved: s.solved, total, firstTryPct: total ? Math.round((s.firstTry / total) * 100) : 0, timeMs: s.timeMs, missed };
      });
      const done = cells.filter((c): c is CoachCell => c !== null);
      return {
        key,
        name,
        cells,
        finished: done.length,
        avgFirstTryPct: done.length ? Math.round(done.reduce((n, c) => n + c.firstTryPct, 0) / done.length) : null,
      };
    })
    .sort((x, y) => x.name.localeCompare(y.name));
  const columns = owned.map((a, i): CoachColumn => ({ id: a.id, title: a.title, createdAt: a.createdAt, sent: perColumn[i].size, members: members.length }));
  return { columns, members };
}

/* ---------- paths ---------- */

export const assignmentPath = (payload: string): string => `/train/assignments/open#${payload}`;
export const resultPath = (payload: string): string => `/train/assignments/result#${payload}`;

/** The in-app path of an assignment or result link found anywhere in pasted text (a URL or a whole shared message). */
export function linkPath(text: string): string | null {
  const m = /\/train\/assignments\/(open|result)#([A-Za-z0-9_-]+)/.exec(text);
  return m ? `/train/assignments/${m[1]}#${m[2]}` : null;
}

/** Ready-made starting points for the builder. A template only fills in the form. */
export interface AssignmentTemplate {
  title: string;
  themes: readonly string[];
  level: '700' | '1100' | '1500' | '1900';
  count: '5' | '10' | '15' | '20';
}

export const TEMPLATES: readonly AssignmentTemplate[] = [
  { title: 'Forks and pins, 10 puzzles', themes: ['fork', 'pin'], level: '1100', count: '10' },
  { title: 'Mate in 2, 15 puzzles', themes: ['mateIn2'], level: '1100', count: '15' },
  { title: 'Back rank mates, 10 puzzles', themes: ['backRankMate'], level: '1100', count: '10' },
  { title: 'Endgame basics, 10 puzzles', themes: ['pawnEndgame', 'rookEndgame'], level: '700', count: '10' },
];
