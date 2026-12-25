<p align="center">
  <img src="docs/screenshots/hero.png" alt="Knightfall: a free chess trainer with puzzles, live battles and game review, on desktop and phone" width="100%">
</p>

<p align="center">
  <b>Free chess training that feels like a game.</b><br>
  Rated puzzles, live puzzle battles with your whole club, and a Stockfish review that turns your own blunders into puzzles.
</p>

<p align="center">
  <a href="https://knightfall-flame.vercel.app"><img alt="Play now" src="https://img.shields.io/badge/play_now-knightfall--flame.vercel.app-f97316?style=for-the-badge"></a>
  <a href="https://github.com/MAcemek/knightfall/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/MAcemek/knightfall/ci.yml?branch=main&style=for-the-badge&label=tests"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-22c55e?style=for-the-badge"></a>
</p>

<p align="center">
  No account &nbsp;·&nbsp; No ads &nbsp;·&nbsp; Nothing to pay &nbsp;·&nbsp; Works offline &nbsp;·&nbsp; Installs on your phone
</p>

---

## Why Knightfall

- **Race your whole club.** Open a room, share a 6-character code, and up to 30 players race through the same puzzles
  at once with a live ranking. Or challenge one friend by code, best of 3.
- **Your mistakes come back.** Paste a Lichess or chess.com game (or just your username). Stockfish runs right in your
  browser, labels every move from brilliant to blunder, and turns your errors into puzzles you replay until they stick.
- **Ratings that mean something.** Glicko-2 rated puzzles from the Lichess database, a daily puzzle, Rush, theme
  training, openings, endgames against a perfect tablebase defence, and a 12-week coach plan.
- **Yours, not ours.** Everything is saved in your browser. No sign-up, no tracking, and a one-tap backup or move to a
  new phone.

## A look inside

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/battle-desktop.png" alt="A live Puzzle Battle between two players"></td>
    <td width="50%"><img src="docs/screenshots/review-move-desktop.png" alt="Game Review showing a move label, coach note and eval graph"></td>
  </tr>
  <tr>
    <td><b>Puzzle Battle.</b> Same puzzles, same clock, 3 strikes. Rated 1v1, friend challenges, and club rooms.</td>
    <td><b>Game Review.</b> Accuracy, move labels, an eval graph, plain-English explanations and Key moments.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/puzzle-desktop.png" alt="A rated puzzle in progress"></td>
    <td><img src="docs/screenshots/review-summary-desktop.png" alt="Game Review summary with accuracy for both players"></td>
  </tr>
  <tr>
    <td><b>Rated puzzles.</b> Picked near your rating, with hints, streaks and "Why was that wrong?" after a miss.</td>
    <td><b>Game summary.</b> What went well, the turning points, and one thing to practise.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/phones.png" alt="Knightfall on a phone: puzzles, game review, battle and My mistakes" width="100%">
</p>

<p align="center"><i>Built for phones first: the board runs edge to edge, and it installs like an app.</i></p>

## Every mode

On phones the bottom bar has Home, Puzzles, Review, Battle and More (Play, Train, Daily, Rush, Custom, Coach, Stats, Settings); the top bar has Coach and the sound button. On desktop the sidebar has Play after Train, and Custom sits below the divider with Stats and Settings.
Home shows new players a quick start and a short guided tour (it can be taken again from Settings), and returning
players today's goal ring, the Daily, a code box for battles and their stats.

<details>
<summary><b>Show the full list of modes</b></summary>

