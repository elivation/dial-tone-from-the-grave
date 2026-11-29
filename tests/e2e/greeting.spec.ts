import { test, expect } from './quietPhone';
import {
  dial,
  mockNumberLookup,
  mockOperator,
  openPhone,
  spokenLines,
  stubSpeech,
} from './helpers';

test.describe.configure({ timeout: 90_000 });

test('[Req 3.5] the 1026 operator says the greeting aloud when the line connects', async ({
  page,
}) => {
  await mockOperator(page, [[{ type: 'done' }]]);
  await stubSpeech(page);
  await openPhone(page);
  await page.getByRole('button', { name: 'Unmute' }).click();
  await dial(page, '1026');
  await expect(page.getByRole('heading', { name: 'Speaking Clock' })).toBeVisible({
    timeout: 20_000,
  });
  await expect
    .poll(() => spokenLines(page))
    .toEqual(['At the third stroke, it will be later than you think.']);
});

test('[Req 3.5] a muted line shows the greeting as text and speaks nothing', async ({ page }) => {
  await mockOperator(page, [[{ type: 'done' }]]);
  await stubSpeech(page);
  await openPhone(page);
  await dial(page, '1026');
  await expect(page.getByRole('heading', { name: 'Speaking Clock' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole('log', { name: 'Conversation' })).toContainText(
    'At the third stroke',
  );
  expect(await spokenLines(page)).toEqual([]);
});

test('[Req 11.2] a listing ghost says its greeting aloud when it answers', async ({ page }) => {
  await mockNumberLookup(page);
  await mockOperator(page, [[{ type: 'done' }]]);
  await stubSpeech(page);
  await openPhone(page);
  await page.getByRole('button', { name: 'Unmute' }).click();
  await dial(page, '61001');
  await expect(page.getByRole('heading', { name: 'A ghost on the line' })).toBeVisible({
    timeout: 60_000,
  });
  await expect.poll(() => spokenLines(page)).toEqual(['Hello? The line is faint. Who is calling?']);
});
