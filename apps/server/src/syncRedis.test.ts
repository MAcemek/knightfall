import { describe, expect, it } from 'vitest';
import { createRedisSyncStore, DELETE_SCRIPT, GET_SCRIPT, PREFIX, PUT_SCRIPT, syncStoreFromEnv, type RedisOptions } from './syncRedis.ts';

/** The scripts cannot run here (no Redis), so these check what is sent and how replies are read. */

const id = 'b'.repeat(32);
const bytes = new Uint8Array([1, 2, 3]);

function fake(reply: unknown, ok = true) {
  const sent: string[][] = [];
  const fetch: RedisOptions['fetch'] = async (url, init) => {
    expect(url).toBe('https://db.example');
    expect(init.headers.Authorization).toBe('Bearer secret');
    sent.push(JSON.parse(init.body) as string[]);
    return { ok, status: ok ? 200 : 500, json: async () => reply };
  };
  return { sent, store: createRedisSyncStore({ url: 'https://db.example', token: 'secret', fetch, now: () => Date.UTC(2026, 0, 2, 3) }) };
}

const keysOf = (command: string[]) => command.slice(3, 3 + Number(command[2]));

describe('the Redis store', () => {
  it('sends only its own scripts, on its own keys', async () => {
    const { sent, store } = fake({ result: ['ok', '1'] });
    await store.put(id, bytes, { create: true }, '203.0.113.9');
    await store.delete(id);
    await store.get(id).catch(() => {});
    expect(sent.map((c) => c[0])).toEqual(['EVAL', 'EVAL', 'EVAL']);
    expect(sent.map((c) => c[1])).toEqual([PUT_SCRIPT, DELETE_SCRIPT, GET_SCRIPT]);
    for (const c of sent) for (const key of keysOf(c)) expect(key.startsWith(PREFIX), key).toBe(true);
    expect(JSON.stringify(sent)).not.toContain('203.0.113.9');
  });

  it('never lists, flushes or configures the database, and names no key itself', () => {
    for (const script of [GET_SCRIPT, PUT_SCRIPT, DELETE_SCRIPT]) {
      const commands = [...script.matchAll(/redis\.call\('([A-Z]+)', ([^,)\s]+)/g)];
      expect(commands.length).toBe(script.split('redis.call(').length - 1);
      for (const [, command, key] of commands) {
        expect(command).not.toMatch(/FLUSH|KEYS|SCAN|DBSIZE|CONFIG|RENAME/);
        expect(key).toMatch(/^KEYS\[\d+\]$/);
      }
    }
  });

  it('passes each script as many keys as it reads', async () => {
    const { sent, store } = fake({ result: ['ok', '1'] });
    await store.put(id, bytes, { ifMatch: 'e' }, 'ip');
    await store.delete(id);
    await store.get(id).catch(() => {});
    for (const c of sent) {
      const used = [...c[1].matchAll(/KEYS\[(\d+)\]/g)].map((m) => Number(m[1]));
      expect(Math.max(...used)).toBe(Number(c[2]));
      const args = [...c[1].matchAll(/ARGV\[(\d+)\]/g)].map((m) => Number(m[1]));
      expect(Math.max(...args)).toBe(c.length - 3 - Number(c[2]));
    }
  });

  it('reads the replies', async () => {
    const data = Buffer.from(bytes).toString('base64');
    expect(await fake({ result: ['ok', 'tag', data] }).store.get(id)).toEqual({ kind: 'ok', etag: 'tag', data: Buffer.from(bytes) });
    for (const kind of ['unchanged', 'missing', 'deleted', 'full']) expect(await fake({ result: [kind] }).store.get(id, 'tag')).toEqual({ kind });
    for (const kind of ['conflict', 'deleted', 'busy', 'full']) {
      expect(await fake({ result: [kind] }).store.put(id, bytes, { create: true }, 'ip')).toEqual({ kind });
    }
    expect(await fake({ result: ['ok', '0'] }).store.put(id, bytes, { ifMatch: 'e' }, 'ip')).toMatchObject({ kind: 'ok', created: false });
  });

  it('refuses an empty upload without asking the database', async () => {
    const { sent, store } = fake({ result: ['ok', '1'] });
    expect(await store.put(id, new Uint8Array(), { create: true }, 'ip')).toEqual({ kind: 'too-large' });
    expect(sent).toEqual([]);
  });

  it('fails on an error reply without repeating it', async () => {
    await expect(fake({ error: `ERR ${id}` }).store.get(id)).rejects.toThrow(/^Redis request failed \(200\)$/);
    await expect(fake({}, false).store.delete(id)).rejects.toThrow('500');
  });

  it('is only there when the environment names a database', () => {
    const fetch = fake({}).store as unknown as RedisOptions['fetch'];
    expect(syncStoreFromEnv({}, fetch)).toBeNull();
    expect(syncStoreFromEnv({ KV_REST_API_URL: 'u' }, fetch)).toBeNull();
    expect(syncStoreFromEnv({ KV_REST_API_URL: 'u', KV_REST_API_TOKEN: 't' }, fetch)).not.toBeNull();
    expect(syncStoreFromEnv({ UPSTASH_REDIS_REST_URL: 'u', UPSTASH_REDIS_REST_TOKEN: 't' }, fetch)).not.toBeNull();
  });
});
