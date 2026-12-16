# Multi-variant Stockfish engine files

These files are **unmodified** copies from the npm package [`stockfish.js@10.0.2`](https://www.npmjs.com/package/stockfish.js/v/10.0.2)
(stockfish.js by Niklas Fiekas, a single-threaded WebAssembly build of [Stockfish](https://github.com/official-stockfish/Stockfish) with Daniel Dugovic's [multi-variant support](https://github.com/ddugovic/Stockfish)).

- License: **GPL-3.0** (full text in `COPYING.txt` next to this file)
- Corresponding source: https://github.com/niklasf/stockfish.js/tree/e105072e84cf8ee5dd5219e2c5be29c3b8bf8a5a
- Package tarball: https://registry.npmjs.org/stockfish.js/-/stockfish.js-10.0.2.tgz
- Tarball integrity: `sha512-treB3AYcdvRJ9SDPOyL0R2NcEAtQgG432nStfRzR4wzVELGQ6iVoeBHwvirHTfocNOTims7XNkK3SADaocsJmQ==`
- Fetched by: `node scripts/fetch-engine.mjs`

| File | Bytes | sha256 |
| --- | --- | --- |
| `stockfish.wasm` | 558861 | `45816b436eb8c180acb2c5b9fda0148101f411edbfa6bf919918e0a362eafca8` |
| `stockfish.wasm.js` | 96597 | `064175042d8b72eb9fba8311b730f6f5cebcfec736494698d675dc433f3bd275` |

Knightfall loads the engine as a separate Web Worker and talks to it over the text-based UCI protocol.
Knightfall's own source code is MIT licensed and is not derived from these files.
