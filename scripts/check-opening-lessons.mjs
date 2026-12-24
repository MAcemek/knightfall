#!/usr/bin/env node
/**
 * Runs the bundled Stockfish over every opening lesson (apps/web/src/features/openings/lessons).
 *
 *   node scripts/check-opening-lessons.mjs [lesson-id ...]
 *
 * Fails when a taught move is more than LOSS_LIMIT centipawns worse than the best one, when an accepted
 * challenge move is not among the best, or when a move that is not accepted is just as good.
 * The engine files are copied unchanged to a temporary folder, because apps/web is an ES module package
 * and the engine's loader is CommonJS.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Chess } from 'chess.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LESSONS = path.join(ROOT, 'apps/web/src/features/openings/lessons');
const ENGINE = 'stockfish-17.1-lite-single-03e3232';

const DEPTH = 14;
const LOSS_LIMIT = 80;
/** An accepted move may be at most this far behind the best. */
const ACCEPT_LIMIT = 50;
/** A move within this of the weakest accepted move must be accepted too. */
const EQUAL_MARGIN = 15;
/** A move shown as a mistake must lose at least this much. */
const MISTAKE_MIN = 60;

/** Taught moves that lose more than the limit on purpose: "lesson-id san": reason. */
const EXCEPTIONS = {
  'kings-gambit f4': 'The gambit itself: a pawn is given up on purpose for open lines.',
};

const clean = (san) => san.replace(/\?+$/, '');
const bare = (san) => san.replace(/[+#?]+$/, '');
const words = (s) => s.split(/\s+/).filter(Boolean);

class Engine {
  constructor(file) {
    this.proc = spawn(process.execPath, [file], { stdio: ['pipe', 'pipe', 'inherit'] });
    this.buffer = '';
    this.proc.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let i;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, i).trim();
        this.buffer = this.buffer.slice(i + 1);
        this.onLine?.(line);
      }
    });
    this.send('uci');
    this.send('setoption name Hash value 64');
  }
  send(cmd) {
    this.proc.stdin.write(`${cmd}\n`);
  }
  /** Scores (centipawns, side to move) of the best `multipv` moves, keyed by UCI move. */
  search(fen, multipv, searchmoves) {
    return new Promise((resolve) => {
      const lines = new Map();
      this.onLine = (line) => {
        const m = /^info .*?multipv (\d+) score (cp|mate) (-?\d+)(?!.*(?:lowerbound|upperbound)).* pv (\S+)/.exec(line);
        if (m) {
          const n = Number(m[3]);
          const score = m[2] === 'cp' ? n : Math.sign(n || -1) * (10000 - Math.abs(n));
          lines.set(Number(m[1]), [m[4], score]);
        } else if (line.startsWith('bestmove')) {
          this.onLine = null;
          resolve([...lines.values()]);
        }
      };
      this.send('ucinewgame');
      this.send(`setoption name MultiPV value ${multipv}`);
      this.send(`position fen ${fen}`);
      this.send(`go depth ${DEPTH}${searchmoves ? ` searchmoves ${searchmoves.join(' ')}` : ''}`);
    });
  }
}

const uciOf = (m) => m.from + m.to + (m.promotion ?? '');

async function loadLessons(ids) {
  const files = readdirSync(LESSONS).filter((f) => f.endsWith('.ts') && !['types.ts', 'lessonIndex.ts', 'loaders.ts'].includes(f));
  const wanted = ids.length ? files.filter((f) => ids.includes(f.slice(0, -3))) : files;
  return Promise.all(wanted.map(async (f) => (await import(pathToFileURL(path.join(LESSONS, f)).href)).default));
}

const lessons = await loadLessons(process.argv.slice(2));

/** Taught moves, one entry per position and move. */
const taught = new Map();
for (const lesson of lessons) {
  const lines = [{ before: 0, moves: lesson.main }, ...lesson.sides.map((s) => ({ before: s.after, moves: s.moves }))];
  for (const line of lines) {
    const chess = new Chess();
    for (const [san] of lesson.main.slice(0, line.before)) chess.move(clean(san));
    for (const [san] of line.moves) {
      const fen = chess.fen();
      let move;
      try {
        move = chess.move(clean(san));
      } catch {
        throw new Error(`${lesson.id}: illegal move ${san} at ${fen}`);
      }
      const mistake = san.endsWith('?');
      taught.set(`${fen}|${move.san}|${mistake}`, { lesson: lesson.id, mistake, fen, after: chess.fen(), move, over: chess.isGameOver(), mate: chess.isCheckmate() });
    }
  }
}

