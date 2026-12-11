import { describe, expect, it } from 'vitest';
import type { StoredGame } from '../../shared/db.ts';
import { DISMISSED_CAP, FETCH_EVERY_MS, addDismissed, feedIsDue, headline, newGameRows, parseDismissed, parseFeed, pickNew, rowFor, type Feed } from './newGamesLogic.ts';

const NOW = Date.UTC(2026, 5, 10, 12, 0, 0);
const HOUR = 3_600_000;

function game(id: string, over: Partial<StoredGame> = {}): StoredGame {
  return {
    key: `li-${id}`,
    source: 'lichess',
    pgn: '1. e4 e5 *',
    white: { name: 'Me', rating: 1500 },
    black: { name: 'Rival', rating: 1480 },
    result: '1-0',
    playedAt: NOW - HOUR,
    importedAt: NOW,
    plies: 40,
    speed: 'blitz',
    timeControl: '180+0',
    importedFor: 'me',
    ...over,
  };
}

describe('feedIsDue (the 3 hour rule)', () => {
  const feed: Feed = { user: 'Me', at: NOW, games: [] };
  it('is due with no earlier fetch', () => {
    expect(feedIsDue(null, 'Me', NOW)).toBe(true);
  });
  it('waits three hours after the last try', () => {
    expect(feedIsDue(feed, 'me', NOW + FETCH_EVERY_MS - 1)).toBe(false);
    expect(feedIsDue(feed, 'me', NOW + FETCH_EVERY_MS)).toBe(true);
  });
  it('is due at once for a different username', () => {
    expect(feedIsDue(feed, 'Other', NOW + 1)).toBe(true);
  });
  it('is due when the stored time is in the future (clock changed)', () => {
    expect(feedIsDue(feed, 'Me', NOW - HOUR)).toBe(true);
  });
});

describe('parseFeed / parseDismissed', () => {
  it('round-trips a feed and drops garbage', () => {
    const feed: Feed = { user: 'Me', at: NOW, games: [game('a')] };
    expect(parseFeed(JSON.stringify(feed))).toEqual(feed);
    expect(parseFeed(null)).toBeNull();
    expect(parseFeed('not json')).toBeNull();
    expect(parseFeed(JSON.stringify({ user: 'Me', at: 'x', games: [] }))).toBeNull();
  });
  it('skips cached games that are not games', () => {
    const raw = JSON.stringify({ user: 'Me', at: NOW, games: [game('a'), { key: 'x' }, null, 5] });
    expect(parseFeed(raw)?.games.map((g) => g.key)).toEqual(['li-a']);
  });
  it('reads a list of dismissed ids', () => {
    expect(parseDismissed('["a","b",3]')).toEqual(['a', 'b']);
    expect(parseDismissed(null)).toEqual([]);
    expect(parseDismissed('{}')).toEqual([]);
  });
});

describe('pickNew', () => {
  it('drops stored and dismissed games and merges both sites newest first', () => {
    const feeds = [
      { user: 'me', at: NOW, games: [game('a', { playedAt: NOW - 3 * HOUR }), game('b', { playedAt: NOW - 2 * HOUR }), game('c')] },
      { user: 'me', at: NOW, games: [game('d', { key: 'cc-live-1', source: 'chesscom', playedAt: NOW - 30 * 60_000 })] },
    ];
    const out = pickNew(feeds, new Set(['li-a']), ['li-c']);
    expect(out.map((g) => g.key)).toEqual(['cc-live-1', 'li-b']);
  });
  it('lists a game once even if both feeds carry it', () => {
    const g = game('a');
    expect(pickNew([{ user: 'me', at: NOW, games: [g] }, { user: 'me', at: NOW, games: [g] }], new Set(), [])).toHaveLength(1);
  });
});

describe('addDismissed', () => {
  it('adds new ids once and keeps the newest 200', () => {
    expect(addDismissed(['a'], ['a', 'b'])).toEqual(['a', 'b']);
    const many = Array.from({ length: DISMISSED_CAP }, (_, i) => `k${i}`);
    const out = addDismissed(many, ['fresh']);
    expect(out).toHaveLength(DISMISSED_CAP);
    expect(out[out.length - 1]).toBe('fresh');
    expect(out).not.toContain('k0');
  });
});

describe('rows', () => {
  it('shows the opponent, the result for the player, the time control and how long ago', () => {
    const row = rowFor(game('a'), NOW);
    expect(row).toMatchObject({ key: 'li-a', opponent: 'Rival (1480)', outcome: 'win' });
    expect(row.meta).toBe('Blitz · 180+0 · today');
  });
  it('reads the result from Black\'s side', () => {
    const row = rowFor(game('a', { white: { name: 'Rival' }, black: { name: 'Me' }, result: '1-0' }), NOW);
    expect(row).toMatchObject({ opponent: 'Rival', outcome: 'loss' });
  });
  it('falls back to both names when the side is unknown', () => {
    const row = rowFor(game('a', { importedFor: undefined }), NOW);
    expect(row.opponent).toBe('Me vs Rival');
    expect(row.outcome).toBe('unknown');
  });
  it('gives at most three rows', () => {
    expect(newGameRows([game('a'), game('b'), game('c'), game('d')], NOW)).toHaveLength(3);
  });
  it('words the headline', () => {
    expect(headline(1)).toBe('1 new game');
    expect(headline(7)).toBe('7 new games');
  });
});
