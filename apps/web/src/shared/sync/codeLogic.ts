import { codeSecrets, formatTransferCode, newCode, parseCode } from '../backup/transferLogic.ts';

/** The sync code: the only secret. Longer than a transfer code because it is kept for good (about 79 bits). */

export const SYNC_CODE_LENGTH = 16;

export const newSyncCode = (random?: (n: number) => Uint8Array): string => newCode(SYNC_CODE_LENGTH, random);

export const parseSyncCode = (raw: string): string | null => parseCode(raw, SYNC_CODE_LENGTH);

/** `ABCDEFGHJKMNPQRS` -> `ABCD-EFGH-JKMN-PQRS`. */
export const formatSyncCode = (code: string): string => formatTransferCode(code);

const cache = new Map<string, ReturnType<typeof codeSecrets>>();

/** The id the server stores under and the encryption key. The derivation is slow on purpose, so it is kept. */
export function syncSecrets(code: string): ReturnType<typeof codeSecrets> {
  let out = cache.get(code);
  if (!out) {
    out = codeSecrets(code, 'knightfall-sync');
    out.catch(() => cache.delete(code));
    cache.set(code, out);
  }
  return out;
}
