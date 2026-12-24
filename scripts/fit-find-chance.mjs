// Fits the weights of packages/core/src/analysis/findChance.ts: the chance that a player of a given rating finds a
// move as good as the engine's best.
//
// 1. collect:  rated blitz and rapid games of players across the rating range (Lichess public API, one request at a
//              time, generic User-Agent). Only moves and ratings are kept, no names or game ids.
// 2. evaluate: a few positions of every game with the app's own Stockfish build (two lines).
// 3. fit:      logistic regression on the positions with one clearly best move, tested on games left out of the fit.
//
//   node --experimental-transform-types scripts/fit-find-chance.mjs collect|evaluate|fit [workers]

import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { findFeatures, FOUND_LOSS, hasOneGoodMove } from '../packages/core/src/analysis/findChance.ts';
import { expectedPointsLoss } from '../packages/core/src/analysis/expectedPoints.ts';

const GAMES = 'data/find-games.json';
const ROWS = 'data/find-rows.json';
const FIRST_PLY = 10;
const PER_GAME = 8;
const DEPTH = 14;
const [, , step, arg] = process.argv;
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, accept) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'knightfall-find-fit', Accept: accept } });
    if (res.status === 429) await sleep(65_000);
    else if (!res.ok) throw new Error(String(res.status));
    else return res.text();
  }
  throw new Error('rate limited');
}
const ndjson = (t) => t.split('\n').filter(Boolean).map((l) => JSON.parse(l));

async function collect() {
  const { finished = [] } = JSON.parse(await get('https://lichess.org/api/tournament', 'application/json'));
  const bands = new Map();
  for (const t of finished.slice(0, 30)) {
    await sleep(1100);
    const rows = await get(`https://lichess.org/api/tournament/${t.id}/results?nb=100`, 'application/x-ndjson').then(ndjson, () => []);
    for (const r of rows) if (r.username && r.rating) {
      const b = Math.min(2200, Math.floor(r.rating / 200) * 200);
      bands.set(b, (bands.get(b) ?? new Set()).add(r.username));
    }
  }
  const users = [...bands.values()].flatMap((s) => [...s].slice(0, 22));
  const seen = new Set();
  const out = [];
  for (const u of users) {
    await sleep(1100);
    const games = await get(`https://lichess.org/api/games/user/${encodeURIComponent(u)}?max=10&rated=true&perfType=blitz,rapid`, 'application/x-ndjson').then(ndjson, () => []);
    for (const g of games) {
      const { white, black } = g.players ?? {};
      if (seen.has(g.id) || g.variant !== 'standard' || !white?.rating || !black?.rating || white.provisional || black.provisional) continue;
      seen.add(g.id);
      const c = new Chess();
      try {
        const ucis = g.moves.split(' ').map((s) => c.move(s).lan);
        if (ucis.length >= 24) out.push({ r: [white.rating, black.rating], ucis });
      } catch { /* unreadable game */ }
    }
  }
  writeFileSync(GAMES, JSON.stringify(out));
  const count = {};
  for (const g of out) for (const r of g.r) count[Math.floor(r / 200) * 200] = (count[Math.floor(r / 200) * 200] ?? 0) + 1;
  console.log(out.length, 'games', count);
}

function engine() {
  const name = 'stockfish-17.1-lite-single-03e3232';
  const dir = 'data/find-engine';
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    for (const x of ['js', 'wasm']) copyFileSync(`apps/web/public/engine/${name}.${x}`, `${dir}/${name}.${x}`);
    writeFileSync(`${dir}/package.json`, '{"type":"commonjs"}');
  }
  const p = spawn(process.execPath, [`${dir}/${name}.js`], { stdio: ['pipe', 'pipe', 'ignore'] });
  let onLine = () => {};
  let buf = '';
  p.stdout.on('data', (d) => {
    buf += d;
    for (let n; (n = buf.indexOf('\n')) >= 0; buf = buf.slice(n + 1)) onLine(buf.slice(0, n).trim());
  });
  p.stdin.write('uci\n');
  return {
    stop: () => p.kill(),
    evaluate: (fen, count) => new Promise((resolve) => {
      const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
      const lines = [];
      onLine = (l) => {
        const m = l.match(/multipv (\d) .*?score (cp|mate) (-?\d+).* pv (.*)/);
        if (m && !l.includes('bound')) lines[m[1] - 1] = { score: { [m[2]]: sign * Number(m[3]) || 0 }, pv: m[4].split(' ').slice(0, 2) };
        if (l.startsWith('bestmove')) resolve({ fen, depth: DEPTH, source: 'engine', lines, score: lines[0]?.score });
      };
      p.stdin.write(`setoption name MultiPV value ${count}\nposition fen ${fen}\ngo depth ${DEPTH}\n`);
    }),
  };
}

