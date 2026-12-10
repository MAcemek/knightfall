import { describe, expect, it } from 'vitest';
import { BATTLE_CODE_ALPHABET, TRANSFER_ID_PATTERN } from '@knightfall/core';
import { formatTransferCode, newTransferCode, openProgress, parseTransferCode, sealProgress, transferSecrets } from './transferLogic.ts';

describe('transfer codes', () => {
  it('are 12 characters from the friend-code alphabet (no 0/O, 1/I/L), shown in groups of four', () => {
    for (let i = 0; i < 50; i++) {
      const c = newTransferCode();
      expect(c).toHaveLength(12);
      for (const ch of c) expect(BATTLE_CODE_ALPHABET).toContain(ch);
    }
    expect(formatTransferCode('ABCDEFGHJKMN')).toBe('ABCD-EFGH-JKMN');
  });

  it('uses every letter evenly enough: random bytes past the last full alphabet round are skipped', () => {
    // 248 = 31 * 8: bytes 248..255 would favour the first letters, so they are thrown away.
    const bytes = [255, 248, 0, 30, 31, 247, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    let i = 0;
    const c = newTransferCode((n) => Uint8Array.from({ length: n }, () => bytes[i++ % bytes.length]));
    expect(c[0]).toBe(BATTLE_CODE_ALPHABET[0]);
    expect(c[1]).toBe(BATTLE_CODE_ALPHABET[30]);
    expect(c[2]).toBe(BATTLE_CODE_ALPHABET[0]);
  });

  it('reads a typed code however it is spaced or cased, and refuses anything else', () => {
    expect(parseTransferCode(' abcd-efgh jkmn ')).toBe('ABCDEFGHJKMN');
    expect(parseTransferCode('ABCD-EFGH-JKM')).toBeNull();
    expect(parseTransferCode('ABCD-EFGH-JKMO')).toBeNull();
    expect(parseTransferCode('7QX-K4M')).toBeNull();
  });

  it('gives the server an id it cannot turn back into the code, the same on both devices', async () => {
    const { id } = await transferSecrets('ABCDEFGHJKMN');
    expect(id).toMatch(TRANSFER_ID_PATTERN);
    expect((await transferSecrets('ABCDEFGHJKMN')).id).toBe(id);
    expect((await transferSecrets('ABCDEFGHJKMP')).id).not.toBe(id);
    // Not a fast hash of the code: the id comes out of the same slow derivation as the key.
    const fast = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('knightfall-transfer-id|ABCDEFGHJKMN')));
    expect(id).not.toBe(Array.from(fast.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join(''));
  });
});

describe('sealing progress', () => {
  const text = JSON.stringify({ format: 'knightfall-backup', rows: Array.from({ length: 500 }, (_, i) => ({ id: i, fen: '8/8/8/8/8/8/8/8 w - - 0 1' })) });

  it('round-trips, compressed, and unreadable without the code', async () => {
    const { key } = await transferSecrets('ABCDEFGHJKMN');
    const sealed = await sealProgress(text, key);
    expect(sealed.byteLength).toBeLessThan(text.length / 4);
    expect(new TextDecoder().decode(sealed)).not.toContain('knightfall-backup');
    expect(await openProgress(sealed, key)).toBe(text);
    await expect(openProgress(sealed, (await transferSecrets('ABCDEFGHJKMP')).key)).rejects.toThrow('wrong-code');
  });

  it('two sends of the same progress never look alike (fresh random IV)', async () => {
    const { key } = await transferSecrets('ABCDEFGHJKMN');
    const a = await sealProgress('same', key);
    const b = await sealProgress('same', key);
    expect(a).not.toEqual(b);
  });

  it('refuses data it does not understand', async () => {
    await expect(openProgress(new Uint8Array([9, 1, 2, 3]), (await transferSecrets('ABCDEFGHJKMN')).key)).rejects.toThrow('wrong-code');
  });
});
