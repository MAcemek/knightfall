import { parsePgnGame, REPORT_VERSION } from '@knightfall/core';
import { db, type StoredAnalysis, type StoredGame } from '../db.ts';
import { buildReportOffThread } from './reportClient.ts';
import { loadOpenings } from './store.ts';

/**
 * Reviews made with older rules are rebuilt from their stored evaluations: no engine run, no network. Reports hold
 * labels, accuracy and counts, and the Coach's trends only read current ones.
 */

/** Rebuild one review and save it, unless the row changed in the meantime (a re-analysis, a delete). Throws when it cannot be rebuilt. */
export async function rebuildAnalysis(analysis: StoredAnalysis, game: StoredGame): Promise<void> {
  const parsed = parsePgnGame(game.pgn);
  if (!parsed.ok || parsed.game.fens.length !== analysis.report.evals.length) throw new Error('cannot rebuild');
  const g = parsed.game;
  const report = await buildReportOffThread({
    startFen: g.startFen, sans: g.sans, ucis: g.ucis, fens: g.fens, evals: analysis.report.evals,
    ratings: { white: game.white.rating, black: game.black.rating },
  });
  await db.transaction('rw', db.analyses, async () => {
    const now = await db.analyses.get(analysis.gameKey);
    if (now && now.analysedAt === analysis.analysedAt && now.report.version === analysis.report.version) await db.analyses.put({ ...now, report });
  });
}

let started = false;

/** Rebuild every old review, newest first, one at a time in the report worker. Runs once per page load. */
export async function refreshOldAnalyses(): Promise<void> {
  if (started) return;
  started = true;
  const keys = (await db.analyses.orderBy('analysedAt').reverse().filter((a) => a.report?.version !== REPORT_VERSION).primaryKeys()) as string[];
  // Without the opening table every book move would be saved with another label: try again on the next visit.
  if (!keys.length || !(await loadOpenings())) return;
  for (const key of keys) {
    const [analysis, game] = await Promise.all([db.analyses.get(key), db.games.get(key)]);
    if (!analysis || !game || analysis.report.version === REPORT_VERSION) continue;
    try {
      await rebuildAnalysis(analysis, game);
    } catch {
      // This one stays as it is; opening the review offers to analyse it again.
    }
  }
}