| Mode | Route | What it is |
| --- | --- | --- |
| **Puzzles** | `/puzzles` | Glicko-2 rated puzzles picked near your rating; a new player first picks a starting level (Beginner 800, Club 1200, Strong 1600). Clean solves gain rating, hinted solves are neutral, misses cost rating. Solve streak with milestones, hints (H), retry (R, unrated), solution (S), flip (F), auto-next, and a replayable history strip. A **Rated** switch (on by default) lets you practise without touching your rating or streak, and a difficulty choice (Easiest to Hardest, -600 to +600 around your puzzle rating) works either way. After a miss, **Why was that wrong?** asks the in-browser engine for the opponent's best answer to your move, says it in a sentence and shows it on the board (also in Daily and Train) |
| **Train** | `/train` | **Today's workout** (three short steps picked from what you missed, your weak themes and what comes next) and real progress on every card. Theme training (forks, pins, mates, named checkmates…) with the same five difficulty levels and a short beginner guide with an example for every theme (`/train/themes/guide/:theme`). **My mistakes** (`/train/mistakes`) has three tabs: **Due**, a spaced-repetition queue of puzzles you missed; **From my games**, the mistakes in your analysed games turned into puzzles automatically; and **Weak themes**, which picks the themes you miss most and rotates through them; **Openings** (`/train/openings`) has 24 lessons with a coach (watch, learn, challenges, practise) and drills the named lines of the openings you pick with spaced repetition; lessons can be read aloud by a voice on the device; **Endgames** (`/train/endgames`) has six sections (checkmates, pawn, minor piece, rook, queen and uneven-material endings) with a short coach lesson per topic, and plays every position against perfect defence from the Lichess tablebase (`node scripts/check-endgames.mjs` proves each position's goal); **Club assignments** (`/train/assignments`): a leader builds a set of puzzles (by theme, from their games or their own puzzles) and shares a link; members solve it and send a result link back, and the leader's device collects the results; **Coach view** (`/train/assignments/coach`) shows every member against every assignment you made, with solved counts and first-try accuracy (a link that opens in the browser instead of the installed app can be pasted into Club assignments). Nothing is stored on a server; **Board vision** (`/train/vision`) has timed drills to find and name squares, say their colour, spot attackers, follow moves blindfold and plan knight routes, from White's or Black's side |
| **Daily** | `/daily` | One puzzle per UTC day, identical for everyone. Daily streak, countdown to the next puzzle, month calendar; past days can be played late (shown on the calendar, not counted for the streak). Spoiler-free share text |
| **Rush** | `/rush` | 3 min / 5 min / Survival. Difficulty ramps up, combos build, three strikes and you're out. The clock stops while the next puzzle loads, so a slow connection costs no time. A "New best!" badge appears the moment a run passes your best. Personal bests per mode, game-over stats and an untimed review of every puzzle in the run |
| **Battle** | `/battle` | The name friends and club rooms see can be set at the top (new players are asked to). After a battle or club race, **Review puzzles** steps through the puzzles you missed, with the solution. Club rooms show a weekly **leaderboard** (wins, puzzles solved, races) built from the club races played on that device. A **Have a code?** box has one **Play** button for any code: it joins the club room with that code, or challenges the friend who has it when no room does. Live 1v1 over WebSocket: same puzzle sequence for both players, 3 minutes, 3 strikes, Elo rating. A sparring bot steps in after ~8 s if nobody else is queued. Rematch (open for as long as both players stay on the end screen, also after a resign; a phone that locks or switches apps there keeps its place for 2 minutes; a friend can always be challenged again from it, and you are told when the other player turns the rematch down), new opponent, resign. A player whose connection drops has 15 s to come back to the same battle with their score. Or challenge a friend by code (casual, unrated; invitations arrive on any page) with your choice of time (1/3/5 min), difficulty and best of 1 or 3, and re-challenge **recent opponents** in one tap. A **club room** lets a host open a room code where everyone races the same puzzles at once with a live ranking (single race; someone who joins during the countdown or the race plays it from the first puzzle with the time left, but a racer who left it watches until the next race; a player who drops rejoins with their score), with a podium for the top three. Both end screens have quick reactions (GG, clap and a few more) |
| **Custom** | `/custom` | Board editor → record the solution → optional engine check → add title, themes and difficulty → save locally. Play, edit, share as a self-contained link (`/custom/s#…`), export/import JSON |
| **Game Review** | `/analysis` | Paste a Lichess or chess.com link or a PGN, or import recent games by username. Stockfish runs in your browser (plus Lichess cloud evals for known positions): search depth 16 (Deep: 20); a stopped analysis continues where it left off while the app stays open; accuracy per side and an estimated game rating (both set to land close to chess.com's numbers: accuracy is about 5 points off on average), classified moves, time spent per move when the game has clock times, how likely a player at your level is to find the best move (a prediction trained on rated Lichess games), eval graph, a game summary card (what went well, the turning points, one thing to practise), a short note on each move of an engine line, free exploration, and "practise your mistakes", which turns your errors into puzzles. A setting (off, slow games or all games) can make you write down where you think the game went wrong before the engine's answer is shown. Starting a Coach plan turns it on for slow games The top two engine lines show with their evaluation (tap a move to play it as a variation, "Back to game" returns), Explain and Best lines wait for Next or play at a chosen speed, and the back link or back gesture returns to the game summary first. **Key moments** jumps straight between your best and worst moves (brilliant, great, miss, mistake, blunder). With a saved Lichess or chess.com username, Home lists new games to review (checked at most every 3 hours). An opening report (`/analysis/openings`) shows which openings cost you the most across your reviewed games, where you leave the known moves and which opening positions you keep getting wrong. Play a different move during a review and the coach labels it the same way as a move from the game, and shows the best move if there was a better one |
| **Woodpecker** | `/train/woodpecker` | Make a fixed set of puzzles and solve all of them again and again, each cycle in fewer days (sets of 50 to 1000). Pace per day, accuracy and median time per cycle, and a practice round for the misses |
| **Blunder check** | `/train/blunder-check` | Is the planned move safe? Look for checks, captures and threats before you play it. Counts toward the Coach's daily list |
| **Bot games** | `/play/bot` (from Play, `/play`) | Slow training games against a limited-strength Stockfish in your browser. With the blunder check on (the default), each move is held until you have ticked checks, captures and threats; one button turns it off. Games are stored so you can review them |
| **Play offline** | `/legacy` (Computer and Over the board are also cards on Play) | The offline play of the very first Lichess phone app, rebuilt. **Computer**: levels 1 to 8 in nine variants, as White, Black or a random side, with take back; the game is kept if you leave. Stockfish plays them all; in Trap Door it plays the first six moves and then Knightfall's own engine takes over, because Stockfish does not know the rule. **Over the board** (`/legacy/otb`; `/otb` still works): two players on one phone or tablet in ten variants (Standard, Crazyhouse with drops, Chess960, King of the Hill, Three-check, Antichess, Atomic, Horde, Racing Kings, Trap Door, where the outer ring of the board and every piece on it drop away after Black's 12th move) with no clock or one of seven kinds: sudden death, increment (presets from 1 + 0 bullet to 30 + 0, or your own), increment with a handicap, simple delay, Bronstein delay, hourglass and stage. Players can be named. The board turns to the player to move, or stays put for face-to-face play with the far player's pieces and clock turned to face them, or stays put while every piece turns round after each move to face the player whose move it is. Take back, pause, draw and resign; the screen stays on while you play. A finished standard game opens in Game Review |
| **Coach** | `/coach` | A 12-week plan: a short list of tasks for each day (Woodpecker, Rush, blunder check, study, Daily games, weekend rapid games and reviews), a bullet limit of 10 a week, a blitz stop rule after two losses in a row, a task list that adapts to you (a focus theme from your mistakes, Woodpecker catch-up advice, a higher blunder check target after many blunders), a Week page with a review of each plan week (the same weeks as the Today page) and advice for the next one, a rating chart against your targets, a helper for Daily games with no board or engine, a **Patterns** page (name the tactic or checkmate in a position, and see the mistakes your reviewed games repeat), and a library of videos, books and tools that you can filter by topic. Everything stays in this browser |
| **Stats** | `/stats` | Rating chart, theme strengths, activity heatmap and achievements |
| **Settings** | `/settings` | Board theme, coordinates, sound and volume, vibration on right and wrong moves (Android), a daily puzzle goal shown on Home, animation speed, auto-next, and **Backup**: save all progress to a file and restore it here or on another device, or **move it to another device** with a one-time 12-character code (Send on the old device, Receive on the new one, also inside an iPhone home-screen app; the new device keeps its own friend code), or **keep devices in sync**: **Turn on sync** makes a 16-character code, **I have a sync code** on another device combines both sets of progress, and from then on each picks up the other's changes when it is opened or left (never in the middle of a puzzle or game), or with **Sync now**. Anyone with the code can see and change that progress; without a device or the code the online copy cannot be opened. Turn it off on one device or delete the online copy at any time; restoring a backup turns sync off on that device. Replacing progress first saves a backup of this device unless it has no progress yet, a reminder appears after 14 days without a backup, and the app asks the browser to keep its storage. **Report a problem** puts the app version, device, browser and connection state in a note the player sends through their own share sheet or clipboard; the app sends nothing itself |

