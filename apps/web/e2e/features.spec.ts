import { Chess } from 'chess.js';
import { buildReport, parsePgnGame, terminalEval, type PositionEval } from '@knightfall/core';
import { expect, test, type Page } from '@playwright/test';

/**
 * My mistakes, Key moments and the install prompt. No battle server traffic and no Stockfish: the game review is
 * seeded into IndexedDB with a report built here from made-up evaluations. Runs in the desktop, WebKit and phone projects.
 */

test.beforeEach(({ page }, testInfo) => {
  page.on('pageerror', (e) => testInfo.annotations.push({ type: 'page error', description: e.stack ?? e.message }));
});
test.afterEach(({}, testInfo) => {
  expect(testInfo.annotations.filter((a) => a.type === 'page error').map((a) => a.description)).toEqual([]);
});

/** Writes rows into the app's IndexedDB. The app has to have loaded once, so Dexie has created the tables. */
async function seed(page: Page, rows: Record<string, unknown[]>): Promise<void> {
  await page.evaluate(
    (data) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('knightfall');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const idb = open.result;
          const tx = idb.transaction(Object.keys(data), 'readwrite');
          for (const [table, list] of Object.entries(data)) for (const row of list) tx.objectStore(table).put(row);
          tx.oncomplete = () => {
            idb.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    rows,
  );
}

/** A profile that has seen the tour and has opened the app before (so the install prompt is due, if the browser offers it). */
async function returningPlayer(page: Page): Promise<void> {
  await page.goto('/settings');
  await seed(page, { kv: [{ key: 'tourState', value: { status: 'skipped', at: Date.now() } }] });
  await page.evaluate(() => localStorage.setItem('kf-install-prompt', JSON.stringify({ opens: 1, lastOpenDay: '2000-1-1', lastDismissedAt: null, dismissals: 0 })));
}

test('My mistakes: the first look explains how it fills up, and the last tab is remembered', async ({ page }) => {
  await page.goto('/train/mistakes');
  const tabs = page.getByRole('radiogroup', { name: 'My mistakes' }).or(page.getByRole('tablist', { name: 'My mistakes' }));
  const tab = (name: string) => tabs.getByText(name, { exact: true });

  // A fresh profile starts on Due, with the explanation and a way out.
  await expect(page.getByRole('heading', { name: 'How this fills up' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Solve puzzles' })).toBeVisible();

  await tab('From my games').click();
  await expect(page.getByText('No game puzzles yet')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'How this fills up' })).toHaveCount(0);

  await tab('Weak themes').click();
  await expect(page.getByText('Not enough data yet')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Not enough data yet')).toBeVisible();

  await tab('Due').click();
  await page.getByRole('button', { name: 'Solve puzzles' }).click();
  await expect(page).toHaveURL(/\/puzzles/);
});

/** The report of the sample game, built from made-up evaluations in which moves 9, 10 and 12 are the errors. */
function sampleGame() {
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

test('Key moments: Next walks through them, Done returns to the summary', async ({ page }) => {
  const { game, analysis } = sampleGame();
  const keyMoments = analysis.report.moves.filter((m) => ['brilliant', 'great', 'miss', 'mistake', 'blunder'].includes(m.class)).length;
  expect(keyMoments).toBe(3);

  await page.goto('/settings');
  await seed(page, { games: [game], analyses: [analysis] });
  await page.goto(`/analysis/${game.key}`);

  await page.getByRole('button', { name: /^Key moments/ }).filter({ visible: true }).first().click();
  const counter = (i: number) => page.getByText(new RegExp(`^(Key moment )?${i}( of |/)${keyMoments}$`)).filter({ visible: true }).first();
  await expect(counter(1)).toBeVisible();

  const next = page.getByRole('button', { name: 'Next', exact: true }).filter({ visible: true }).first();
  await next.click();
  await expect(counter(2)).toBeVisible();
  await next.click();
  await expect(counter(3)).toBeVisible();

  const done = page.getByRole('button', { name: 'Done', exact: true }).filter({ visible: true }).first();
  await expect(done).toBeVisible();
  await done.click();
  await expect(page.getByRole('button', { name: /^Start Review/ }).filter({ visible: true }).first()).toBeVisible();
});

test.describe('install prompt', () => {
  test('Android and desktop Chrome: Install and Not now', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'beforeinstallprompt only exists in Chromium');
    await returningPlayer(page);
    await page.goto('/');
    await page.evaluate(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
      e.prompt = () => Promise.resolve();
      e.userChoice = Promise.resolve({ outcome: 'dismissed' });
      window.dispatchEvent(e);
    });
    const sheet = page.getByRole('dialog', { name: 'Add Knightfall to your home screen' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Install' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Not now' }).click();
    await expect(sheet).toBeHidden();

    // It stays away for a week after "Not now", also after a reload.
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(sheet).toHaveCount(0);
  });

  test('iPhone: the two steps and Got it', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'iphone', 'needs the iPhone user agent');
    await returningPlayer(page);
    await page.goto('/');
    const sheet = page.getByRole('dialog', { name: 'Add Knightfall to your home screen' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText('Add to Home Screen')).toBeVisible();
    await expect(sheet.getByRole('listitem')).toHaveCount(2);
    await sheet.getByRole('button', { name: 'Got it' }).click();
    await expect(sheet).toBeHidden();
  });

  test('not on the first visit', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'needs a Chromium install event');
    await page.goto('/settings');
    await seed(page, { kv: [{ key: 'tourState', value: { status: 'skipped', at: Date.now() } }] });
    await page.goto('/');
    await page.evaluate(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
      e.prompt = () => Promise.resolve();
      e.userChoice = Promise.resolve({ outcome: 'dismissed' });
      window.dispatchEvent(e);
    });
    await page.waitForTimeout(500);
    await expect(page.getByRole('dialog', { name: 'Add Knightfall to your home screen' })).toHaveCount(0);
  });
});

