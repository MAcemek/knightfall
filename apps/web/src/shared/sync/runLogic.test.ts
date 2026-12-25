import { describe, expect, it } from 'vitest';
import { syncSecrets } from './codeLogic.ts';
import { sealProgress, openProgress } from '../backup/transferLogic.ts';
import { createSync, deleteOnline, joinSync, runSync, turnOff, type Env, type Remote } from './runLogic.ts';
import { FakeLocal, tablesOf } from './testing.ts';

const attempt = (id: number, at: number) => ({ id, at, puzzleId: `p${at}`, mode: 'rated' as const, solved: true, puzzleRating: 1500, hintsUsed: 0, timeMs: 1 });
const custom = (id: string) => ({ id, fen: 'x', moves: ['e2e4'], opponentFirst: false, rating: 1000, themes: [], source: 'custom' as const, createdAt: 1, updatedAt: 1 });

class FakeServer implements Remote {
  copies = new Map<string, { body: Uint8Array; etag: string }>();
  gone = new Set<string>();
  puts = 0;
  gets = 0;
  private n = 0;
  /** Answers the next call of that kind with this instead. */
  fail: Partial<Record<'get' | 'put' | 'remove', 'offline' | 'unavailable' | 'busy' | 'full'>> = {};
  beforePut: (() => Promise<void>) | null = null;

  async get(id: string, etag: string | null) {
    this.gets++;
    if (this.fail.get) return { kind: this.fail.get };
    if (this.gone.has(id)) return { kind: 'deleted' as const };
    const c = this.copies.get(id);
    if (!c) return { kind: 'missing' as const };
    return c.etag === etag ? { kind: 'unchanged' as const } : { kind: 'ok' as const, ...c };
  }
  async put(id: string, body: Uint8Array, condition: { ifMatch: string } | { create: true }) {
    await this.beforePut?.();
    if (this.fail.put) return { kind: this.fail.put };
    if (this.gone.has(id)) return { kind: 'deleted' as const };
    const c = this.copies.get(id);
    if ('create' in condition ? !!c : c?.etag !== condition.ifMatch) return { kind: 'conflict' as const };
    const etag = `e${++this.n}`;
    this.copies.set(id, { body, etag });
    this.puts++;
    return { kind: 'ok' as const, etag };
  }
  async remove(id: string) {
    if (this.fail.remove) return { kind: this.fail.remove };
    if (this.copies.delete(id)) this.gone.add(id);
    return { kind: 'ok' as const };
  }
}

let clock = 1_000_000;
const env = (local: FakeLocal, server: FakeServer, mayApply = () => true): Env => ({ local, remote: server, now: () => ++clock, mayApply });

const phoneTables = () => tablesOf({ attempts: [attempt(1, 10)], customPuzzles: [custom('a'), custom('b')], kv: [{ key: 'playerName', value: 'Ana' }] });
const ids = (l: FakeLocal) => l.tables.customPuzzles.map((p) => p.id).sort();
const times = (l: FakeLocal) => l.tables.attempts.map((a) => a.at).sort();

/** Two devices that are already in sync. */
async function pair() {
  const server = new FakeServer();
  const a = new FakeLocal(phoneTables());
  const b = new FakeLocal();
  const { code } = await createSync(env(a, server));
  await joinSync(env(b, server), code!);
  return { server, a, b, code: code! };
}

describe('turning on and joining', () => {
  it('stores nothing when the first upload fails', async () => {
    const server = new FakeServer();
    server.fail.put = 'unavailable';
    const a = new FakeLocal(phoneTables());
    expect((await createSync(env(a, server))).status).toBe('unavailable');
    expect(a.state).toBeNull();
  });

  it('brings the progress to the other device and uploads nothing more', async () => {
    const { server, a, b } = await pair();
    expect(times(b)).toEqual([10]);
    expect(b.tables.kv).toContainEqual({ key: 'playerName', value: 'Ana' });
    const puts = server.puts;
    for (const l of [a, b, a, b]) expect((await runSync(env(l, server))).status).toBe('unchanged');
    expect(server.puts).toBe(puts);
  });

  it('never creates a copy from a wrong code', async () => {
    const server = new FakeServer();
    const a = new FakeLocal(phoneTables());
    expect((await joinSync(env(a, server), 'ABCDEFGHJKMNPQRS')).status).toBe('not-found');
    expect(server.copies.size).toBe(0);
    expect(a.state).toBeNull();
    expect((await runSync(env(a, server))).status).toBe('off');
  });

  it('does not join or change anything when data may not change', async () => {
    const { server, code } = await pair();
    const c = new FakeLocal();
    expect((await joinSync(env(c, server, () => false), code)).status).toBe('waiting');
    expect(c.state).toBeNull();
    expect(c.tables.attempts).toEqual([]);
  });
});

