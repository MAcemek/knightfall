import { describe, expect, it } from 'vitest';
import { buildPayload, parsePayload } from './payloadLogic.ts';
import { tablesOf, DB_VERSION } from './testing.ts';

const game = (key: string) => ({ key, source: 'pgn', pgn: '1. e4', white: { name: 'a' }, black: { name: 'b' }, result: '*', playedAt: 1, importedAt: 1, plies: 1 });
const review = (gameKey: string, analysedAt: number) => ({
  gameKey, analysedAt, engine: 'lite' as const, depth: 12,
  report: { version: 5, startFen: 'x', moves: Array.from({ length: 400 }, () => ({ san: 'e4' })), keyMoments: [], evals: [], accuracy: { w: 90, b: 80 } },
});
const tables = tablesOf({ games: [game('old'), game('new')], analyses: [review('old', 1), review('new', 2)] });
const seal = async (text: string) => new TextEncoder().encode(text);
const read = (body: Uint8Array) => parsePayload(new TextDecoder().decode(body), DB_VERSION);
const build = (t = tables, maxBytes = 1e6, omitted: Record<string, string> = {}) =>
  buildPayload({ tables: t, dbVersion: DB_VERSION, now: 0, copyId: 'c1', omitted }, seal, maxBytes);

describe('the synced copy', () => {
  it('carries reviews without their moves and keeps their summaries', async () => {
    const built = await build();
    if (!built.ok) throw new Error('did not fit');
    const parsed = read(built.body);
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.payload.copyId).toBe('c1');
    expect(parsed.payload.skipped).toBe(0);
    expect(parsed.payload.tables.analyses).toHaveLength(2);
    expect(parsed.payload.tables.analyses[0].report).toMatchObject({ version: 0, moves: [], accuracy: { w: 90, b: 80 } });
  });

  it('leaves out the oldest reviews to fit, says which, and keeps everything else', async () => {
    const all = await build();
    if (!all.ok) throw new Error('did not fit');
    const built = await build(tables, all.body.byteLength - 1);
    if (!built.ok) throw new Error('did not fit');
    expect(built.uploaded.analyses.map((a) => a.gameKey)).toEqual(['new']);
    expect(Object.keys(built.omitted)).toEqual(['old']);
    expect(built.uploaded.games).toHaveLength(2);
    const parsed = read(built.body);
    expect(parsed.ok && parsed.payload.omitted).toEqual(built.omitted);
  });

  it('remembers what was left out before, while the game is still there', async () => {
    const built = await build(tablesOf({ games: [game('old')] }), 1e6, { old: 'h', gone: 'h' });
    expect(built.ok && built.omitted).toEqual({ old: 'h' });
  });

  it('never shortens another table to fit', async () => {
    expect((await build(tables, 100)).ok).toBe(false);
  });

  it('reads the empty copy of a new device', async () => {
    const built = await build(tablesOf({}));
    const parsed = built.ok ? read(built.body) : null;
    expect(parsed?.ok && parsed.payload.tables.attempts).toEqual([]);
  });

  it('refuses a newer version and anything that is not a copy', async () => {
    const built = await build();
    const text = built.ok ? new TextDecoder().decode(built.body) : '';
    expect(parsePayload(text, DB_VERSION - 1)).toEqual({ ok: false, reason: 'newer' });
    expect(parsePayload('nonsense', DB_VERSION)).toEqual({ ok: false, reason: 'unreadable' });
    expect(parsePayload('{"tables":{}}', DB_VERSION)).toEqual({ ok: false, reason: 'unreadable' });
  });
});
