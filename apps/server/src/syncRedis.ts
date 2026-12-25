import { createHash, randomUUID } from 'node:crypto';
import { SYNC_GONE_TTL_S, SYNC_TTL_S, validSyncSize, type SyncCondition, type SyncGet, type SyncPut, type SyncStore } from './sync.ts';

/**
 * Synced progress in an Upstash Redis database, over its REST API. The database may be shared with another project:
 * every key starts with PREFIX, every command is one of the scripts below, and nothing here lists, scans, flushes or
 * configures the database. The limits are our own, set well under the free plan so the other project keeps its room.
 */

export const PREFIX = 'knightfall:sync:';

export const LIMITS = {
  /** Stored bytes (base64) above which no new copy is accepted. */
  storageBytes: 100 * 1024 * 1024,
  commandsPerMonth: 200_000,
  trafficBytesPerMonth: 4 * 1024 * 1024 * 1024,
  uploadsPerIpPerHour: 120,
  newPerIpPerDay: 40,
  newPerDay: 500,
};

/** An upper estimate of the Redis commands one script runs, counted against the month. */
const COST = { get: 8, put: 25, delete: 10 };

const MONTH_TTL_S = 40 * 24 * 60 * 60;

/*
 * Each script is one atomic step. All keys arrive in KEYS. Redis turns a missing value into `false` in Lua, hence
 * the `or '0'`.
 */

// KEYS copy, gone, index, cmds, traffic. ARGV id, etag, now, ttl, cost, cmdLimit, trafficLimit, monthTtl.
export const GET_SCRIPT = `
local used = redis.call('INCRBY', KEYS[4], ARGV[5])
redis.call('EXPIRE', KEYS[4], ARGV[8])
if used > tonumber(ARGV[6]) then return {'full'} end
local etag = redis.call('HGET', KEYS[1], 'etag')
if not etag then
  if redis.call('EXISTS', KEYS[2]) == 1 then return {'deleted'} end
  return {'missing'}
end
redis.call('EXPIRE', KEYS[1], ARGV[4])
redis.call('ZADD', KEYS[3], tonumber(ARGV[3]) + tonumber(ARGV[4]), ARGV[1])
if etag == ARGV[2] then return {'unchanged'} end
local traffic = redis.call('INCRBY', KEYS[5], redis.call('HSTRLEN', KEYS[1], 'data'))
redis.call('EXPIRE', KEYS[5], ARGV[8])
if traffic > tonumber(ARGV[7]) then return {'full'} end
return {'ok', etag, redis.call('HGET', KEYS[1], 'data')}
`;

// KEYS copy, gone, index, sizes, total, cmds, traffic, rateUp, rateNewIp, rateNewAll.
// ARGV id, data, newEtag, mode, ifMatch, now, ttl, cost, cmdLimit, trafficLimit, storageLimit, upLimit, newIpLimit,
// newAllLimit, monthTtl.
export const PUT_SCRIPT = `
local used = redis.call('INCRBY', KEYS[6], ARGV[8])
redis.call('EXPIRE', KEYS[6], ARGV[15])
if used > tonumber(ARGV[9]) then return {'full'} end
local expired = redis.call('ZRANGEBYSCORE', KEYS[3], '-inf', ARGV[6], 'LIMIT', 0, 50)
for _, old in ipairs(expired) do
  local n = tonumber(redis.call('HGET', KEYS[4], old) or '0')
  redis.call('DECRBY', KEYS[5], n)
  redis.call('HDEL', KEYS[4], old)
  redis.call('ZREM', KEYS[3], old)
end
if redis.call('EXISTS', KEYS[2]) == 1 then return {'deleted'} end
local size = string.len(ARGV[2])
local traffic = redis.call('INCRBY', KEYS[7], size)
redis.call('EXPIRE', KEYS[7], ARGV[15])
if traffic > tonumber(ARGV[10]) then return {'full'} end
local uploads = redis.call('INCR', KEYS[8])
if uploads == 1 then redis.call('EXPIRE', KEYS[8], 3600) end
if uploads > tonumber(ARGV[12]) then return {'busy'} end
local etag = redis.call('HGET', KEYS[1], 'etag')
if ARGV[4] == 'create' then
  if etag then return {'conflict'} end
elseif etag ~= ARGV[5] then
  return {'conflict'}
end
local before = tonumber(redis.call('HGET', KEYS[4], ARGV[1]) or '0')
if not etag then
  local total = tonumber(redis.call('GET', KEYS[5]) or '0')
  if total - before + size > tonumber(ARGV[11]) then return {'full'} end
  if tonumber(redis.call('GET', KEYS[9]) or '0') >= tonumber(ARGV[13]) then return {'busy'} end
  if tonumber(redis.call('GET', KEYS[10]) or '0') >= tonumber(ARGV[14]) then return {'full'} end
  redis.call('INCR', KEYS[9])
  redis.call('EXPIRE', KEYS[9], 86400)
  redis.call('INCR', KEYS[10])
  redis.call('EXPIRE', KEYS[10], 86400)
end
redis.call('HSET', KEYS[1], 'etag', ARGV[3], 'data', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[7])
redis.call('ZADD', KEYS[3], tonumber(ARGV[6]) + tonumber(ARGV[7]), ARGV[1])
redis.call('HSET', KEYS[4], ARGV[1], size)
redis.call('INCRBY', KEYS[5], size - before)
if etag then return {'ok', '0'} end
return {'ok', '1'}
`;

