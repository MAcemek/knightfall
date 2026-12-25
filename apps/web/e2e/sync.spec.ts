import { devices, expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { makeReturning } from './helpers.ts';
import { sampleGame } from './sampleGame.ts';

/**
 * Keep devices in sync: an iPhone (WebKit) turns it on, a desktop Chrome joins with the code, and changes travel both
 * ways. The test server keeps the copy in memory.
 */
test.setTimeout(240_000);

const { defaultBrowserType: _i, ...iphone } = devices['iPhone 13'];

type Row = Record<string, unknown>;

/** Put rows into the app's own database, the way playing would. */
async function put(page: Page, store: string, rows: Row[]): Promise<void> {
  await page.evaluate(
    ([name, values]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('knightfall');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction([name], 'readwrite');
          for (const v of values) tx.objectStore(name).put(v);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    [store, rows] as const,
  );
}

/** Every row of a table. Asked again when the app loads itself anew after a sync, which ends the page being asked. */
async function all(page: Page, store: string): Promise<Row[]> {
  for (let tries = 0; ; tries++) {
    try {
      return await readStore(page, store);
    } catch (e) {
      if (tries >= 3 || !String(e).includes('Execution context was destroyed')) throw e;
      await page.waitForLoadState();
    }
  }
}

async function readStore(page: Page, store: string): Promise<Row[]> {
  return page.evaluate(
    (name) =>
      new Promise<Row[]>((resolve, reject) => {
        const open = indexedDB.open('knightfall');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction([name], 'readonly').objectStore(name).getAll();
          get.onsuccess = () => {
            open.result.close();
            resolve(get.result as Row[]);
          };
          get.onerror = () => reject(get.error);
        };
      }),
    store,
  );
}

const rating = async (page: Page) => ((await all(page, 'kv')).find((r) => r.key === 'puzzleRating')?.value as { rating: number } | undefined)?.rating;
const synced = async (page: Page) => (await all(page, 'kv')).some((r) => r.key === 'sync');
const attemptIds = async (page: Page) => (await all(page, 'attempts')).map((a) => a.puzzleId).sort();
const customIds = async (page: Page) => (await all(page, 'customPuzzles')).map((p) => p.id).sort();

const attempt = (puzzleId: string, at: number) => ({ at, puzzleId, mode: 'rated', solved: true, puzzleRating: 1500, hintsUsed: 0, timeMs: 4000 });
const glicko = (n: number) => ({ key: 'puzzleRating', value: { rating: n, rd: 80, vol: 0.06 } });
const custom = (id: string, title: string) => ({
  id, title, fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', moves: ['e7e5'], opponentFirst: false, rating: 1000, themes: [],
  source: 'custom', createdAt: Date.now(), updatedAt: Date.now(), plays: 0, solves: 0,
});

/** Press Sync now on a fresh load of Settings (which also syncs by itself as it opens). */
async function syncNow(page: Page): Promise<void> {
  await visit(page, '/settings');
  const button = page.getByRole('button', { name: 'Sync now' });
  await button.click();
  await expect(button).toBeEnabled();
}

/** Open a page. The app may be loading itself again after a sync, which interrupts a navigation. */
async function visit(page: Page, path: string): Promise<void> {
  await expect(async () => {
    await page.goto(path);
  }).toPass({ timeout: 15_000 });
}

async function join(page: Page, code: string): Promise<void> {
  await page.getByRole('button', { name: 'I have a sync code' }).click();
  await page.getByLabel('Sync code').fill(code.toLowerCase().replace(/-/g, ' '));
  await page.getByRole('button', { name: 'Join', exact: true }).click();
}

test('an iPhone and a desktop keep the same progress', async ({ playwright }) => {
  const safari: Browser = await playwright.webkit.launch();
  const chrome: Browser = await playwright.chromium.launch({ channel: 'chrome' });
  const contexts: BrowserContext[] = [];
  const errors: string[] = [];
  const openOn = async (browser: Browser, name: string, options = {}) => {
    const context = await browser.newContext({ serviceWorkers: 'block', baseURL: test.info().project.use.baseURL ?? 'http://localhost:4174', ...options });
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.stack ?? e.message}`));
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Keep devices in sync' })).toBeVisible();
    return page;
  };
  try {
    const phone = await openOn(safari, 'phone', iphone);
    await makeReturning(phone);
    await put(phone, 'attempts', [attempt('first', Date.now() - 60_000)]);
    await put(phone, 'kv', [glicko(1600)]);
    await put(phone, 'customPuzzles', [custom('sync-a', 'Sync one'), custom('sync-b', 'Sync two')]);
    const { game, analysis } = sampleGame();
    await put(phone, 'games', [game]);
    await put(phone, 'analyses', [analysis]);
    await visit(phone, '/settings');
    await phone.getByRole('button', { name: 'Turn on sync' }).click();
    await expect(phone.getByText('Last synced just now')).toBeVisible();
    await phone.getByRole('button', { name: 'Show code' }).click();
    const code = (await phone.getByTestId('sync-code').innerText()).trim();
    expect(code).toMatch(/^([A-Z0-9]{4}-){3}[A-Z0-9]{4}$/);

    // A wrong code says so and changes nothing.
    const desktop = await openOn(chrome, 'desktop');
    const wrong = code.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
    await join(desktop, wrong);
    await expect(desktop.getByRole('alert')).toContainText('No synced progress was found for that code');
    expect(await synced(desktop)).toBe(false);

    // The desktop has nothing of its own, so it joins without a question.
    await visit(desktop, '/settings');
    await join(desktop, code);
    await expect(desktop.getByText('Progress synced')).toBeVisible();
    await expect.poll(() => attemptIds(desktop)).toEqual(['first']);
    expect(await rating(desktop)).toBe(1600);
    expect(await customIds(desktop)).toEqual(['sync-a', 'sync-b']);

    // A game review travels without its moves and is rebuilt from its evaluations, with the same labels.
    const labels = (row: Row | undefined) => (row?.report as typeof analysis.report | undefined)?.moves.map((m) => m.class);
    await expect.poll(async () => labels((await all(desktop, 'analyses'))[0])?.length, { timeout: 30_000 }).toBe(analysis.report.moves.length);
    const label = (list: string[] | undefined) => list?.map((c) => (c === 'book' ? 'opening' : c)).slice(8);
    expect(label(labels((await all(desktop, 'analyses'))[0]))).toEqual(label(labels(analysis as unknown as Row)));
    await visit(desktop, `/analysis/${game.key}`);
    await expect(desktop.getByRole('button', { name: /^Start Review/ }).filter({ visible: true }).first()).toBeVisible();
    // The phone keeps the full review it made.
    expect(labels((await all(phone, 'analyses'))[0])).toHaveLength(analysis.report.moves.length);

    // The panel fits the narrowest phones.
    await visit(desktop, '/settings');
    for (const width of [1366, 375, 320]) {
      await desktop.setViewportSize({ width, height: 800 });
      await desktop.getByRole('heading', { name: 'Keep devices in sync' }).scrollIntoViewIfNeeded();
      await desktop.screenshot({ path: test.info().outputPath(`panel-${width}.png`) });
      expect(await desktop.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `overflow at ${width}`).toBeLessThanOrEqual(0);
    }
    await desktop.setViewportSize({ width: 1280, height: 800 });

    // The desktop solves one; the phone gets it.
    await put(desktop, 'attempts', [attempt('second', Date.now())]);
    await put(desktop, 'kv', [glicko(1612)]);
    await syncNow(desktop);
    await expect(async () => {
      await visit(phone, '/settings');
      await expect.poll(() => attemptIds(phone), { timeout: 5000 }).toEqual(['first', 'second']);
    }).toPass({ timeout: 40_000 });
    expect(await rating(phone)).toBe(1612);

    // The phone deletes a custom puzzle; the desktop loses it too.
    await visit(phone, '/custom');
    await phone.locator('[data-puzzle-id="sync-a"]').getByRole('button', { name: 'Delete' }).click();
    await phone.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect.poll(() => customIds(phone)).toEqual(['sync-b']);
    await syncNow(phone);
    await expect(async () => {
      await visit(desktop, '/settings');
      await expect.poll(() => customIds(desktop), { timeout: 5000 }).toEqual(['sync-b']);
    }).toPass({ timeout: 40_000 });

    // Deleting the online copy turns sync off on the other device, which keeps its progress.
    await visit(phone, '/settings');
    await phone.getByRole('button', { name: 'Show code' }).click();
    await expect(phone.getByTestId('sync-code')).toBeVisible();
    await phone.getByRole('button', { name: 'Delete the online copy' }).click();
    await phone.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(phone.getByRole('button', { name: 'Turn on sync' })).toBeVisible();
    await visit(desktop, '/settings');
    await expect(desktop.getByRole('button', { name: 'Turn on sync' })).toBeVisible();
    expect(await attemptIds(desktop)).toEqual(['first', 'second']);
    expect(await customIds(desktop)).toEqual(['sync-b']);

    // Turning it on again makes a new code, which stays hidden until asked for.
    await phone.getByRole('button', { name: 'Turn on sync' }).click();
    await expect(phone.getByRole('button', { name: 'Show code' })).toBeVisible();
    await expect(phone.getByTestId('sync-code')).toHaveCount(0);

    expect(errors, 'uncaught page errors').toEqual([]);
  } finally {
    for (const c of contexts) await c.close().catch(() => {});
    await Promise.all([safari.close(), chrome.close()]);
  }
});
