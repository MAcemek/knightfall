import type { IncomingMessage, ServerResponse } from 'node:http';
import { SYNC_MAX_BYTES, TRANSFER_MAX_BYTES } from '@knightfall/core';
import { apiError, type LookupResult } from './chesscom.ts';
import { validSyncId, type SyncStore } from './sync.ts';
import type { TransferStore } from './transfer.ts';

/** The server's small JSON API. Side-effect free: index.ts wires it to a real http.Server. */

export interface HttpDeps {
  chesscom: (type: string, id: string) => Promise<LookupResult>;
  /** Only the battle server has one: a Vercel function instance cannot keep data between requests. */
  transfers?: TransferStore;
  /** Synced progress. Left out: this server does not offer sync. Null: it should, but no database is configured. */
  sync?: SyncStore | null;
}

/** What a sync request says besides its path and body. */
export interface ApiMeta {
  ifMatch?: string;
  ifNoneMatch?: string;
  ip?: string;
}

export interface ApiReply {
  status: number;
  body: unknown;
  /** Binary body sent instead of `body` as JSON. */
  raw?: Uint8Array;
  headers?: Record<string, string>;
}

const TRANSFER_ROUTE = /^\/api\/transfer\/([^/]+)$/;
/** The app runs on another origin (Vercel) than the battle server; nothing here uses cookies or credentials. */
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' };

/** Path of a transfer request when this server keeps transfers (it decides whether to read a body). */
export function transferPath(url: string, deps: HttpDeps): string | null {
  const m = TRANSFER_ROUTE.exec(url.split('?')[0].replace(/\/+$/, ''));
  return m && deps.transfers ? m[1] : null;
}

function transferReply(method: string, id: string, store: TransferStore, body?: Uint8Array): ApiReply {
  const json = (status: number, b: unknown): ApiReply => ({ status, body: b, headers: CORS });
  if (method === 'OPTIONS') return { status: 204, body: null, headers: CORS };
  if (method === 'GET') {
    const data = store.get(id);
    return data ? { status: 200, body: null, raw: data, headers: CORS } : json(404, { error: 'Unknown or expired code', code: 'not_found' });
  }
  if (method === 'DELETE') {
    store.delete(id);
    return { status: 204, body: null, headers: CORS };
  }
  if (method !== 'PUT') return json(405, { error: 'Only GET, PUT and DELETE are supported.', code: 'bad_request' });
  switch (store.put(id, body ?? new Uint8Array())) {
    case 'ok':
      return json(201, { ok: true });
    case 'bad-id':
      return json(400, { error: 'Bad transfer id', code: 'bad_request' });
    case 'exists':
      return json(409, { error: 'Id in use', code: 'exists' });
    case 'too-large':
      return json(413, { error: 'Too large', code: 'too_large' });
    case 'full':
      return json(503, { error: 'Busy, try again later', code: 'full' });
  }
}

const SYNC_ROUTE = /^\/api\/sync(?:\/([^/]+))?$/;

const matchSync = (url: string): { id: string | null } | null => {
  const m = SYNC_ROUTE.exec(url.split('?')[0].replace(/\/+$/, ''));
  return m ? { id: m[1] ?? null } : null;
};