/** Tap the two squares of a move, at their position right now (the board may turn after every move). */
async function tapMove(page: Page, uci: string): Promise<void> {
  for (const sq of [uci.slice(0, 2), uci.slice(2, 4)]) {
    const box = await page.locator(`[data-square="${sq}"]`).boundingBox();
    if (!box) throw new Error(`Square ${sq} is not on the page`);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
}

const moveRows = (page: Page) => page.getByRole('list', { name: 'Moves' }).getByRole('listitem').filter({ hasText: /\d\./ });

test("Over the board: two players play fool's mate on one device", async ({ page }) => {
  await returningPlayer(page);
  // The old address still works and lands in Play offline.
  await page.goto('/otb');
  await expect(page).toHaveURL(/\/legacy\/otb$/);
  await expect(page.getByRole('heading', { name: 'Over the board' })).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).click();

  const moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const [i, uci] of moves.entries()) {
    await tapMove(page, uci);
    await expect(moveRows(page)).toHaveCount(Math.ceil((i + 1) / 2));
    // The move list keeps up with the game without scrolling the page under the players' fingers.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }

  await expect(page.getByText('Black won by checkmate').first()).toBeVisible();
  await page.getByRole('button', { name: 'Review it' }).click();
  await expect(page).toHaveURL(/\/analysis\//);
});

test('Over the board: a king reaching the centre wins King of the Hill', async ({ page }) => {
  await returningPlayer(page);
  await page.goto('/legacy/otb');
  await page.getByRole('button', { name: 'King of the Hill' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  const moves = ['e2e3', 'a7a6', 'e1e2', 'a6a5', 'e2d3', 'a5a4', 'd3e4'];
  for (const [i, uci] of moves.entries()) {
    await tapMove(page, uci);
    await expect(moveRows(page)).toHaveCount(Math.ceil((i + 1) / 2));
  }
  await expect(page.getByText('White won: king in the centre').first()).toBeVisible();
  // Game Review only reads standard chess.
  await expect(page.getByRole('button', { name: 'Review it' })).toHaveCount(0);
});

test('Play offline: Stockfish plays a variant at level 1', async ({ page }) => {
  await returningPlayer(page);
  await page.goto('/legacy');
  await page.getByRole('link', { name: /Computer/ }).click();
  await expect(page).toHaveURL(/\/legacy\/computer$/);
  await expect(page.getByRole('button', { name: 'Antichess' })).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: 'Level 1' }).click();
  await page.getByRole('button', { name: 'Black' }).click();
  await page.getByRole('button', { name: 'King of the Hill' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  // The engine plays White's first move, the player answers, and the engine moves again.
  await expect(moveRows(page)).toHaveCount(1, { timeout: 20_000 });
  await tapMove(page, 'a7a6');
  await expect(moveRows(page)).toHaveCount(2, { timeout: 20_000 });
});

test("Over the board: the trap doors open after Black's 12th move", async ({ page }) => {
  await returningPlayer(page);
  // A saved game one move short of the drop, White's king is already inside, Black's is not yet.
  const ucis = 'a2a3 a7a6 b2b3 b7b6 c2c3 c7c6 d2d3 d7d6 e2e3 e7e6 f2f3 f7f6 g2g3 g7g6 h2h3 h7h6 b1d2 b8d7 c1b2 c8b7 d1c2 d8c7 e1f2';
  await seed(page, {
    kv: [{ key: 'otbGame', value: { id: 'trap', startedAt: Date.now(), variant: 'trapDoor', clock: null, flip: false, names: {}, moves: ucis.split(' ').map((uci) => ({ uci })), status: 'playing', result: null } }],
  });
  await page.goto('/legacy/otb?variant=trapDoor');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('status', { name: 'Trap doors' })).toHaveText('Trap doors open in 1 move');
  await expect(page.locator('[data-gone]')).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await tapMove(page, 'e8f7');
  await expect(page.getByRole('status', { name: 'Trap doors' })).toHaveText('Trap doors are open');
  await expect(page.locator('[data-gone]')).toHaveCount(28);
  await expect(page.locator('[data-square="a1"]')).toHaveAttribute('data-gone', 'true');
  // Taking the move back closes the doors again.
  await page.getByRole('button', { name: 'Take back' }).click();
  await expect(page.locator('[data-gone]')).toHaveCount(0);
});