</details>

All progress is stored locally in your browser (IndexedDB). There are no accounts (sync is off until you turn it
on, and needs only its code), so keep a backup file
(Settings, then Backup). Restoring replaces everything on that device; the file never contains your friend code or its
secret token.

## Tech

React 19, TypeScript, Vite and Tailwind 4 on the front end; Stockfish 17 compiled to WebAssembly in a worker pool; a
small Node WebSocket server for live battles with an authoritative clock; Dexie (IndexedDB) for storage; a PWA
service worker for offline play. More than 1,650 unit tests (Vitest) and Playwright end-to-end tests that play real
battles between an Android phone and an iPhone.

## Quick start

Requires Node 20 or newer.

```bash
npm install
npm run dev       # web on http://localhost:5173, server (battles + chess.com lookup) on :8787
```

The repository already includes a ready-built puzzle set (up to 1,200 puzzles per 100-point rating bucket), the opening book and the Stockfish engines (lite, and the multi-variant build for Play offline), so
`npm run dev` works straight after install. Optional extras:

```bash
npm run puzzles      # rebuild the puzzle set from the full Lichess puzzle DB (~300 MB download, cached in data/)
npm run engine:deep  # fetch the full Stockfish 17 build (~79 MB, not committed) for deeper game reviews
```

`npm test` runs every unit test; `npm run typecheck` and `npm run build` check everything. `npm run e2e` plays real
battles, a club race and a club assignment in Google Chrome and in WebKit (Safari's engine, at iPhone size), including
an Android phone against an iPhone, against its own test server. It also checks My mistakes, Key moments, the
install prompt, over-the-board games and a game against the computer in a variant on Android and iPhone (about 10 minutes; run
`npx -w @knightfall/web playwright install webkit` once first).

## Deploy

**Vercel (site + API).** Import the repository on [vercel.com/new](https://vercel.com/new) and keep the
defaults: `vercel.json` runs `scripts/build-vercel.mjs`, which writes the Vite build and a small function
for `/api/*` (the chess.com lookup) in Vercel's Build Output format. Every mode except live Battle works
on Vercel as is.

**Sync store (optional).** Keep devices in sync needs a Redis database with an Upstash REST API, connected to the
Vercel project: the function reads `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN`). Without them the sync buttons are hidden. The database may be shared with another
project: every key starts with `knightfall:sync:`, no other key is touched, and Knightfall stops well inside the free
plan (100 MB stored, 200,000 commands and 4 GB of traffic a month). Copies not used for 180 days are dropped. The
battle server keeps no synced progress; in development (`npm run dev`) it is held in memory.

**Battle server (optional).** Vercel functions can't hold WebSocket connections, so live Battle needs
`apps/server` on a Node host. `render.yaml` sets it up on Render's free plan (New → Blueprint → this repo);
free services sleep when idle, and the Battle page wakes them and waits up to a minute. Any other Node host
works too:

```bash
npm ci
NODE_ENV=production PORT=8787 npm start -w @knightfall/server
```

Then set `VITE_BATTLE_URL=wss://<your-battle-host>/ws` in the Vercel project's environment variables and
redeploy. Without it, the Battle page says the battle server is offline.

## Layout

```
packages/core     shared TS: puzzle types, move judging, Glicko-2/Elo, seeded sequences, daily picker,
                  battle protocol, game analysis (win%, accuracy, move classes, link and PGN parsing)
apps/web          Vite + React + Tailwind client
  src/shared      Board, PuzzlePlayer, fx (synth sounds, particles), db (Dexie), engine (Stockfish worker
                  pool, cloud evals), importers (Lichess, chess.com), settings, progress
  src/features    one folder per mode: puzzles, train, daily, rush, battle, custom, analysis, play, woodpecker,
                  blundercheck, coach, stats, settings, home
  src/legacy      Play offline: variant rules, the seven clocks, the computer and over the board
  e2e             Playwright tests: battles, club races, My mistakes, Key moments, install prompt, Play offline (npm run e2e)
apps/server       Node HTTP + ws server: battle matchmaking, rooms, authoritative clock; chess.com game lookup
scripts           build-puzzles, build-openings, fetch-engine, fit-rating, build-vercel
```

## Install / offline

Knightfall is installable as an app (Settings, then Install Knightfall, or your browser's install option; on
iPhone use Share, then Add to Home Screen). From the second day you open it, Home offers to install it once: an Install button on Android, the two Share steps on iPhone; Not now waits a week. Once the site has loaded online it works offline for puzzles and
for reviews you saved (the Stockfish engine is cached after your first review). Importing games, cloud
evaluations and Battle need an internet connection. When a new version is deployed, open pages switch to it
by themselves, on a calm page or at your next page change, never in the middle of a puzzle, game or a running review.

## Network use

Knightfall talks only to public endpoints and never sends credentials:

- Game Review fetches games from `lichess.org` and `api.chess.com`, and position evaluations from the
  Lichess cloud-eval API. With a saved username, Home checks those same endpoints for that player's newest games at most once every
  3 hours; only the username is sent.
- A chess.com game link is resolved by Knightfall's own server, which looks the game up on chess.com
  (cached, rate-limited, numeric game IDs only).
- Endgame drills query the Lichess tablebase at `tablebase.lichess.ovh` (GET, position FEN only, no credentials; not cached offline).
- With a Coach plan that has a chess.com username, the Coach reads that player's public ratings and games from
  `api.chess.com` when it is opened (at most once every 15 minutes) or when Sync is pressed. Only the username is sent.
- Battles connect to Knightfall's own WebSocket server.
- Moving progress to another device uploads it to Knightfall's battle server, compressed and encrypted on the sending
  device with a key made from the transfer code. The server stores it under a hash of the code (it never gets the code
  itself), keeps it in memory for at most 15 minutes and deletes it as soon as the new device has restored it.
- With sync turned on (Settings), the site's own `/api/sync` stores one copy of your progress, encrypted on your
  device with a key made from the sync code. The server gets an id derived from the code, never the code, and cannot
  read the copy. It is checked when the app is opened (or comes back after half an hour), sent after changes when you
  leave the app or open Home (at most every 15 minutes), whenever it is checked, and on **Sync now**. To limit abuse the server counts uploads
  per network address, stored only as a salted hash that expires. Opening Settings asks the site whether it offers sync.
- While the app is open it keeps a connection to Knightfall's battle server (for friend challenges and Puzzle Battle).
  The connection shares your display name and battle rating with that server, plus a random friend code and token. In a friend battle your friend code is shared with your opponent so they can re-challenge you.

## Credits

Knightfall is an independent open project. It is inspired by the general mechanics of popular puzzle trainers but uses
its own name, design, sounds and code.

- Puzzles: Lichess puzzle database (CC0).
- Piece set: "cburnett" by Colin M.L. Burnett (CC BY-SA 3.0 / GPL), via Lichess.
- Openings: lichess-org/chess-openings (CC0).
- Engine: Stockfish via stockfish.js 17.1.0 (GPL-3.0), shipped unmodified as separate files. Variant games against the computer use
  the multi-variant stockfish.js 10.0.2 (GPL-3.0), also unmodified. See `THIRD_PARTY_NOTICES.md`.
- All sound effects are synthesized at runtime with the Web Audio API.

## License

Knightfall's code is MIT licensed (see `LICENSE`). Bundled third-party files keep their own licenses; see `THIRD_PARTY_NOTICES.md`.