const problems = [];
const cache = new Map();
const jobs = [];

for (const t of taught.values()) {
  jobs.push(async (engine) => {
    const once = (key, run) => cache.get(key) ?? cache.set(key, run()).get(key);
    const [[bestMove, best]] = await once(t.fen, () => engine.search(t.fen, 1));
    let score;
    if (bestMove === uciOf(t.move)) score = best;
    else if (t.over) score = t.mate ? 10000 : 0;
    else score = -(await once(t.after, () => engine.search(t.after, 1)))[0][1];
    let loss = best - score;
    // Confirm from the same position, which avoids the noise between two different searches.
    if (t.mistake) {
      if (loss < MISTAKE_MIN && !EXCEPTIONS[`${t.lesson} ${t.move.san}?`]) problems.push(`${t.lesson}: ${t.move.san}? is shown as a mistake but loses only ${loss} at ${t.fen}`);
      return;
    }
    if (loss > LOSS_LIMIT) {
      const [[, direct]] = await engine.search(t.fen, 1, [uciOf(t.move)]);
      loss = best - direct;
    }
    if (loss > LOSS_LIMIT && !EXCEPTIONS[`${t.lesson} ${t.move.san}`]) {
      const c = new Chess(t.fen);
      const m = c.move({ from: bestMove.slice(0, 2), to: bestMove.slice(2, 4), promotion: bestMove[4] });
      problems.push(`${t.lesson}: ${t.move.san} loses ${loss} (best ${m.san}) at ${t.fen}`);
    }
  });
}

for (const lesson of lessons) {
  for (const c of lesson.challenges) {
    jobs.push(async (engine) => {
      const chess = new Chess();
      for (const san of words(c.pos)) chess.move(clean(san));
      const legal = chess.moves({ verbose: true });
      const sanOf = new Map(legal.map((m) => [uciOf(m), m.san]));
      const ok = words(c.ok).map(bare);
      for (const san of ok) if (!legal.some((m) => bare(m.san) === san)) problems.push(`${lesson.id} challenge after "${c.pos}": ${san} is not legal`);
      const lines = await engine.search(chess.fen(), Math.min(legal.length, ok.length + 4));
      const scores = new Map(lines.map(([u, s]) => [bare(sanOf.get(u)), s]));
      const best = lines[0][1];
      const missing = legal.filter((m) => ok.includes(bare(m.san)) && !scores.has(bare(m.san))).map(uciOf);
      if (missing.length) {
        for (const [u, s] of await engine.search(chess.fen(), missing.length, missing)) scores.set(bare(sanOf.get(u)), s);
      }
      const where = `${lesson.id} challenge after "${c.pos}"`;
      const show = lines.slice(0, 4).map(([u, s]) => `${sanOf.get(u)} ${s}`).join(', ');
      // Mates are all as good as each other for this purpose only when they are equally short.
      for (const san of ok) if (best - scores.get(san) > ACCEPT_LIMIT) problems.push(`${where}: ${san} (${scores.get(san)}) is not among the best: ${show}`);
      const floor = Math.min(...ok.map((san) => scores.get(san)));
      for (const [san, s] of scores) if (!ok.includes(san) && s >= floor - EQUAL_MARGIN) problems.push(`${where}: ${san} is as good as the answer but not accepted: ${show}`);
    });
  }
}

const dir = mkdtempSync(path.join(tmpdir(), 'kf-lessons-'));
const file = path.join(dir, 'stockfish.cjs');
copyFileSync(path.join(ROOT, 'apps/web/public/engine', `${ENGINE}.js`), file);
copyFileSync(path.join(ROOT, 'apps/web/public/engine', `${ENGINE}.wasm`), path.join(dir, 'stockfish.wasm'));

const started = Date.now();
const workers = Array.from({ length: Math.max(1, Math.min(8, availableParallelism() - 1)) }, () => new Engine(file));
let next = 0;
await Promise.all(
  workers.map(async (engine) => {
    while (next < jobs.length) await jobs[next++](engine);
    engine.send('quit');
  }),
);
rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });

for (const p of problems.sort()) console.log(p);
console.log(`${lessons.length} lessons, ${taught.size} taught moves, ${jobs.length - taught.size} challenges, ${problems.length} problems, ${((Date.now() - started) / 1000).toFixed(0)} s`);
process.exitCode = problems.length ? 1 : 0;
