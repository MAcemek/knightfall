import type { AnalysedMove, GameReport } from '@knightfall/core';
import { resolveSide, type KnownUsers } from '../../../shared/analysis/side.ts';
import { LESSON_INDEX } from '../../openings/lessons/lessonIndex.ts';
import { isDrillable, type OpeningData, type Side } from '../../openings/openingLogic.ts';
import { MIN_INSIGHT_GAMES, reviewHref, type InsightGameInfo, type InsightInput } from '../insights/insightsLogic.ts';

/** Pure aggregation for the Opening report page (no React, no IndexedDB). */

/** The part of a game counted as the opening: the first 12 full moves. */
export const OPENING_PLIES = 24;
export const SPOT_MIN_LOSS = 0.05;
export const SPOT_SINGLE_LOSS = 0.1;
export const MAX_SPOTS = 6;
export const MIN_HEADLINE_GAMES = 3;
export const MIN_REPORT_GAMES = MIN_INSIGHT_GAMES;

export interface LeaveStats {
  /** Games where the user played the first move off the known moves. */
  you: number;
  them: number;
  avgMove: number | null;
}

export interface OpeningSummaryRow {
  family: string;
  eco: string | null;
  side: Side;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** (wins + draws / 2) / decided games, 0..1; null when no game had a result. */
  score: number | null;
  lossPerGame: number;
  totalLoss: number;
  /** Mean win chance 0..100 of the user at the end of the opening. */
  standing: number;
  leave: LeaveStats;
}

export interface OpeningSpot {
  key: string;
  side: Side;
  family: string;
  fen: string;
  moveNumber: number;
  visits: number;
  misses: number;
  played: { san: string; count: number }[];
  best: string;
  avgLoss: number;
  totalLoss: number;
  href: string;
}

export interface OpeningReport {
  /** Games that went into the numbers. */
  games: number;
  unknownSide: number;
  outdated: number;
  /** Games that did not start from the normal position. */
  custom: number;
  rows: OpeningSummaryRow[];
  spots: OpeningSpot[];
}

/** The position without its move counters, so transpositions compare equal. */
const position = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
const START_POSITION = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

export function openingFamily(name: string): string {
  return name.split(name.includes(':') ? ':' : ',')[0]!.trim();
}

interface UsedGame {
  game: InsightGameInfo;
  report: GameReport;
  side: Side;
}

interface RowTally {
  family: string;
  side: Side;
  eco: string | null;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  loss: number;
  standing: number;
  you: number;
  them: number;
  leaveMoves: number;
}

interface SpotTally {
  side: Side;
  visits: Set<string>;
  /** In the order played, so the last one is the most recent. */
  misses: { family: string; gameKey: string; move: AnalysedMove }[];
}

export function buildOpeningReport(inputs: readonly InsightInput[], users: KnownUsers, currentVersion: number): OpeningReport {
  let unknownSide = 0;
  let outdated = 0;
  let custom = 0;
  const used: UsedGame[] = [];
  for (const { game, report } of inputs) {
    const side = resolveSide(game, users);
    if (!side) unknownSide++;
    else if (report.version !== currentVersion) outdated++;
    else if (position(report.startFen) !== START_POSITION) custom++;
    else if (report.moves.length) used.push({ game, report, side });
  }
  // Oldest first (then by key), so "the most recent miss" is simply the last one seen.
  used.sort((a, b) => a.game.playedAt - b.game.playedAt || a.game.key.localeCompare(b.game.key));

  const tallies = new Map<string, RowTally>();
  const spotTallies = new Map<string, SpotTally>();

  for (const { game, report, side } of used) {
    const family = openingFamily(report.opening?.name ?? game.opening?.name ?? 'Other openings');
    const id = `${side} ${family}`;
    const t = tallies.get(id) ?? { family, side, eco: null, games: 0, wins: 0, draws: 0, losses: 0, loss: 0, standing: 0, you: 0, them: 0, leaveMoves: 0 };
    tallies.set(id, t);
    t.games++;
    t.eco ??= report.opening?.eco ?? game.opening?.eco ?? null;
    if (game.result === '1/2-1/2') t.draws++;
    else if (game.result === '1-0' || game.result === '0-1') {
      if ((game.result === '1-0') === (side === 'w')) t.wins++;
      else t.losses++;
    }

    const early = report.moves.filter((m) => m.ply < OPENING_PLIES);
    const last = early[early.length - 1];
    if (last) t.standing += last.color === side ? last.winAfter : 100 - last.winAfter;

    // opening.ply counts the half-moves up to the last known position, so it indexes the first unknown move.
    const left = report.opening ? report.moves[report.opening.ply] : undefined;
    if (left) {
      if (left.color === side) t.you++;
      else t.them++;
      t.leaveMoves += left.moveNumber;
    }

    for (const m of early) {
      if (m.color !== side) continue;
      t.loss += m.epLoss;
      const key = `${side} ${position(m.fenBefore)}`;
      const s = spotTallies.get(key) ?? { side, visits: new Set<string>(), misses: [] };
      spotTallies.set(key, s);
      s.visits.add(game.key);
      if (m.class !== 'book' && m.epLoss >= SPOT_MIN_LOSS && m.best && m.best.uci !== m.uci) s.misses.push({ family, gameKey: game.key, move: m });
    }
  }

  const rows: OpeningSummaryRow[] = [...tallies.values()]
    .map((t) => {
      const decided = t.wins + t.draws + t.losses;
      const lefts = t.you + t.them;
      return {
        family: t.family, eco: t.eco, side: t.side, games: t.games, wins: t.wins, draws: t.draws, losses: t.losses,
        score: decided ? (t.wins + t.draws / 2) / decided : null,
        lossPerGame: t.loss / t.games,
        totalLoss: t.loss,
        standing: t.standing / t.games,
        leave: { you: t.you, them: t.them, avgMove: lefts ? Math.round((t.leaveMoves / lefts) * 10) / 10 : null },
      };
    })
    .sort((a, b) => b.totalLoss - a.totalLoss || b.games - a.games || a.family.localeCompare(b.family));

  const spots: OpeningSpot[] = [];
  for (const [key, s] of spotTallies) {
    const latest = s.misses[s.misses.length - 1];
    if (!latest || (s.misses.length < 2 && latest.move.epLoss < SPOT_SINGLE_LOSS)) continue;
    const counts = new Map<string, number>();
    for (const { move } of s.misses) counts.set(move.san, (counts.get(move.san) ?? 0) + 1);
    const totalLoss = s.misses.reduce((sum, x) => sum + x.move.epLoss, 0);
    spots.push({
      key,
      side: s.side,
      family: latest.family,
      fen: latest.move.fenBefore,
      moveNumber: latest.move.moveNumber,
      visits: s.visits.size,
      misses: s.misses.length,
      played: [...counts].map(([san, count]) => ({ san, count })).sort((a, b) => b.count - a.count || a.san.localeCompare(b.san)),
      best: latest.move.best!.san,
      avgLoss: totalLoss / s.misses.length,
      totalLoss,
      href: reviewHref(latest.gameKey, latest.move.ply),
    });
  }
  spots.sort((a, b) => b.totalLoss - a.totalLoss || b.misses - a.misses || a.key.localeCompare(b.key));

  return { games: used.length, unknownSide, outdated, custom, rows, spots };
}

