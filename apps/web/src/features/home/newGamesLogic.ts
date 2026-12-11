import type { StoredGame } from '../../shared/db.ts';
import { sideOf } from '../../shared/importers/mappers.ts';
import { opponentOf, outcomeFor, playedLabel, playerLabel, speedLabel, type Outcome } from '../analysis/import/importLogic.ts';

/** Pure parts of Home's "New games to review" card: what is new, when to look again, and the row text. */

/** Games asked for per user, and the pause between two looks (counted from the last try, failed or not). */
export const FETCH_MAX = 10;
export const FETCH_EVERY_MS = 3 * 60 * 60 * 1000;
export const DISMISSED_CAP = 200;
export const MAX_ROWS = 3;

/** The last look at one site: who it was for, when, and the games found (kept so the card shows at once next time). */
export interface Feed {
  user: string;
  at: number;
  games: StoredGame[];
}

export function feedIsDue(feed: Feed | null, user: string, now: number): boolean {
  if (!feed || feed.user.toLowerCase() !== user.trim().toLowerCase()) return true;
  return feed.at > now || now - feed.at >= FETCH_EVERY_MS;
}

function isGame(x: unknown): x is StoredGame {
  if (typeof x !== 'object' || x === null) return false;
  const g = x as Record<string, unknown>;
  const player = (p: unknown) => typeof p === 'object' && p !== null && typeof (p as { name?: unknown }).name === 'string';
  return typeof g.key === 'string' && typeof g.pgn === 'string' && (g.source === 'lichess' || g.source === 'chesscom') && player(g.white) && player(g.black) && typeof g.result === 'string' && typeof g.playedAt === 'number' && typeof g.importedAt === 'number' && typeof g.plies === 'number';
}

export function parseFeed(raw: string | null): Feed | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { user?: unknown; at?: unknown; games?: unknown };
    if (typeof v.user !== 'string' || typeof v.at !== 'number' || !Array.isArray(v.games)) return null;
    return { user: v.user, at: v.at, games: v.games.filter(isGame) };
  } catch {
    return null;
  }
}

export function parseDismissed(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Dismissed ids with `keys` added (once each); only the newest DISMISSED_CAP are kept. */
export function addDismissed(list: readonly string[], keys: readonly string[]): string[] {
  const out = [...list];
  for (const k of keys) if (!out.includes(k)) out.push(k);
  return out.slice(-DISMISSED_CAP);
}

/** New games over all feeds, newest first: not stored yet, not dismissed, each game once. */
export function pickNew(feeds: readonly Feed[], storedKeys: ReadonlySet<string>, dismissed: readonly string[]): StoredGame[] {
  const hidden = new Set(dismissed);
  const seen = new Set<string>();
  const out: StoredGame[] = [];
  for (const feed of feeds) {
    for (const g of feed.games) {
      if (storedKeys.has(g.key) || hidden.has(g.key) || seen.has(g.key)) continue;
      seen.add(g.key);
      out.push(g);
    }
  }
  return out.sort((a, b) => b.playedAt - a.playedAt);
}

export interface NewGameRow {
  key: string;
  opponent: string;
  outcome: Outcome;
  /** "Blitz · 180+0 · today". */
  meta: string;
}

export function rowFor(game: StoredGame, now: number): NewGameRow {
  const side = sideOf(game, game.importedFor);
  return {
    key: game.key,
    opponent: side ? playerLabel(opponentOf(game, side)) : `${game.white.name} vs ${game.black.name}`,
    outcome: outcomeFor(game, side),
    meta: [speedLabel(game), playedLabel(game.playedAt, now)].filter(Boolean).join(' · '),
  };
}

export function newGameRows(games: readonly StoredGame[], now: number): NewGameRow[] {
  return games.slice(0, MAX_ROWS).map((g) => rowFor(g, now));
}

export function headline(count: number): string {
  return `${count} new game${count === 1 ? '' : 's'}`;
}
