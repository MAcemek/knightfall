#!/usr/bin/env node
/**
 * Fetches the Stockfish engine files Knightfall runs in the browser.
 *
 *   node scripts/fetch-engine.mjs           lite single-threaded build  -> apps/web/public/engine/          (~7.3 MB, committed)
 *                                           multi-variant build         -> apps/web/public/engine/variants/ (~0.7 MB, committed)
 *   node scripts/fetch-engine.mjs --deep    full single-threaded build  -> apps/web/public/engine/deep/     (~79 MB in 6 parts, gitignored)
 *
 * Sources: the UNMODIFIED npm packages stockfish@17.1.0 (https://github.com/nmrugg/stockfish.js, GPL-3.0) for Game
 * Review, bot games and computer games in standard chess and Chess960, and stockfish.js@10.0.2
 * (https://github.com/niklasf/stockfish.js, GPL-3.0; Stockfish with Daniel Dugovic's multi-variant support) for
 * computer games in the other variants under Play offline.
 * Each tarball is downloaded from registry.npmjs.org into data/ (gitignored), its sha512 is checked against
 * BOTH the registry metadata (dist.integrity) and the value pinned below, and only the files listed in
 * `wanted` are extracted, byte for byte. Nothing from a package is executed. No npm dependency is added:
 * gzip comes from node:zlib and the tar reader below is ~40 lines.
 *
 * The engine files stay separate, unmodified files next to a copy of the GPL text (aggregation), so
 * Knightfall's own code remains MIT. See THIRD_PARTY_NOTICES.md.
 */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'data');
const ENGINE_DIR = process.env.KF_ENGINE_DIR ? path.resolve(process.env.KF_ENGINE_DIR) : path.join(ROOT, 'apps/web/public/engine');

const USER_AGENT = 'Knightfall/0.1';
const deep = process.argv.includes('--deep');

const LITE = 'stockfish-17.1-lite-single-03e3232';
const FULL = 'stockfish-17.1-single-a496a04';
const FULL_PARTS = [0, 1, 2, 3, 4, 5].map((n) => `${FULL}-part-${n}.wasm`);

const STOCKFISH_17 = {
  name: 'stockfish',
  version: '17.1.0',
  /** dist.integrity as published. A different value means the package changed: stop. */
  integrity: 'sha512-LvxdOzngaMjwdDKkZML4riABX9EWUkIE2ZJUsNvR2yFnM4WLiM6ggEXcBY8v53dK7uAfbxdJFcBiKTIQyGg6Zg==',
  title: 'Stockfish engine files',
  about: 'Stockfish.js by Nathan Rugg / Chess.com, a WebAssembly build of [Stockfish](https://github.com/official-stockfish/Stockfish)',
  source: 'https://github.com/nmrugg/stockfish.js/tree/v17.1.0',
};
const STOCKFISH_MV = {
  name: 'stockfish.js',
  version: '10.0.2',
  integrity: 'sha512-treB3AYcdvRJ9SDPOyL0R2NcEAtQgG432nStfRzR4wzVELGQ6iVoeBHwvirHTfocNOTims7XNkK3SADaocsJmQ==',
  title: 'Multi-variant Stockfish engine files',
  about:
    'stockfish.js by Niklas Fiekas, a single-threaded WebAssembly build of [Stockfish](https://github.com/official-stockfish/Stockfish) ' +
    "with Daniel Dugovic's [multi-variant support](https://github.com/ddugovic/Stockfish)",
  source: 'https://github.com/niklasf/stockfish.js/tree/e105072e84cf8ee5dd5219e2c5be29c3b8bf8a5a',
};

/**
 * What to fetch. `wanted`: tar path -> output path relative to ENGINE_DIR. File names are kept: each loader finds its
 * .wasm by its own name.
 */
const JOBS = deep
  ? [
      {
        pkg: STOCKFISH_17,
        dir: 'deep',
        wanted: {
          [`package/src/${FULL}.js`]: `deep/${FULL}.js`,
          ...Object.fromEntries(FULL_PARTS.map((f) => [`package/src/${f}`, `deep/${f}`])),
          'package/Copying.txt': 'deep/COPYING.txt',
        },
      },
    ]
  : [
      {
        pkg: STOCKFISH_17,
        dir: '',
        wanted: {
          [`package/src/${LITE}.js`]: `${LITE}.js`,
          [`package/src/${LITE}.wasm`]: `${LITE}.wasm`,
          'package/Copying.txt': 'COPYING.txt',
        },
      },
      {
        pkg: STOCKFISH_MV,
        dir: 'variants',
        wanted: {
          'package/stockfish.wasm.js': 'variants/stockfish.wasm.js',
          'package/stockfish.wasm': 'variants/stockfish.wasm',
          'package/Copying.txt': 'variants/COPYING.txt',
        },
      },
    ];

function fail(message) {
  console.error(`\nfetch-engine: ${message}`);
  process.exit(1);
}

async function sha512OfFile(file) {
  const hash = createHash('sha512');
  await pipeline(createReadStream(file), hash);
  return `sha512-${hash.digest('base64')}`;
}

const tarballUrl = (pkg) => `https://registry.npmjs.org/${pkg.name}/-/${pkg.name}-${pkg.version}.tgz`;
const tarballPath = (pkg) => path.join(DATA_DIR, `${pkg.name}-${pkg.version}.tgz`);

