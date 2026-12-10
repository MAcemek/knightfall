import { describe, expect, it } from 'vitest';
import { TRANSFER_MAX_BYTES, TRANSFER_TTL_MS } from '@knightfall/core';
import { TransferStore } from './transfer.ts';

const ID = 'a'.repeat(32);
const ID2 = 'b'.repeat(32);
const bytes = (n: number) => new Uint8Array(n).fill(7);

function store(maxTotalBytes = 1000) {
  let t = 0;
  const s = new TransferStore({ now: () => t, maxTotalBytes });
  return { s, tick: (ms: number) => (t += ms) };
}

describe('TransferStore', () => {
  it('gives the data back until the receiver says it is restored (a cancelled or broken download can try again)', () => {
    const { s } = store();
    expect(s.put(ID, bytes(10))).toBe('ok');
    expect(s.get(ID)).toEqual(bytes(10));
    expect(s.get(ID)).toEqual(bytes(10));
    s.delete(ID);
    expect(s.get(ID)).toBeNull();
    expect(s.totalBytes).toBe(0);
  });

  it('counts uploads still arriving toward the memory cap', () => {
    const { s } = store(100);
    expect(s.reserve(60)).toBe(true);
    expect(s.reserve(60)).toBe(false);
    s.release(60);
    expect(s.put(ID, bytes(60))).toBe('ok');
    expect(s.reserve(60)).toBe(false);
    expect(s.reserve(40)).toBe(true);
  });

  it(`forgets it after ${TRANSFER_TTL_MS / 60000} minutes`, () => {
    const { s, tick } = store();
    s.put(ID, bytes(10));
    tick(TRANSFER_TTL_MS);
    expect(s.get(ID)).toBeNull();
    expect(s.totalBytes).toBe(0);
  });

  it('refuses a bad id, an id already in use, empty or oversized data, and more than it can hold', () => {
    const { s, tick } = store(100);
    expect(s.put('not-an-id', bytes(10))).toBe('bad-id');
    expect(s.put(ID.toUpperCase(), bytes(10))).toBe('bad-id');
    expect(s.put(ID, bytes(0))).toBe('too-large');
    expect(s.put(ID, bytes(TRANSFER_MAX_BYTES + 1))).toBe('too-large');
    expect(s.put(ID, bytes(60))).toBe('ok');
    expect(s.put(ID, bytes(10))).toBe('exists');
    expect(s.put(ID2, bytes(60))).toBe('full');
    // Room again once the first one expires.
    tick(TRANSFER_TTL_MS);
    expect(s.put(ID2, bytes(60))).toBe('ok');
  });
});