async function evaluate() {
  const jobs = [];
  read(GAMES).forEach((g, id) => {
    const c = new Chess();
    const all = g.ucis.map((uci, ply) => {
      const fen = c.fen();
      const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      return { id, ply, rating: g.r[ply % 2], fen, uci, after: c.fen(), over: c.isGameOver(), took: m.captured ? m.to : undefined };
    }).map((j, i, a) => ({ ...j, lastCapture: a[i - 1]?.took })).slice(FIRST_PLY);
    // Evenly spread over the game; the odd step makes both sides come up.
    const every = Math.max(1, Math.floor(all.length / PER_GAME)) | 1;
    for (let k = 0; k < all.length; k += every) jobs.push(all[k]);
  });
  const rows = [];
  let next = 0;
  await Promise.all(Array.from({ length: Number(arg) || 6 }, async () => {
    const e = engine();
    while (next < jobs.length) {
      const j = jobs[next++];
      if (next % 2000 === 0) console.log(next, 'of', jobs.length);
      const before = await e.evaluate(j.fen, 2);
      if (before.lines.length < 2) continue;
      const mover = j.fen.split(' ')[1];
      let found = before.lines[0].pv[0] === j.uci;
      if (!found && !j.over) {
        const after = await e.evaluate(j.after, 1);
        found = expectedPointsLoss(before.score, after.score, mover) < FOUND_LOSS;
      }
      rows.push({ id: j.id, before, mover, rating: j.rating, lastCapture: j.lastCapture, found: found ? 1 : 0 });
    }
    e.stop();
  }));
  writeFileSync(ROWS, JSON.stringify(rows));
  console.log(rows.length, 'positions');
}

const dot = (w, x) => w.reduce((s, v, i) => s + v * x[i], 0);
const sigmoid = (z) => 1 / (1 + Math.exp(-z));

function fitRows(rows) {
  const n = rows[0].x.length;
  const mu = Array.from({ length: n }, (_, j) => (j ? rows.reduce((s, r) => s + r.x[j], 0) / rows.length : 0));
  const sd = mu.map((m, j) => (j ? Math.sqrt(rows.reduce((s, r) => s + (r.x[j] - m) ** 2, 0) / rows.length) || 1 : 1));
  const z = rows.map((r) => r.x.map((v, j) => (v - mu[j]) / sd[j]));
  const w = new Array(n).fill(0);
  const v = new Array(n).fill(0);
  for (let it = 0; it < 300; it++) {
    const g = new Array(n).fill(0);
    z.forEach((x, i) => {
      const d = sigmoid(dot(w, x)) - rows[i].found;
      for (let j = 0; j < n; j++) g[j] += d * x[j];
    });
    for (let j = 0; j < n; j++) {
      v[j] = 0.9 * v[j] + g[j] / rows.length + (j ? 0.0005 * w[j] : 0);
      w[j] -= 0.2 * v[j];
    }
  }
  const raw = w.map((x, j) => x / sd[j]);
  raw[0] = w[0] - w.reduce((s, x, j) => s + (j ? (x * mu[j]) / sd[j] : 0), 0);
  return raw;
}

function fit() {
  const rows = read(ROWS).filter((r) => hasOneGoodMove(r.before, r.mover)).map((r) => ({ ...r, x: findFeatures(r) })).filter((r) => r.x);
  const test = [];
  for (let k = 0; k < 5; k++) {
    const w = fitRows(rows.filter((r) => r.id % 5 !== k));
    for (const r of rows) if (r.id % 5 === k) test.push({ p: sigmoid(dot(w, r.x)), y: r.found, rating: r.rating });
  }
  const pos = test.filter((t) => t.y).map((t) => t.p).sort((a, b) => a - b);
  const neg = test.filter((t) => !t.y).map((t) => t.p).sort((a, b) => a - b);
  let below = 0, sum = 0;
  for (const p of pos) { while (below < neg.length && neg[below] < p) below++; sum += below; }
  console.log(rows.length, 'positions, left-out AUC', (sum / pos.length / neg.length).toFixed(3));
  const table = (key) => {
    const b = {};
    for (const t of test) { const c = (b[key(t)] ??= [0, 0, 0]); c[0]++; c[1] += t.p; c[2] += t.y; }
    return Object.entries(b).map(([k, [n, p, y]]) => `${k}: ${Math.round((100 * p) / n)}% said, ${Math.round((100 * y) / n)}% found (${n})`).join('\n');
  };
  console.log(table((t) => `chance ${Math.floor(t.p * 10)}`));
  console.log(table((t) => `rating ${Math.floor(t.rating / 400) * 400}`));
  console.log('WEIGHTS', JSON.stringify(fitRows(rows).map((x) => Number(x.toFixed(4)))));
}

await { collect, evaluate, fit }[step]();
