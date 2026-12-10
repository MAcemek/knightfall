import { test, expect } from './fixtures.ts';
import { makeReturning } from './helpers.ts';

test('moving progress to another device with a one-time code', async ({ open }) => {
  // Ana's old device has a battle on record.
  const old = await open('Ana');
  await makeReturning(old.page);
  await old.page.goto('/settings');
  await old.page.getByRole('button', { name: 'Send to another device' }).click();
  const code = (await old.page.getByTestId('transfer-code').innerText()).trim();
  expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

  // Her new phone has nothing yet: it takes the progress without downloading a safety copy first.
  const fresh = await open('Newbie');
  await fresh.page.goto('/settings');
  await fresh.page.getByRole('button', { name: 'Receive from another device' }).click();
  await fresh.page.getByLabel('Transfer code').fill(code.toLowerCase().replace(/-/g, ' '));
  await fresh.page.getByRole('button', { name: 'Receive', exact: true }).click();
  const dialog = fresh.page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Replace all progress on this device?' })).toBeVisible();
  await expect(dialog).toContainText('Other device');
  await expect(dialog).not.toContainText('A backup of this device is downloaded first');
  await dialog.getByRole('button', { name: 'Replace progress' }).click();
  await expect(fresh.page.getByText('Progress restored')).toBeVisible();
  await fresh.page.goto('/battle');
  await expect(fresh.page.getByText('Old friend').first()).toBeVisible();

  // Once the progress is restored, the code stops working.
  await fresh.page.goto('/settings');
  await fresh.page.getByRole('button', { name: 'Receive from another device' }).click();
  await fresh.page.getByLabel('Transfer code').fill(code);
  await fresh.page.getByRole('button', { name: 'Receive', exact: true }).click();
  await expect(fresh.page.getByRole('alert')).toContainText('No progress is waiting under that code');
});
