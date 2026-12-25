import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SYNC_MAX_BYTES } from '@knightfall/core';
import { createHttpHandler, handleApi, type HttpDeps } from './http.ts';
import { MemorySyncStore, SYNC_GONE_TTL_S, SYNC_TTL_S, type SyncStore } from './sync.ts';

const id = 'a'.repeat(32);
const path = `/api/sync/${id}`;
const chesscom = () => Promise.reject(new Error('unused'));
const bytes = new Uint8Array([1, 2, 3]);

describe('the memory store', () => {
  it('writes only over the version the device saw, remembers deletions and expires', async () => {
    let now = 0;
    const store = new MemorySyncStore({ now: () => now });
    const first = await store.put(id, bytes, { create: true });
    expect(first).toMatchObject({ kind: 'ok', created: true });
    const etag = first.kind === 'ok' ? first.etag : '';
    expect(await store.put(id, bytes, { create: true })).toEqual({ kind: 'conflict' });
    expect(await store.put(id, bytes, { ifMatch: 'old' })).toEqual({ kind: 'conflict' });
    expect(await store.put(id, bytes, { ifMatch: etag })).toMatchObject({ kind: 'ok', created: false });
    await store.delete(id);
    expect((await store.get(id)).kind).toBe('deleted');
    expect((await store.put(id, bytes, { create: true })).kind).toBe('deleted');
    now += SYNC_GONE_TTL_S * 1000 + 1;
    expect((await store.get(id)).kind).toBe('missing');
    await store.put(id, bytes, { create: true });
    now += SYNC_TTL_S * 1000 + 1;
    expect((await store.get(id)).kind).toBe('missing');
  });

  it('leaves no marker when there was nothing to delete', async () => {
    const store = new MemorySyncStore();
    await store.delete(id);
    expect((await store.get(id)).kind).toBe('missing');
  });
});

describe('the sync route', () => {
  const call = (method: string, url: string, deps: Partial<HttpDeps>, meta = {}, body?: Uint8Array) =>
    handleApi(method, url, { chesscom, ...deps }, body, meta);

  it('says when a server has no sync, and when its database is missing', async () => {
    expect(await call('GET', path, {})).toMatchObject({ status: 404, body: { code: 'no_sync' } });
    expect((await call('GET', '/api/sync', {})).status).toBe(404);
    expect(await call('GET', path, { sync: null })).toMatchObject({ status: 503, body: { code: 'unavailable' } });
    expect((await call('GET', '/api/sync', { sync: null })).status).toBe(503);
    expect((await call('GET', '/api/sync', { sync: new MemorySyncStore() })).status).toBe(200);
  });

  it('creates, reads, updates and deletes with conditions', async () => {
    const deps = { sync: new MemorySyncStore() };
    expect((await call('GET', path, deps)).status).toBe(404);
    expect((await call('PUT', path, deps, {}, bytes)).status).toBe(428);
    const made = await call('PUT', path, deps, { ifNoneMatch: '*' }, bytes);
    expect(made.status).toBe(201);
    const etag = made.headers!.ETag;
    const got = await call('GET', path, deps);
    expect(got).toMatchObject({ status: 200, raw: bytes, headers: { ETag: etag } });
    expect((await call('GET', path, deps, { ifNoneMatch: etag })).status).toBe(304);
    expect((await call('GET', path, deps, { ifNoneMatch: `W/${etag}` })).status).toBe(304);
    expect((await call('PUT', path, deps, { ifMatch: '"other"' }, bytes)).status).toBe(412);
    expect((await call('PUT', path, deps, { ifMatch: etag }, bytes)).status).toBe(200);
    expect((await call('PUT', path, deps, { ifMatch: etag }, bytes)).status).toBe(412);
    expect((await call('PUT', path, deps, { ifNoneMatch: '*' }, new Uint8Array())).status).toBe(413);
    expect((await call('DELETE', path, deps)).status).toBe(204);
    expect((await call('GET', path, deps)).status).toBe(410);
    expect((await call('POST', path, deps)).status).toBe(405);
    expect((await call('GET', '/api/sync/short', deps)).status).toBe(400);
  });

  it('answers 503 and logs no id when the store fails', async () => {
    const fail = () => Promise.reject(new Error('down'));
    const sync: SyncStore = { get: fail, put: fail, delete: fail };
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const [method, meta] of [['GET', {}], ['DELETE', {}], ['PUT', { ifNoneMatch: '*' }]] as const) {
      expect(await call(method, path, { sync }, meta, bytes)).toMatchObject({ status: 503, body: { code: 'unavailable' } });
    }
    expect(JSON.stringify(log.mock.calls)).not.toContain(id);
    log.mockRestore();
  });
});

describe('over http', () => {
  const server = createServer(createHttpHandler({ chesscom, sync: new MemorySyncStore() }));
  let base = '';
  beforeAll(async () => {
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((done) => server.close(done)));

  it('moves binary data with ETags, without CORS', async () => {
    const body = new Uint8Array(SYNC_MAX_BYTES).fill(7);
    const made = await fetch(base + path, { method: 'PUT', headers: { 'If-None-Match': '*' }, body });
    expect(made.status).toBe(201);
    expect(made.headers.get('access-control-allow-origin')).toBeNull();
    const etag = made.headers.get('etag')!;
    const got = await fetch(base + path);
    expect(Buffer.from(await got.arrayBuffer()).equals(Buffer.from(body))).toBe(true);
    expect(got.headers.get('etag')).toBe(etag);
    const same = await fetch(base + path, { headers: { 'If-None-Match': etag } });
    expect(same.status).toBe(304);
  });

  it('refuses an upload that is too large', async () => {
    const res = await fetch(base + path, { method: 'PUT', headers: { 'If-None-Match': '*' }, body: new Uint8Array(SYNC_MAX_BYTES + 1) }).catch(() => null);
    // The server answers before reading; depending on timing the client sees the answer or a closed connection.
    if (res) expect(res.status).toBe(413);
  });
});
