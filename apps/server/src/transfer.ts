import { TRANSFER_ID_PATTERN, TRANSFER_MAX_BYTES, TRANSFER_TTL_MS } from '@knightfall/core';

/**
 * In-memory store for progress moving between devices. The data is encrypted on the sending device and the id is a
 * derived from the code, so nothing here can be read. An entry can be fetched until the receiver deletes it after a
 * successful restore (a cancelled or broken download can try again), and is forgotten after TRANSFER_TTL_MS anyway;
 * a redeploy or restart forgets everything (the sender just sends again).
 */
export type PutResult = 'ok' | 'bad-id' | 'exists' | 'too-large' | 'full';

export class TransferStore {
  private readonly entries = new Map<string, { data: Uint8Array; expires: number }>();
  private readonly now: () => number;
  private readonly maxTotalBytes: number;
  totalBytes = 0;
  /** Bytes of uploads still arriving: they count toward the cap before they are stored. */
  private reserved = 0;

  /** maxTotalBytes keeps a free-tier server (512 MB) from running out of memory. */
  constructor(opts: { now?: () => number; maxTotalBytes?: number } = {}) {
    this.now = opts.now ?? Date.now;
    this.maxTotalBytes = opts.maxTotalBytes ?? 150 * 1024 * 1024;
  }

  put(id: string, data: Uint8Array): PutResult {
    this.sweep();
    if (!TRANSFER_ID_PATTERN.test(id)) return 'bad-id';
    if (data.byteLength === 0 || data.byteLength > TRANSFER_MAX_BYTES) return 'too-large';
    if (this.entries.has(id)) return 'exists';
    if (this.totalBytes + this.reserved + data.byteLength > this.maxTotalBytes) return 'full';
    this.entries.set(id, { data, expires: this.now() + TRANSFER_TTL_MS });
    this.totalBytes += data.byteLength;
    return 'ok';
  }

  /** The data for `id`; null when unknown or expired. */
  get(id: string): Uint8Array | null {
    this.sweep();
    return this.entries.get(id)?.data ?? null;
  }

  /** The receiver restored it: forget it now. */
  delete(id: string): void {
    this.remove(id);
  }

  /** Make room for an upload of `bytes` before reading it. False when it would not fit; then nothing is reserved. */
  reserve(bytes: number): boolean {
    this.sweep();
    if (this.totalBytes + this.reserved + bytes > this.maxTotalBytes) return false;
    this.reserved += bytes;
    return true;
  }

  release(bytes: number): void {
    this.reserved = Math.max(0, this.reserved - bytes);
  }

  private sweep(): void {
    const now = this.now();
    for (const [id, e] of this.entries) if (e.expires <= now) this.remove(id);
  }

  private remove(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    this.entries.delete(id);
    this.totalBytes -= e.data.byteLength;
  }
}
