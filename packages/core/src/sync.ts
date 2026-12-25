/**
 * Keeping devices in step: each device encrypts its progress with a key made from a long-lived sync code and stores it
 * under an id also made from the code, so the server sees a hash and ciphertext only.
 */

/** A sync id: 32 lowercase hex characters (half of a SHA-256 based derivation of the code). */
export const SYNC_ID_PATTERN = /^[0-9a-f]{32}$/;
/** Largest sealed copy the server accepts. */
export const SYNC_MAX_BYTES = 2_000_000;
