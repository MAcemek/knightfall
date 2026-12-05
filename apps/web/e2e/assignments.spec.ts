import { devices, expect, test, type Browser } from '@playwright/test';
import { assignmentPuzzles, openPlayer, playSolution, type Player } from './helpers.ts';

/**
 * A club assignment between an iPhone leader (WebKit) and an Android member (Chrome). The member's result link first
 * lands in the leader's Safari, which on an iPhone keeps its storage apart from the app on the home screen, so it is
 * pasted into the app instead.
 */
test.setTimeout(180_000);

const { defaultBrowserType: _a, ...android } = devices['Pixel 7'];
const { defaultBrowserType: _i, ...iphone } = devices['iPhone 13'];

test('club assignment: an iPhone leader, an Android member, and a result link pasted into the app', async ({ playwright }) => {
  // Launched here (the project sets no channel, which a WebKit launch would refuse).
  const chrome: Browser = await playwright.chromium.launch({ channel: 'chrome' });
  const safari: Browser = await playwright.webkit.launch();
  const players: Player[] = [];
  try {
    const lea = await openPlayer(safari, 'Lea', iphone); // the app on Lea's home screen
    const max = await openPlayer(chrome, 'Max', android);
    players.push(lea, max);
    // Max's share sheet: the test keeps what he shares.
    await max.context.addInitScript(() => {
      navigator.share = async (data?: ShareData) => {
        (window as unknown as { __shared?: ShareData }).__shared = data;
      };
    });

    // Lea builds five mate-in-one puzzles and gets the link.
    await lea.page.goto('/train/assignments/new');
    await lea.page.getByPlaceholder('Forks, week 3').fill('Mates, week 1');
    await lea.page.getByRole('button', { name: 'Mate in 1', exact: true }).tap();
    await lea.page.getByRole('radiogroup', { name: 'Level' }).getByRole('radio', { name: 'Beginner' }).tap();
    await lea.page.getByRole('radiogroup', { name: 'How many' }).getByRole('radio', { name: '5', exact: true }).tap();
    await lea.page.getByRole('button', { name: 'Add puzzles' }).tap();
    await expect(lea.page.getByRole('heading', { name: 'Selected (5/20)' })).toBeVisible();
    await lea.page.getByRole('button', { name: 'Create link' }).tap();
    const link = await lea.page.getByLabel('Assignment link').inputValue();
    const puzzles = assignmentPuzzles(link);
    expect(puzzles).toHaveLength(5);

    // Max opens it on his Android phone, solves all five and sends his result.
    await max.page.goto(link);
    await expect(max.page.getByRole('heading', { name: 'Mates, week 1' })).toBeVisible();
    await max.page.getByRole('button', { name: 'Start' }).tap();
    for (const p of puzzles) {
      await playSolution(max.page, p);
      await max.page.getByRole('button', { name: /Next puzzle/ }).filter({ visible: true }).tap();
    }
    await expect(max.page.getByText('Solved 5/5')).toBeVisible();
    await max.page.getByRole('button', { name: 'Send result to Lea' }).tap();
    await expect.poll(() => max.page.evaluate(() => (window as unknown as { __shared?: ShareData }).__shared?.url ?? '')).toContain('/train/assignments/result#');
    const result = await max.page.evaluate(() => (window as unknown as { __shared: ShareData }).__shared.url!);

    // Lea taps it in a chat: it opens in Safari, which does not have her assignment, and says what to do.
    const leaSafari = await safari.newContext({ ...iphone, serviceWorkers: 'block' });
    const tab = await leaSafari.newPage();
    await tab.goto(result);
    await expect(tab.getByText('Could not add this result')).toBeVisible();
    await expect(tab.getByText(/paste it under Train, Club assignments/)).toBeVisible();
    await expect(tab.getByRole('button', { name: 'Copy this link' })).toBeVisible();
    await leaSafari.close();

    // She pastes it into the app: Max's result is added.
    await lea.page.goto('/train/assignments');
    await lea.page.getByLabel('Got an assignment or result link? Paste it here.').fill(`Max's result for "Mates, week 1" ${result}`);
    await lea.page.getByRole('button', { name: 'Open', exact: true }).tap();
    await expect(lea.page.getByText("Added Max's result")).toBeVisible();
    await expect(lea.page.getByText('Max', { exact: true })).toBeVisible();

    // Pasting something else says so.
    await lea.page.goto('/train/assignments');
    await lea.page.getByLabel('Got an assignment or result link? Paste it here.').fill('hello');
    await lea.page.getByRole('button', { name: 'Open', exact: true }).tap();
    await expect(lea.page.getByText('That is not an assignment or result link.')).toBeVisible();

    expect(players.flatMap((p) => p.pageErrors.map((e) => `${p.name}: ${e}`)), 'uncaught page errors').toEqual([]);
  } finally {
    for (const p of players) await p.context.close().catch(() => {});
    await Promise.all([chrome.close(), safari.close()]);
  }
});
