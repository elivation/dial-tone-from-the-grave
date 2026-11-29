import { test, expect } from './quietPhone';
import { openPhone } from './helpers';

test.describe.configure({ timeout: 90_000 });

test('[Req 8.7] picking up with the sound off shows a nudge once, and its button turns the sound on', async ({
  page,
}) => {
  await openPhone(page);
  const nudge = page.getByRole('complementary', { name: 'Sound' });
  await expect(nudge).toContainText('The line is quiet.');
  await nudge.getByRole('button', { name: 'Turn sound on' }).click();
  await expect(nudge).toBeHidden();
  await expect(page.getByRole('button', { name: 'Mute', exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Pick up the handset' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Dial a number.' })).toBeVisible({
    timeout: 60_000,
  });
  await expect(nudge).toBeHidden();
});

test('[Req 8.7] the nudge can be dismissed and does not come back this session', async ({
  page,
}) => {
  await openPhone(page);
  const nudge = page.getByRole('complementary', { name: 'Sound' });
  await nudge.getByRole('button', { name: 'Not now' }).click();
  await expect(nudge).toBeHidden();
  await page.getByRole('button', { name: 'Hang up' }).click();
  await page.getByRole('button', { name: 'Pick up the handset' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Dial a number.' })).toBeVisible();
  await expect(nudge).toBeHidden();
});
