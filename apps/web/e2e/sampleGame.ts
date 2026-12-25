import { Chess } from 'chess.js';
import { buildReport, parsePgnGame, terminalEval, type PositionEval } from '@knightfall/core';

/** The report of the sample game, built from made-up evaluations in which moves 9, 10 and 12 are the errors. */
export function sampleGame() {
  const pgn = '[White "Alpha"]\n[Black "Beta"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1';
  const parsed = parsePgnGame(pgn);
  if (!parsed.ok) throw new Error(parsed.error);
  const g = parsed.game;
  const bad = new Set([8, 9, 11]); // 0-based move indexes played badly
  let white = 20;
  const evals: PositionEval[] = g.fens.map((fen, i) => {
    if (i > 0 && bad.has(i - 1)) white += (i - 1) % 2 === 0 ? -400 : 400;
    const terminal = terminalEval(fen);
    if (terminal) return terminal;
    const legal = new Chess(fen).moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ''));
    const best = bad.has(i) ? legal.find((u) => u !== g.ucis[i])! : g.ucis[i];
    return { fen, depth: 12, source: 'engine', lines: [{ score: { cp: white }, pv: [best] }], score: { cp: white } };
  });
  const report = buildReport({ startFen: g.startFen, sans: g.sans, ucis: g.ucis, fens: g.fens, evals, openings: null });
  const now = Date.now();
  const game = {
    key: 'pgn-e2e-sample', source: 'pgn', pgn, white: { name: 'Alpha' }, black: { name: 'Beta' }, result: '0-1',
    playedAt: now, importedAt: now, plies: g.sans.length,
  };
  return { game, analysis: { gameKey: game.key, analysedAt: now, engine: 'lite', depth: 12, report } };
}
