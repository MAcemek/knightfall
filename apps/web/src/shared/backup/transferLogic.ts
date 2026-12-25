import { BATTLE_CODE_ALPHABET, normalizeCode } from '@knightfall/core';

/**
 * Moving progress to another device (see packages/core/src/transfer.ts). The code is the only secret. One slow
 * derivation (PBKDF2) of it gives both the id the server stores under and the encryption key, so the server can read
 * neither, and a copy of its memory cannot be used to test codes quickly.
 * Sealed format: [version 1][compression: 1 gzip, 0 none][12-byte IV][AES-GCM ciphertext].
 */

export const TRANSFER_CODE_LENGTH = 12;
const VERSION = 1;
const IV_BYTES = 12;
/** Slows down guessing a code from a copy of the server's memory; well under a second on a phone. */
const KEY_ITERATIONS = 150_000;
const enc = new TextEncoder();

const randomBytes = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));

/** 12 random characters (about 59 bits). */
export function newTransferCode(random: (n: number) => Uint8Array = randomBytes): string {
  return newCode(TRANSFER_CODE_LENGTH, random);
}

/** Random characters of the alphabet. Bytes past the last whole round of the alphabet are skipped, so no letter is favoured. */
export function newCode(length: number, random: (n: number) => Uint8Array = randomBytes): string {
  const n = BATTLE_CODE_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = '';
  while (out.length < length) {
    for (const b of random(length)) {
      if (b < limit && out.length < length) out += BATTLE_CODE_ALPHABET[b % n];
    }
  }
  return out;
}

/** A typed code, cleaned up (case, spaces, dashes); null unless it is 12 characters of the alphabet. */
export function parseTransferCode(raw: string): string | null {
  return parseCode(raw, TRANSFER_CODE_LENGTH);
}

export function parseCode(raw: string, length: number): string | null {
  const c = normalizeCode(raw);
  if (c.length !== length) return null;
  for (const ch of c) if (!BATTLE_CODE_ALPHABET.includes(ch)) return null;
  return c;
}

/** `ABCDEFGHJKMN` -> `ABCD-EFGH-JKMN`. */
export function formatTransferCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}

/** From the code: the id the server stores under (16 bytes as hex) and the AES-GCM key (32 bytes), from one derivation. */
export function transferSecrets(code: string): Promise<{ id: string; key: CryptoKey }> {
  return codeSecrets(code, 'knightfall-transfer');
}

/** The same derivation for any use of a code; a different salt gives unrelated ids and keys. */
export async function codeSecrets(code: string, salt: string): Promise<{ id: string; key: CryptoKey }> {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: KEY_ITERATIONS, hash: 'SHA-256' }, base, 48 * 8),
  );
  const id = Array.from(bits.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  const key = await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { id, key };
}

async function through(data: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream as TransformStream<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Compress (where the browser can) and encrypt a backup's JSON text. */
export async function sealProgress(text: string, key: CryptoKey): Promise<Uint8Array> {
  const gzip = typeof CompressionStream !== 'undefined';
  const plain = gzip ? await through(enc.encode(text), new CompressionStream('gzip')) : enc.encode(text);
  const iv = randomBytes(IV_BYTES);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plain as BufferSource));
  const out = new Uint8Array(2 + IV_BYTES + cipher.byteLength);
  out.set([VERSION, gzip ? 1 : 0]);
  out.set(iv, 2);
  out.set(cipher, 2 + IV_BYTES);
  return out;
}

/** The backup's JSON text. Throws 'wrong-code' when it cannot be decrypted, 'unsupported' when this browser cannot unzip it. */
export async function openProgress(sealed: Uint8Array, key: CryptoKey): Promise<string> {
  if (sealed.byteLength < 2 + IV_BYTES + 16 || sealed[0] !== VERSION) throw new Error('wrong-code');
  let plain: Uint8Array;
  try {
    const iv = sealed.slice(2, 2 + IV_BYTES);
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, sealed.slice(2 + IV_BYTES)));
  } catch {
    throw new Error('wrong-code');
  }
  if (sealed[1] === 1) {
    if (typeof DecompressionStream === 'undefined') throw new Error('unsupported');
    plain = await through(plain, new DecompressionStream('gzip'));
  }
  return new TextDecoder().decode(plain);
}
