import { test, expect } from './fixtures.ts';
import { clubRace, expectPuzzle, joinClubByLink, lobbyRating, makeReturning, missPuzzle, puzzleAt, solvePuzzle } from './helpers.ts';

test('club race: lobby, same puzzles, live ranking, a late joiner, results and a new race', async ({ open }) => {
  const ana = await open('Ana');
  const ben = await open('Ben');

  // Ana opens a room; Ben joins through the share link. Both see two players, only Ana can start.
  await ana.page.getByRole('button', { name: 'Create room' }).click();
  const code = (await ana.page.getByTestId('club-code').innerText()).trim();
  expect(code).toMatch(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
  await joinClubByLink(ben, code);
  for (const p of [ana, ben]) await expect(p.page.getByRole('heading', { name: 'Players (2)' })).toBeVisible();
  await expect(ana.page.getByRole('button', { name: 'Start race' })).toBeVisible();
  await expect(ben.page.getByRole('button', { name: 'Start race' })).toHaveCount(0);
  await expect(ben.page.getByText('Waiting for the host to start the race…')).toBeVisible();

  // Ana starts. Both get the same first puzzle: the one the race seed prescribes.
  await ana.page.getByRole('button', { name: 'Start race' }).click();
  await expect(ana.page.getByTestId('my-score')).toBeVisible();
  await expect(ben.page.getByTestId('my-score')).toBeVisible();
  const { seed, settings } = clubRace(ana);
  const puzzles = [0, 1, 2, 3].map((i) => puzzleAt(seed, i, settings.level));
  await expectPuzzle(ana.page, 0, puzzles[0]);
  await expectPuzzle(ben.page, 0, puzzles[0]);

  // Ana solves one. Ben's live ranking shows her on 1.
  await solvePuzzle(ana.page, puzzles[0]);
  const anaRow = ben.page.getByTestId('club-ranking').getByRole('listitem').filter({ hasText: 'Ana' });
  await expect(anaRow.locator(':scope > span').last()).toHaveText('1');

  // Cai arrives mid-race and types the room code into Home's Battle card (the Battle page is not open yet): Play finds
  // the room, and he joins the race in progress from the first puzzle.
  const cai = await open('Cai');
  await makeReturning(cai.page);
  await cai.page.goto('/');
  await cai.page.getByLabel('Enter a code').fill('ZZZ-ZZ9');
  await cai.page.getByRole('button', { name: 'Play', exact: true }).click();
  // An unknown code is tried as a friend's code, which opens the Battle page: type the room code there.
  await expect(cai.page).toHaveURL(/\/battle/);
  // Home's own box is still there until the Battle page has loaded, and what is typed into it is lost.
  await expect(cai.page.getByRole('button', { name: 'Create room' })).toBeVisible();
  await expect(cai.page.getByText('No club room or player has that code.')).toBeVisible();
  await cai.page.getByLabel('Enter a code').fill(code);
  await cai.page.getByRole('button', { name: 'Play', exact: true }).click();
  await expectPuzzle(cai.page, 0, puzzles[0]);
  await expect(ben.page.getByTestId('club-ranking').getByRole('listitem').filter({ hasText: 'Cai' })).toBeVisible();

  // Ana strikes out (locked, the race goes on because others still play), then Ben, then Cai: the race is over.
  await expectPuzzle(ana.page, 1, puzzles[1]);
  for (let i = 1; i <= 3; i++) {
    await missPuzzle(ana.page, puzzles[i]);
    if (i < 3) await expectPuzzle(ana.page, i + 1, puzzles[i + 1]);
  }
  await expect(ana.page.getByText('Out of strikes')).toBeVisible();
  await expect(ana.page.getByText('Waiting for the race to finish…')).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await missPuzzle(ben.page, puzzles[i]);
    if (i < 2) await expectPuzzle(ben.page, i + 1, puzzles[i + 1]);
  }
  await expect(ben.page.getByText('Waiting for the race to finish…')).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await missPuzzle(cai.page, puzzles[i], { ends: i === 2 });
    if (i < 2) await expectPuzzle(cai.page, i + 1, puzzles[i + 1]);
  }
  await expect(ana.page.getByText('You won the race!')).toBeVisible();
  // Ben and Cai tie on 0 solved and 3 strikes: the earlier joiner ranks first.
  await expect(ben.page.getByText('You finished 2nd')).toBeVisible();
  await expect(cai.page.getByText('You finished 3rd')).toBeVisible();

  // Ben missed three puzzles: the results offer them for review, and Back to Battle returns to the results.
  await ben.page.getByRole('button', { name: 'Review puzzles · 3 missed' }).click();
  await expect(ben.page).toHaveURL(/\/battle\/review\/\d+/);
  await expect(ben.page.getByTestId('review-chips').getByRole('button')).toHaveCount(3);
  await ben.page.getByRole('link', { name: 'Back to Battle' }).click();
  await expect(ben.page.getByText('You finished 2nd')).toBeVisible();

  // Ana starts a new race: everyone, Cai included, is back in the lobby with three players.
  await ana.page.getByRole('button', { name: 'New race' }).click();
  for (const p of [ana, ben, cai]) {
    await expect(p.page.getByRole('heading', { name: 'Players (3)' })).toBeVisible();
    await expect(p.page.getByTestId('club-code')).toHaveText(code);
  }
  await expect(ana.page.getByRole('button', { name: 'Start race' })).toBeVisible();
  await expect(cai.page.getByRole('button', { name: 'Start race' })).toHaveCount(0);
  // The lobby shows this week's table from the races played on this device: Ana won the one just played.
  await expect(ana.page.getByTestId('club-leaderboard').getByRole('listitem').first()).toContainText('Ana');

  // A club race is casual: nobody's battle rating moved.
  for (const p of [ana, ben]) {
    await p.page.getByRole('button', { name: 'Leave room' }).click();
    await expect(lobbyRating(p.page)).toHaveText('1200');
  }
});
