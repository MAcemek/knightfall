/**
 * Moving progress to another device: the sending device encrypts its backup with a key made from a transfer code
 * and stores it on the battle server under an id also made from the code (the server never sees the code). The
 * receiving device types the code, fetches the data once and decrypts it.
 */

/** How long the server keeps a transfer. */
export const TRANSFER_TTL_MS = 15 * 60 * 1000;
/** Largest encrypted transfer the server accepts (a compressed backup is far smaller than the file). */
export const TRANSFER_MAX_BYTES = 25 * 1024 * 1024;
/** A transfer id: 32 lowercase hex characters (half of a SHA-256 of the code). */
export const TRANSFER_ID_PATTERN = /^[0-9a-f]{32}$/;
