import { randomUUID } from 'node:crypto';
import { SYNC_ID_PATTERN, SYNC_MAX_BYTES } from '@knightfall/core';

/**
 * Where synced progress is kept. The data is encrypted on the player's device and the id is derived from the code,
 * so nothing here can be read. On the deployed site this is Redis (syncRedis.ts); the memory store below is for local
 * development and tests.
 */

/** A copy nobody has read or written for this long is forgotten. */
export const SYNC_TTL_S = 180 * 24 * 60 * 60;
/** How long "this copy was deleted" is remembered, so other devices turn sync off instead of sending it again. */
export const SYNC_GONE_TTL_S = 30 * 24 * 60 * 60;

export type SyncGet =
  | { kind: 'ok'; data: Uint8Array; etag: string }
  | { kind: 'unchanged' | 'missing' | 'deleted' | 'busy' | 'full' };

export type SyncPut = { kind: 'ok'; etag: string; created: boolean } | { kind: 'conflict' | 'deleted' | 'busy' | 'full' | 'too-large' };

/** Write only over the version the device has seen, or only where there is nothing. */
export type SyncCondition = { ifMatch: string } | { create: true };

export interface SyncStore {
  get(id: string, etag?: string | null): Promise<SyncGet>;
  put(id: string, data: Uint8Array, condition: SyncCondition, ip: string): Promise<SyncPut>;
  delete(id: string): Promise<'ok'>;
}

export const validSyncId = (id: string): boolean => SYNC_ID_PATTERN.test(id);
export const validSyncSize = (bytes: number): boolean => bytes > 0 && bytes <= SYNC_MAX_BYTES;

export class MemorySyncStore implements SyncStore {
  private readonly copies = new Map<string, { data: Uint8Array; etag: string; expires: number }>();
  private readonly gone = new Map<string, number>();
  private readonly now: () => number;

  constructor(opts: { now?: () => number } = {}) {
    this.now = opts.now ?? Date.now;
  }

  private sweep(): void {
    const now = this.now();
    for (const [id, c] of this.copies) if (c.expires <= now) this.copies.delete(id);
    for (const [id, until] of this.gone) if (until <= now) this.gone.delete(id);
  }

  async get(id: string, etag?: string | null): Promise<SyncGet> {
    this.sweep();
    const copy = this.copies.get(id);
    if (!copy) return { kind: this.gone.has(id) ? 'deleted' : 'missing' };
    copy.expires = this.now() + SYNC_TTL_S * 1000;
    return copy.etag === etag ? { kind: 'unchanged' } : { kind: 'ok', data: copy.data, etag: copy.etag };
  }

  async put(id: string, data: Uint8Array, condition: SyncCondition): Promise<SyncPut> {
    this.sweep();
    if (!validSyncSize(data.byteLength)) return { kind: 'too-large' };
    if (this.gone.has(id)) return { kind: 'deleted' };
    const copy = this.copies.get(id);
    if ('create' in condition ? !!copy : copy?.etag !== condition.ifMatch) return { kind: 'conflict' };
    const etag = randomUUID();
    this.copies.set(id, { data, etag, expires: this.now() + SYNC_TTL_S * 1000 });
    return { kind: 'ok', etag, created: !copy };
  }

  async delete(id: string): Promise<'ok'> {
    this.sweep();
    if (this.copies.delete(id)) this.gone.set(id, this.now() + SYNC_GONE_TTL_S * 1000);
    return 'ok';
  }
}