async function download(pkg) {
  mkdirSync(DATA_DIR, { recursive: true });
  const url = tarballUrl(pkg);
  const file = tarballPath(pkg);
  const metaRes = await fetch(`https://registry.npmjs.org/${pkg.name}/${pkg.version}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  if (!metaRes.ok) fail(`registry metadata request failed: HTTP ${metaRes.status}`);
  const meta = await metaRes.json();
  const integrity = meta?.dist?.integrity;
  if (meta?.dist?.tarball !== url) fail(`unexpected tarball URL in registry metadata: ${meta?.dist?.tarball}`);
  if (integrity !== pkg.integrity) fail(`registry integrity ${integrity} does not match the pinned value. Refusing to continue.`);

  if (existsSync(file) && (await sha512OfFile(file)) === pkg.integrity) {
    console.log(`Using cached ${path.relative(ROOT, file)} (sha512 verified)`);
    return;
  }
  console.log(`Downloading ${url} ...`);
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok || !res.body) fail(`tarball download failed: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(file));
  const actual = await sha512OfFile(file);
  if (actual !== pkg.integrity) fail(`sha512 mismatch.\n  expected ${pkg.integrity}\n  actual   ${actual}`);
  console.log(`Downloaded ${(statSync(file).size / 1e6).toFixed(1)} MB, sha512 verified`);
}

/**
 * Minimal streaming tar reader: calls `want(name)` for every regular file and, when it returns a path,
 * writes that entry there. Understands ustar name prefixes; skips every other entry type.
 */
async function extract(tarStream, want) {
  let buf = Buffer.alloc(0);
  let remaining = 0; // bytes of the current entry's data still to come
  let padding = 0; // bytes of padding after the data
  let out = null;
  const done = [];
  const text = (b, start, len) => {
    const s = b.subarray(start, start + len);
    const end = s.indexOf(0);
    return s.subarray(0, end < 0 ? len : end).toString('utf8');
  };
  for await (const chunk of tarStream) {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    for (;;) {
      if (remaining > 0) {
        if (!buf.length) break;
        const take = Math.min(remaining, buf.length);
        if (out) await new Promise((res, rej) => out.write(buf.subarray(0, take), (e) => (e ? rej(e) : res())));
        buf = buf.subarray(take);
        remaining -= take;
        if (remaining === 0 && out) {
          await new Promise((res) => out.end(res));
          out = null;
        }
        continue;
      }
      if (padding > 0) {
        if (buf.length < padding) break;
        buf = buf.subarray(padding);
        padding = 0;
        continue;
      }
      if (buf.length < 512) break;
      const header = buf.subarray(0, 512);
      buf = buf.subarray(512);
      if (header.every((b) => b === 0)) continue; // end-of-archive blocks
      const size = parseInt(text(header, 124, 12).trim() || '0', 8);
      if (!Number.isFinite(size)) fail('corrupt tar header');
      const type = String.fromCharCode(header[156] || 48);
      const prefix = text(header, 345, 155);
      const name = (prefix ? `${prefix}/` : '') + text(header, 0, 100);
      remaining = size;
      padding = (512 - (size % 512)) % 512;
      const target = type === '0' ? want(name) : null;
      if (target) {
        mkdirSync(path.dirname(target), { recursive: true });
        out = createWriteStream(target);
        done.push({ name, target, size });
        if (size === 0) {
          await new Promise((res) => out.end(res));
          out = null;
        }
      }
    }
  }
  return done;
}

function sha256OfFile(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

for (const { pkg, dir, wanted } of JOBS) {
  await download(pkg);
  const written = await extract(createReadStream(tarballPath(pkg)).pipe(zlib.createGunzip()), (name) =>
    wanted[name] ? path.join(ENGINE_DIR, wanted[name]) : null,
  );
  const missing = Object.keys(wanted).filter((n) => !written.some((w) => w.name === n));
  if (missing.length) fail(`the ${pkg.name} tarball did not contain: ${missing.join(', ')}`);
  for (const w of written) {
    if (statSync(w.target).size !== w.size) fail(`size mismatch after extracting ${w.name}`);
  }

  const outDir = path.join(ENGINE_DIR, dir);
  const rows = written
    .filter((w) => !w.name.endsWith('Copying.txt'))
    .map((w) => `| \`${path.basename(w.target)}\` | ${w.size} | \`${sha256OfFile(w.target)}\` |`)
    .join('\n');
  writeFileSync(
    path.join(outDir, 'SOURCE.md'),
    `# ${pkg.title}

These files are **unmodified** copies from the npm package [\`${pkg.name}@${pkg.version}\`](https://www.npmjs.com/package/${pkg.name}/v/${pkg.version})
(${pkg.about}).

- License: **GPL-3.0** (full text in \`COPYING.txt\` next to this file)
- Corresponding source: ${pkg.source}
- Package tarball: ${tarballUrl(pkg)}
- Tarball integrity: \`${pkg.integrity}\`
- Fetched by: \`node scripts/fetch-engine.mjs${deep ? ' --deep' : ''}\`

| File | Bytes | sha256 |
| --- | --- | --- |
${rows}

Knightfall loads the engine as a separate Web Worker and talks to it over the text-based UCI protocol.
Knightfall's own source code is MIT licensed and is not derived from these files.
`,
  );

  console.log(`\nWrote to ${path.relative(ROOT, outDir) || outDir}:`);
  for (const w of written) console.log(`  ${path.basename(w.target).padEnd(34)} ${String(w.size).padStart(10)} bytes`);
  console.log('  SOURCE.md');
}
