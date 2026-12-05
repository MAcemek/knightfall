import { devices, expect, test, type Browser } from '@playwright/test';
import {
  clubRace, expectPlaying, expectPuzzle, friendCode, invitation, joinClubByLink, mark, missPuzzle, openPlayer, puzzleAt, sendChallenge, solvePuzzle,
  waitForMessage, type Player,
} from './helpers.ts';

/**
 * An Android phone (Chrome) and an iPhone (WebKit, Safari's engine) play each other: a friend battle and a club race,
 * with reactions sent both ways on the end screens.
 */
test.setTimeout(180_000);

const { defaultBrowserType: _a, ...android } = devices['Pixel 7'];
const { defaultBrowserType: _i, ...iphone } = devices['iPhone 13'];

test('an Android phone and an iPhone: friend battle, club race and reactions both ways', async ({ playwright }) => {
  // Launched here (the project sets no channel, which a WebKit launch would refuse).
  const browser: Browser = await playwright.chromium.launch({ channel: 'chrome' });
  const safari: Browser = await playwright.webkit.launch();
  const players: Player[] = [];
  try {
    const andy = await openPlayer(browser, 'Andy', android);
    const iris = await openPlayer(safari, 'Iris', iphone);
    players.push(andy, iris);

    // Iris (iPhone) challenges Andy (Android) with his code.
    const andySince = mark(andy);
    await sendChallenge(iris.page, await friendCode(andy));
    await expect(invitation(andy.page)).toContainText('Iris');
    await invitation(andy.page).getByRole('button', { name: 'Accept' }).click();
    const matched = await waitForMessage(andy, 'matched', { since: andySince });
    await expectPlaying(andy, iris);
    const puzzles = [0, 1, 2].map((i) => puzzleAt(matched.seed, i, matched.settings?.level));
    await expectPuzzle(andy.page, 0, puzzles[0]);
    await expectPuzzle(iris.page, 0, puzzles[0]);

    // Iris solves one, Andy sees it; Andy strikes out behind her and the battle ends.
    await solvePuzzle(iris.page, puzzles[0]);
    await expect(andy.page.getByTestId('opp-score')).toHaveText('1');
    for (let i = 0; i < 3; i++) {
      await missPuzzle(andy.page, puzzles[i], { ends: i === 2 });
      if (i < 2) await expectPuzzle(andy.page, i + 1, puzzles[i + 1]);
    }
    await expect(iris.page.getByText('Victory!')).toBeVisible();
    await expect(andy.page.getByText('Defeat')).toBeVisible();

    // Reactions both ways: iPhone to Android, then Android to iPhone.
    await iris.page.getByRole('button', { name: 'Send GG' }).tap();
    await expect(andy.page.getByTestId('reaction-bubble').filter({ hasText: 'Iris: GG' })).toContainText('🤝');
    await andy.page.getByRole('button', { name: 'Send GG' }).tap();
    await expect(iris.page.getByTestId('reaction-bubble').filter({ hasText: 'Andy: GG' })).toContainText('🤝');

    // A club room: Andy creates it, Iris joins with the link, both strike out, and they react on the results.
    await andy.page.getByRole('button', { name: 'Back to lobby' }).tap();
    await iris.page.getByRole('button', { name: 'Back to lobby' }).tap();
    await andy.page.getByRole('button', { name: 'Create room' }).tap();
    const code = (await andy.page.getByTestId('club-code').innerText()).trim();
    await joinClubByLink(iris, code);
    for (const p of [andy, iris]) await expect(p.page.getByRole('heading', { name: 'Players (2)' })).toBeVisible();
    await andy.page.getByRole('button', { name: 'Start race' }).tap();
    await expect(iris.page.getByTestId('my-score')).toBeVisible();
    const race = clubRace(andy);
    const racePuzzles = [0, 1, 2, 3].map((i) => puzzleAt(race.seed, i, race.settings.level));
    await expectPuzzle(andy.page, 0, racePuzzles[0]);
    await expectPuzzle(iris.page, 0, racePuzzles[0]);
    // Andy solves one, then strikes out; the race goes on until Iris strikes out too.
    await solvePuzzle(andy.page, racePuzzles[0]);
    for (let i = 1; i <= 3; i++) {
      await expectPuzzle(andy.page, i, racePuzzles[i]);
      await missPuzzle(andy.page, racePuzzles[i]);
    }
    for (let i = 0; i < 3; i++) {
      await expectPuzzle(iris.page, i, racePuzzles[i]);
      await missPuzzle(iris.page, racePuzzles[i], { ends: i === 2 });
    }
    await expect(andy.page.getByText('You won the race!')).toBeVisible();
    await expect(iris.page.getByText('You finished 2nd')).toBeVisible();
    await andy.page.getByRole('button', { name: 'Send GG' }).tap();
    await expect(iris.page.getByTestId('reaction-bubble').filter({ hasText: 'Andy: GG' })).toContainText('🤝');
    await iris.page.getByRole('button', { name: 'Send GG' }).tap();
    await expect(andy.page.getByTestId('reaction-bubble').filter({ hasText: 'Iris: GG' })).toContainText('🤝');

    expect(players.flatMap((p) => p.pageErrors.map((e) => `${p.name}: ${e}`)), 'uncaught page errors').toEqual([]);
  } finally {
    for (const p of players) await p.context.close().catch(() => {});
    await Promise.all([browser.close(), safari.close()]);
  }
});