describe('runs', () => {
  it('passes changes both ways, deletions included', async () => {
    const { server, a, b } = await pair();
    b.tables.attempts.push(attempt(2, 20));
    a.tables.customPuzzles = [custom('b')];
    await runSync(env(b, server));
    await runSync(env(a, server));
    await runSync(env(b, server));
    expect(times(a)).toEqual([10, 20]);
    expect(ids(a)).toEqual(['b']);
    expect(ids(b)).toEqual(['b']);
    expect(a.tables.kv).toContainEqual({ key: 'reviewCursor', value: 2 });
  });

  it('retries when another device wrote first, and both changes survive', async () => {
    const { server, a, b } = await pair();
    a.tables.attempts.push(attempt(2, 20));
    b.tables.attempts.push(attempt(2, 30));
    server.beforePut = async () => {
      server.beforePut = null;
      await runSync(env(b, server));
    };
    expect((await runSync(env(a, server))).status).toBe('synced');
    await runSync(env(b, server));
    expect(times(a)).toEqual([10, 20, 30]);
    expect(times(b)).toEqual([10, 20, 30]);
  });

  it.each(['offline', 'unavailable', 'busy', 'full'] as const)('loses nothing when the upload fails: %s', async (failure) => {
    const { server, a, b } = await pair();
    b.tables.attempts.push(attempt(2, 30));
    await runSync(env(b, server));
    a.tables.attempts.push(attempt(2, 20));
    a.tables.customPuzzles = [custom('b')];
    server.fail.put = failure;
    expect((await runSync(env(a, server))).status).toBe(failure);
    delete server.fail.put;
    await runSync(env(a, server));
    await runSync(env(b, server));
    expect(times(b)).toEqual([10, 20, 30]);
    expect(ids(b)).toEqual(['b']);
  });

  it('recovers from a crash between writing here and uploading', async () => {
    const { server, a, b } = await pair();
    b.tables.attempts.push(attempt(2, 30));
    await runSync(env(b, server));
    a.tables.attempts.push(attempt(2, 20));
    server.beforePut = async () => {
      server.beforePut = null;
      throw new Error('tab closed');
    };
    await expect(runSync(env(a, server))).rejects.toThrow('tab closed');
    expect(times(a)).toEqual([10, 20, 30]);
    await runSync(env(a, server));
    await runSync(env(b, server));
    expect(times(b)).toEqual([10, 20, 30]);
  });

  it('waits, writing and sending nothing, while a game is on', async () => {
    const { server, a, b } = await pair();
    b.tables.attempts.push(attempt(2, 20));
    await runSync(env(b, server));
    a.tables.attempts.push(attempt(2, 30));
    const puts = server.puts;
    expect((await runSync(env(a, server, () => false))).status).toBe('waiting');
    expect(times(a)).toEqual([10, 30]);
    expect(server.puts).toBe(puts);
  });

  it('keeps everything and sends it again when the copy was lost', async () => {
    const { server, a, b } = await pair();
    server.copies.clear();
    a.tables.customPuzzles = [custom('b')];
    expect((await runSync(env(a, server))).status).toBe('synced');
    expect(a.state).not.toBeNull();
    // The other device's memory is of the lost copy: it may not take anything from it as deleted.
    await runSync(env(b, server));
    await runSync(env(a, server));
    expect(ids(a)).toEqual(['a', 'b']);
    expect(ids(b)).toEqual(['a', 'b']);
  });

  it('turns sync off, keeping progress, when the copy was deleted elsewhere', async () => {
    const { server, a, b } = await pair();
    expect((await deleteOnline(env(a, server))).status).toBe('deleted');
    expect(a.state).toBeNull();
    expect((await runSync(env(b, server))).status).toBe('deleted');
    expect(b.state).toBeNull();
    expect(times(b)).toEqual([10]);
  });

  it('keeps sync on when deleting the copy fails', async () => {
    const { server, a } = await pair();
    server.fail.remove = 'unavailable';
    expect((await deleteOnline(env(a, server))).status).toBe('unavailable');
    expect(a.state).not.toBeNull();
  });

  it('does nothing to a device that turned sync off during a run', async () => {
    const { server, a, b } = await pair();
    b.tables.attempts.push(attempt(2, 20));
    await runSync(env(b, server));
    const get = server.get.bind(server);
    server.get = async (id, etag) => {
      const reply = await get(id, etag);
      await turnOff(env(a, server));
      return reply;
    };
    expect((await runSync(env(a, server))).status).toBe('off');
    expect(a.state).toBeNull();
    expect(times(a)).toEqual([10]);
  });

  /** A copy written by someone else into the same place. */
  async function replaceCopy(server: FakeServer, code: string, text: (old: string) => string) {
    const { id, key } = await syncSecrets(code);
    const old = await openProgress(server.copies.get(id)!.body, key);
    server.copies.set(id, { body: await sealProgress(text(old), key), etag: 'other' });
  }

  it('sends nothing over a copy with rows it cannot read', async () => {
    const { server, a, code } = await pair();
    await replaceCopy(server, code, (old) => {
      const file = JSON.parse(old);
      file.tables.attempts.push({ id: 9, at: 50, puzzleId: 'x', mode: 'a new mode' });
      return JSON.stringify(file);
    });
    a.tables.attempts.push(attempt(2, 20));
    const puts = server.puts;
    expect((await runSync(env(a, server))).status).toBe('newer');
    expect(server.puts).toBe(puts);
    expect(times(a)).toEqual([10, 20]);
  });

  it('touches nothing when the copy is from a newer app or cannot be opened', async () => {
    const { server, a, code } = await pair();
    await replaceCopy(server, code, (old) => JSON.stringify({ ...JSON.parse(old), dbVersion: 99 }));
    expect((await runSync(env(a, server))).status).toBe('newer');
    const { id } = await syncSecrets(code);
    server.copies.set(id, { body: new Uint8Array(64), etag: 'junk' });
    expect((await runSync(env(a, server))).status).toBe('unreadable');
    expect(a.state).not.toBeNull();
    expect(times(a)).toEqual([10]);
  });
});
