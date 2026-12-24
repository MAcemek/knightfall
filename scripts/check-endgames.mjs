// Proves every endgame drill against the Lichess tablebase and pins the answers for the tests.
//
//   node scripts/check-endgames.mjs              check the library, write tablebase.fixture.json
//   node scripts/check-endgames.mjs cands.json   screen candidates [{id, fen, goal}], write nothing
//
// One request at a time, at least 1.1 s apart, a minute's pause on 429. Answers are cached in data/.
// Exit code 1 when a position fails.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const cacheFile = resolve(root, 'data/endgame-tablebase-cache.json');
const fixtureFile = resolve(root, 'apps/web/src/features/endgames/tablebase.fixture.json');

const candidates = process.argv[2];
const positions = candidates
  ? JSON.parse(readFileSync(candidates, 'utf8'))
  : (await import('../apps/web/src/features/endgames/positions.ts')).ENDGAMES;

mkdirSync(resolve(root, 'data'), { recursive: true });
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const keyOf = (fen) => fen.split(' ').slice(0, 4).join(' ');
let last = 0;

async function lookup(fen) {
  const key = keyOf(fen);
  if (cache[key]) return cache[key];
  for (let attempt = 0; attempt < 5; attempt++) {
    await sleep(Math.max(0, last + 1100 - Date.now()));
    let res;
    try {
      res = await fetch(`https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`, {
        headers: { 'User-Agent': 'chess-endgame-checker' },
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      last = Date.now();
      await sleep(5000);
      continue;
    }
    last = Date.now();
    if (res.status === 429 || res.status >= 500) {
      console.log(`  ${res.status}: waiting a minute`);
      await sleep(60_000);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${fen}`);
    const j = await res.json();
    cache[key] = { category: j.category, dtm: j.dtm, dtz: j.dtz, moves: j.moves.map((m) => [m.san, m.category]) };
    writeFileSync(cacheFile, JSON.stringify(cache));
    return cache[key];
  }
  throw new Error(`No answer for ${fen}`);
}

/** Why a position cannot be a drill, before asking anyone. */
function localProblem(fen) {
  let chess;
  try {
    chess = new Chess(fen);
  } catch (e) {
    return e.message;
  }
  if (fen.split(' ')[0].replace(/[^a-z]/gi, '').length > 7) return 'more than 7 pieces';
  if (chess.isGameOver()) return 'game already over';
  // The side that just moved cannot be in check.
  const other = fen.split(' ');
  other[1] = other[1] === 'w' ? 'b' : 'w';
  other[3] = '-';
  if (new Chess(other.join(' '), { skipValidation: true }).inCheck()) return 'side not to move is in check';
  return null;
}

const fixture = {};
const seen = new Map();
let failures = 0;

for (const p of positions) {
  const dup = seen.get(keyOf(p.fen));
  seen.set(keyOf(p.fen), p.id);
  const problem = dup ? `same position as ${dup}` : localProblem(p.fen);
  if (problem) {
    console.log(`FAIL ${p.id}: ${problem}`);
    failures++;
    continue;
  }
  const tb = await lookup(p.fen);
  const ok = tb.category === p.goal;
  // Move categories are the opponent's: 'loss' there means the move wins for us.
  const keeping = tb.moves.filter(([, c]) => (p.goal === 'win' ? c === 'loss' : c === 'draw' || c.includes('win') || c.includes('loss'))
    && !(p.goal === 'draw' && (c === 'win' || c === 'maybe-win')));
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${p.id}: ${tb.category} dtm=${tb.dtm} dtz=${tb.dtz} keeps ${keeping.length}/${tb.moves.length} ${keeping.slice(0, 4).map((m) => m[0]).join(' ')}`);
  fixture[p.id] = { fen: p.fen, category: tb.category };
}

console.log(`${positions.length} checked, ${failures} failed`);
if (!candidates && failures === 0) {
  writeFileSync(fixtureFile, `{\n${Object.entries(fixture).map(([id, v]) => `  ${JSON.stringify(id)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
  console.log(`wrote ${fixtureFile}`);
}
process.exitCode = failures ? 1 : 0;
