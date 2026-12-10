import type { IncomingMessage, ServerResponse } from 'node:http';
import { TRANSFER_MAX_BYTES } from '@knightfall/core';
import { apiError, type LookupResult } from './chesscom.ts';
import type { TransferStore } from './transfer.ts';

/** The server's small JSON API. Side-effect free: index.ts wires it to a real http.Server. */

export interface HttpDeps {
  chesscom: (type: string, id: string) => Promise<LookupResult>;
  /** Only the battle server has one: a Vercel function instance cannot keep data between requests. */
  transfers?: TransferStore;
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

const CHESSCOM_ROUTE = /^\/api\/chesscom\/game\/(live|daily)\/(\d{1,20})$/;

/** Parse "/api/chesscom/game/live/123" (query string ignored). Null when the path is anything else. */
export function matchChesscomRoute(url: string): { type: 'live' | 'daily'; id: string } | null {
  const path = url.split('?')[0].replace(/\/+$/, '');
  const m = CHESSCOM_ROUTE.exec(path);
  return m ? { type: m[1] as 'live' | 'daily', id: m[2] } : null;
}

/** Route one request. Pure apart from `deps`. */
export async function handleApi(method: string, url: string, deps: HttpDeps, body?: Uint8Array): Promise<ApiReply> {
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
      const out = reply.raw ? Buffer.from(reply.raw) : reply.status === 204 ? Buffer.alloc(0) : Buffer.from(JSON.stringify(reply.body));
      res.writeHead(reply.status, {
        ...(reply.status === 204 ? {} : { 'Content-Type': reply.raw ? 'application/octet-stream' : 'application/json; charset=utf-8' }),
        'Content-Length': out.byteLength,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...(reply.status === 405 && !reply.headers ? { Allow: 'GET' } : {}),
        ...reply.headers,
      });
      res.end(out);
    };
    const run = (body?: Uint8Array) =>
      void handleApi(method, url, deps, body)
        .catch((): ApiReply => ({ status: 500, body: { error: 'Server error', code: 'upstream', fallback: 'pgn' } }))
        .then(send);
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
  };
}
