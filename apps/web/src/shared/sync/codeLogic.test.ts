import { describe, expect, it } from 'vitest';
import { BATTLE_CODE_ALPHABET, SYNC_ID_PATTERN } from '@knightfall/core';
import { transferSecrets } from '../backup/transferLogic.ts';
import { formatSyncCode, newSyncCode, parseSyncCode, syncSecrets } from './codeLogic.ts';

describe('sync codes', () => {
  it('are 16 characters shown in groups of four, and read back however they are typed', () => {
    const code = newSyncCode();
    expect(code).toHaveLength(16);
    expect([...code].every((c) => BATTLE_CODE_ALPHABET.includes(c))).toBe(true);
    expect(formatSyncCode(code)).toMatch(/^.{4}-.{4}-.{4}-.{4}$/);
    expect(parseSyncCode(` ${formatSyncCode(code).toLowerCase()} `)).toBe(code);
    expect(parseSyncCode('ABCD-EFGH')).toBeNull();
    expect(parseSyncCode('0000-0000-0000-0000')).toBeNull();
  });

  it('gives an id the server accepts, unrelated to the transfer id of the same characters', async () => {
    const code = 'ABCDEFGHJKMNPQRS';
    const a = await syncSecrets(code);
    expect(a.id).toMatch(SYNC_ID_PATTERN);
    expect(a.id).not.toBe((await transferSecrets(code)).id);
    expect((await syncSecrets(code)).id).toBe(a.id);
  });
});
