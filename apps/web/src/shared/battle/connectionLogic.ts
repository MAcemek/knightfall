import type { PlayerInfo } from '@knightfall/core';

/** Pure rules for the app-wide battle socket (shared/battle/connection.ts). */

export type ConnStatus = 'connecting' | 'waking' | 'online' | 'offline' | 'outdated';

export const BACKOFF_MIN_MS = 1000;
export const BACKOFF_MAX_MS = 30_000;
/** An open socket that never answers `hello` with `welcome` within this long talks to a server without friend play. */
export const WELCOME_TIMEOUT_MS = 8000;

/** A ping the server has not answered within this long means the socket is dead, even if the browser calls it open. */
export const PING_ANSWER_LIMIT_MS = 10_000;
/** After the page comes back to the screen, the server must answer a ping within this long. */
export const WAKE_PROBE_MS = 5000;

/**
 * True when the last ping (sent at `pingSentAt`) is still unanswered after `limitMs`. iPhone Safari freezes a page
 * in the background and often reports its socket as open afterwards although the connection is gone; without this
 * check the app would wait forever, sending messages (moves, reactions) that never arrive. Measured from the ping,
 * not from the last message, so a background tab whose timers the browser slows down is not called dead.
 */
export function pingUnanswered(now: number, pingSentAt: number, lastHeardAt: number, limitMs: number): boolean {
  return pingSentAt > 0 && lastHeardAt < pingSentAt && now - pingSentAt > limitMs;
}

/** Reconnect delay after the previous one: doubles from 1 s up to 30 s. */
export function nextBackoff(prev: number): number {
  return Math.min(BACKOFF_MAX_MS, Math.max(BACKOFF_MIN_MS, prev * 2));
}

/**
 * Status after a failed connection attempt. A hosted free-tier server may be asleep, so failures inside the
 * wake window report 'waking'; past it (or with no wake window, e.g. local dev) the server is 'offline'.
 */
export function statusAfterFailure(wakeWindowMs: number, outageStart: number, now: number): 'waking' | 'offline' {
  return wakeWindowMs > 0 && now - outageStart < wakeWindowMs ? 'waking' : 'offline';
}

/** True when the name or rating differs from what the server last heard in `hello`. */
export function helloChanged(prev: PlayerInfo | null, next: PlayerInfo): boolean {
  return !prev || prev.name !== next.name || prev.rating !== next.rating;
}

/** True when the server announced `cap` in `welcome` (an older server announces nothing, so this is false). */
export function serverSupports(caps: readonly string[], cap: string): boolean {
  return caps.includes(cap);
}