const unquote = (tag: string) => tag.replace(/^W\//, '').replace(/^"(.*)"$/, '$1');

const syncError = (status: number, code: string, headers?: Record<string, string>): ApiReply => ({ status, body: { error: code, code }, headers });

/** Same origin only, so no CORS. Ids are never logged. */
async function syncReply(method: string, id: string | null, deps: HttpDeps, meta: ApiMeta, body?: Uint8Array): Promise<ApiReply> {
  const store = deps.sync;
  if (store === undefined) return syncError(404, 'no_sync');
  if (store === null) return syncError(503, 'unavailable');
  // The app asks this before offering sync; it does not touch the database.
  if (id === null) return method === 'GET' ? { status: 200, body: { ok: true } } : syncError(405, 'bad_request', { Allow: 'GET' });
  if (!validSyncId(id)) return syncError(400, 'bad_request');
  try {
    if (method === 'GET') {
      const r = await store.get(id, meta.ifNoneMatch ? unquote(meta.ifNoneMatch) : null);
      switch (r.kind) {
        case 'ok':
          return { status: 200, body: null, raw: r.data, headers: { ETag: `"${r.etag}"` } };
        case 'unchanged':
          return { status: 304, body: null };
        case 'missing':
          return syncError(404, 'not_found');
        case 'deleted':
          return syncError(410, 'deleted');
        case 'busy':
          return syncError(429, 'busy');
        case 'full':
          return syncError(503, 'full');
      }
    }
    if (method === 'DELETE') {
      await store.delete(id);
      return { status: 204, body: null };
    }
    if (method !== 'PUT') return syncError(405, 'bad_request', { Allow: 'GET, PUT, DELETE' });
    const condition = meta.ifMatch ? { ifMatch: unquote(meta.ifMatch) } : meta.ifNoneMatch === '*' ? { create: true as const } : null;
    if (!condition) return syncError(428, 'precondition_required');
    const r = await store.put(id, body ?? new Uint8Array(), condition, meta.ip ?? '');
    switch (r.kind) {
      case 'ok':
        return { status: r.created ? 201 : 200, body: { ok: true }, headers: { ETag: `"${r.etag}"` } };
      case 'conflict':
        return syncError(412, 'conflict');
      case 'deleted':
        return syncError(410, 'deleted');
      case 'busy':
        return syncError(429, 'busy');
      case 'too-large':
        return syncError(413, 'too_large');
      case 'full':
        return syncError(503, 'full');
    }
  } catch {
    console.error('[knightfall] the sync store failed');
    return syncError(503, 'unavailable');
  }
}

const CHESSCOM_ROUTE = /^\/api\/chesscom\/game\/(live|daily)\/(\d{1,20})$/;

/** Parse "/api/chesscom/game/live/123" (query string ignored). Null when the path is anything else. */
export function matchChesscomRoute(url: string): { type: 'live' | 'daily'; id: string } | null {
  const path = url.split('?')[0].replace(/\/+$/, '');
  const m = CHESSCOM_ROUTE.exec(path);
  return m ? { type: m[1] as 'live' | 'daily', id: m[2] } : null;
}

/** Route one request. Pure apart from `deps`. */
export async function handleApi(method: string, url: string, deps: HttpDeps, body?: Uint8Array, meta: ApiMeta = {}): Promise<ApiReply> {
  const sync = matchSync(url);
  if (sync) return syncReply(method, sync.id, deps, meta, body);
  const transferId = transferPath(url, deps);
  if (transferId !== null && deps.transfers) return transferReply(method, transferId, deps.transfers, body);
  const path = url.split('?')[0].replace(/\/+$/, '');
  if (TRANSFER_ROUTE.test(path)) return { status: 404, body: { error: 'Not found', code: 'not_found' } };
  if (!path.startsWith('/api/') && path !== '/api') return { status: 404, body: { error: 'Not found', code: 'not_found', fallback: 'pgn' } };
  if (method !== 'GET') return { status: 405, body: { error: 'Only GET is supported.', code: 'bad_request', fallback: 'pgn' } };
  if (path === '/api/health') return { status: 200, body: { ok: true } };
  const route = matchChesscomRoute(url);
  if (route) return deps.chesscom(route.type, route.id);
  if (path.startsWith('/api/chesscom/game')) return apiError('bad_request', 'Expected /api/chesscom/game/live|daily/<digits>.', 'pgn');
  return { status: 404, body: { error: 'Not found', code: 'not_found', fallback: 'pgn' } };
}

/** Node request listener for http.createServer. Never throws. */
export function createHttpHandler(deps: HttpDeps): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    const method = req.method ?? 'GET';
    const url = req.url ?? '/';
    const send = (reply: ApiReply) => {
      const empty = reply.status === 204 || reply.status === 304;
      const out = reply.raw ? Buffer.from(reply.raw) : empty ? Buffer.alloc(0) : Buffer.from(JSON.stringify(reply.body));
      res.writeHead(reply.status, {
        ...(empty ? {} : { 'Content-Type': reply.raw ? 'application/octet-stream' : 'application/json; charset=utf-8' }),
        'Content-Length': out.byteLength,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...(reply.status === 405 && !reply.headers ? { Allow: 'GET' } : {}),
        ...reply.headers,
      });
      res.end(out);
    };
    const header = (name: string) => {
      const v = req.headers?.[name];
      return Array.isArray(v) ? v[0] : v;
    };
    const sync = matchSync(url);
    const meta: ApiMeta = sync
      ? {
          ifMatch: header('if-match'),
          ifNoneMatch: header('if-none-match'),
          // Vercel puts the visitor's address in these; the socket is the fallback.
          ip: header('x-real-ip') || header('x-forwarded-for')?.split(',')[0].trim() || req.socket?.remoteAddress,
        }
      : {};
    const run = (body?: Uint8Array) =>
      void handleApi(method, url, deps, body, meta)
        .catch((): ApiReply => ({ status: 500, body: { error: 'Server error', code: 'upstream', fallback: 'pgn' } }))
        .then(send);
    if (method === 'PUT' && sync?.id && deps.sync && validSyncId(sync.id)) return readSync();
    const store = deps.transfers;
    if (method !== 'PUT' || transferPath(url, deps) === null || !store) return run();
    // Check the declared size before reading anything, and hold room for it while it arrives, so parallel uploads
    // cannot take more memory than the store's cap (this process also runs every battle).
    const declared = Number(req.headers['content-length']);
    const refuse = (status: number, code: string) => {
      // Answer, then drop the rest of the upload once the answer is out.
      res.once('finish', () => req.destroy());
      send({ status, body: { error: code, code }, headers: { ...CORS, Connection: 'close' } });
    };
    if (!Number.isInteger(declared) || declared <= 0) return refuse(411, 'length_required');
    if (declared > TRANSFER_MAX_BYTES) return refuse(413, 'too_large');
    if (!store.reserve(declared)) return refuse(503, 'full');
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const finish = () => {
      if (done) return false;
      done = true;
      store.release(declared);
      return true;
    };
    req.on('data', (chunk: Buffer) => {
      if (done) return;
      size += chunk.byteLength;
      if (size > declared) {
        finish();
        refuse(400, 'bad_length');
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (finish()) run(Buffer.concat(chunks));
    });
    req.on('error', finish);
    req.on('close', finish);

    /** The same size checks for an upload of synced progress: nothing is read before its declared size is accepted. */
    function readSync(): void {
      const declared = Number(req.headers['content-length']);
      const refuse = (status: number, code: string) => {
        res.once('finish', () => req.destroy());
        send(syncError(status, code, { Connection: 'close' }));
      };
      if (!Number.isInteger(declared) || declared <= 0) return refuse(411, 'length_required');
      if (declared > SYNC_MAX_BYTES) return refuse(413, 'too_large');
      const parts: Buffer[] = [];
      let read = 0;
      let over = false;
      req.on('data', (chunk: Buffer) => {
        if (over) return;
        read += chunk.byteLength;
        if (read > declared) {
          over = true;
          refuse(400, 'bad_length');
          return;
        }
        parts.push(chunk);
      });
      req.on('end', () => {
        if (!over) run(Buffer.concat(parts));
      });
    }
  };
}