// KEYS copy, gone, index, sizes, total, cmds. ARGV id, goneTtl, cost, monthTtl.
// Never refused: deleting frees room, and a player must always be able to remove their copy.
export const DELETE_SCRIPT = `
redis.call('INCRBY', KEYS[6], ARGV[3])
redis.call('EXPIRE', KEYS[6], ARGV[4])
if redis.call('EXISTS', KEYS[1]) == 1 then redis.call('SET', KEYS[2], '1', 'EX', ARGV[2]) end
redis.call('DEL', KEYS[1])
local before = tonumber(redis.call('HGET', KEYS[4], ARGV[1]) or '0')
redis.call('DECRBY', KEYS[5], before)
redis.call('HDEL', KEYS[4], ARGV[1])
redis.call('ZREM', KEYS[3], ARGV[1])
return {'ok'}
`;

export interface RedisOptions {
  url: string;
  token: string;
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
  now?: () => number;
}

export function createRedisSyncStore(opts: RedisOptions): SyncStore {
  const now = opts.now ?? Date.now;
  const seconds = () => Math.floor(now() / 1000);
  const iso = () => new Date(now()).toISOString();
  const month = () => iso().slice(0, 7);
  const day = () => iso().slice(0, 10);
  const hour = () => iso().slice(0, 13);
  const key = (name: string) => PREFIX + name;
  // Addresses are only ever stored hashed with the token, and the counters they name expire.
  const hashIp = (ip: string) => createHash('sha256').update(`${opts.token}|${ip}`).digest('hex').slice(0, 32);

  async function run(script: string, keys: string[], args: (string | number)[]): Promise<string[]> {
    const res = await opts.fetch(opts.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opts.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['EVAL', script, String(keys.length), ...keys, ...args.map(String)]),
    });
    const body = (await res.json()) as { result?: unknown; error?: unknown };
    // The message stays out of the error: it can repeat the command, and the command holds the id.
    if (!res.ok || body.error !== undefined || !Array.isArray(body.result)) throw new Error(`Redis request failed (${res.status})`);
    return body.result.map(String);
  }

  return {
    async get(id, etag): Promise<SyncGet> {
      const [kind, tag, data] = await run(
        GET_SCRIPT,
        [key(`copy:${id}`), key(`gone:${id}`), key('index'), key(`cmds:${month()}`), key(`traffic:${month()}`)],
        [id, etag ?? '', seconds(), SYNC_TTL_S, COST.get, LIMITS.commandsPerMonth, LIMITS.trafficBytesPerMonth, MONTH_TTL_S],
      );
      if (kind === 'ok') return { kind, etag: tag, data: Buffer.from(data, 'base64') };
      if (kind === 'unchanged' || kind === 'missing' || kind === 'deleted' || kind === 'busy' || kind === 'full') return { kind };
      throw new Error('Unexpected Redis reply');
    },

    async put(id, data, condition: SyncCondition, ip): Promise<SyncPut> {
      if (!validSyncSize(data.byteLength)) return { kind: 'too-large' };
      const etag = randomUUID();
      const who = hashIp(ip);
      const [kind, created] = await run(
        PUT_SCRIPT,
        [
          key(`copy:${id}`), key(`gone:${id}`), key('index'), key('sizes'), key('total'), key(`cmds:${month()}`), key(`traffic:${month()}`),
          key(`rate:up:${who}:${hour()}`), key(`rate:new:${who}:${day()}`), key(`rate:newall:${day()}`),
        ],
        [
          id, Buffer.from(data).toString('base64'), etag, 'create' in condition ? 'create' : 'match', 'create' in condition ? '' : condition.ifMatch,
          seconds(), SYNC_TTL_S, COST.put, LIMITS.commandsPerMonth, LIMITS.trafficBytesPerMonth, LIMITS.storageBytes,
          LIMITS.uploadsPerIpPerHour, LIMITS.newPerIpPerDay, LIMITS.newPerDay, MONTH_TTL_S,
        ],
      );
      if (kind === 'ok') return { kind, etag, created: created === '1' };
      if (kind === 'conflict' || kind === 'deleted' || kind === 'busy' || kind === 'full') return { kind };
      throw new Error('Unexpected Redis reply');
    },

    async delete(id) {
      await run(
        DELETE_SCRIPT,
        [key(`copy:${id}`), key(`gone:${id}`), key('index'), key('sizes'), key('total'), key(`cmds:${month()}`)],
        [id, SYNC_GONE_TTL_S, COST.delete, MONTH_TTL_S],
      );
      return 'ok';
    },
  };
}

/** The store for this environment's database, or null when none is configured. */
export function syncStoreFromEnv(env: Record<string, string | undefined>, fetch: RedisOptions['fetch']): SyncStore | null {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? createRedisSyncStore({ url, token, fetch }) : null;
}