export function topSpots(spots: readonly OpeningSpot[], side: Side): OpeningSpot[] {
  return spots.filter((s) => s.side === side).slice(0, MAX_SPOTS);
}

export function headline(rows: readonly OpeningSummaryRow[]): { costliest: OpeningSummaryRow | null; strongest: OpeningSummaryRow | null } {
  const enough = rows.filter((r) => r.games >= MIN_HEADLINE_GAMES);
  const costliest = enough.reduce<OpeningSummaryRow | null>((best, r) => (r.totalLoss > (best?.totalLoss ?? 0) ? r : best), null);
  const strongest = enough.reduce<OpeningSummaryRow | null>((best, r) => (!best || r.lossPerGame < best.lossPerGame ? r : best), null);
  return { costliest, strongest: strongest === costliest ? null : strongest };
}

/** The side to show: the one in the URL, else White, or Black when only Black has openings. */
export function shownSide(param: string | null, rows: readonly OpeningSummaryRow[]): Side {
  if (param === 'w' || param === 'b') return param;
  return !rows.some((r) => r.side === 'w') && rows.some((r) => r.side === 'b') ? 'b' : 'w';
}

export function points(x: number): string {
  return x.toFixed(2);
}

export function leaveText({ you, them, avgMove }: LeaveStats): string | null {
  const games = you + them;
  if (games === 0 || avgMove === null) return null;
  if (you === 0) return `Your ${games === 1 ? 'opponent' : 'opponents'} left the known moves first, around move ${Math.round(avgMove)}`;
  return `You leave known moves first in ${you} of ${games} ${games === 1 ? 'game' : 'games'}, around move ${Math.round(avgMove)}`;
}

export function standingText(standing: number): string {
  if (standing >= 55) return 'You usually come out better';
  if (standing <= 45) return 'You usually come out worse';
  return 'You usually come out level';
}

export function spotText({ misses, visits }: Pick<OpeningSpot, 'misses' | 'visits'>): string {
  return misses === 1 && visits === 1 ? 'Reached once' : `Went wrong ${misses} of the ${visits} times you reached it`;
}

/** "0.14 points each time" only makes sense when it happened more than once. */
export function costText({ misses, avgLoss }: Pick<OpeningSpot, 'misses' | 'avgLoss'>): string {
  return misses === 1 ? `Cost you about ${points(avgLoss)} points` : `Costs you about ${points(avgLoss)} points each time`;
}

/** What the app offers for practising this opening as this colour. */
export function practiceFor(family: string, side: Side, data: OpeningData | null): { lesson: { id: string; title: string } | null; drill: boolean } {
  const lesson = LESSON_INDEX.find((l) => l.family === family && l.side === side);
  return {
    lesson: lesson ? { id: lesson.id, title: lesson.title } : null,
    drill: !!data?.families.find((f) => f.name === family)?.lines.some((l) => isDrillable(l, side)),
  };
}
