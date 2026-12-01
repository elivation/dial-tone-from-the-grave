import type { Locator } from '@playwright/test';
import { test, expect } from './quietPhone';
import { dial, mockOperator, openPhone, say } from './helpers';
import { GEYSER_RESULTS } from './geyserResults';

test.describe.configure({ timeout: 120_000 });

const SIZES = [
  { width: 1440, height: 712 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

/** On screen, and the thing a finger or pointer would reach at its centre, not something on top. */
async function expectUsable(
  target: Locator,
  viewport: { width: number; height: number },
  { clickable = true } = {},
) {
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  expect(box, 'laid out').not.toBeNull();
  if (!box) return;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  if (!clickable) return;
  const reached = await target.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return top !== null && (el === top || el.contains(top));
  });
  expect(reached, 'nothing sits on top of it').toBe(true);
}

for (const size of SIZES) {
  test.describe(`with the book open at ${size.width} by ${size.height}`, () => {
    test.use({ viewport: size });

    test('[Req 5.3] the call controls stay on screen and usable while the camera is zoomed on the book', async ({
      page,
    }, testInfo) => {
      await mockOperator(page, [
        [
          { type: 'tool_start', tool: 'search_businesses', query: 'geyser repair Edenvale' },
          { type: 'tool_result', results: GEYSER_RESULTS },
          { type: 'delta', text: 'Sithole Hot Water, in Edenvale. They work by candlelight.' },
          { type: 'done' },
        ],
      ]);
      await openPhone(page);
      await dial(page, '1023');
      await expect(page.getByRole('heading', { name: 'Directory Enquiries' })).toBeVisible({
        timeout: 20_000,
      });
      await say(page, 'someone to fix my geyser tonight in Edenvale');
      await expect(page.getByRole('button', { name: 'Close the book' })).toBeVisible();
      // The book drops in and the camera glides after it.
      await page.waitForTimeout(2500);
      await page.screenshot({
        path: testInfo.outputPath(`zoom-call-${size.width}x${size.height}.png`),
      });

      const call = page.getByRole('region', { name: 'Telephone call' });
      await expectUsable(call.getByRole('button', { name: 'Hang up' }), size);
      await expectUsable(page.getByRole('button', { name: 'Close the book' }), size);
      // The number is only shown, it takes no clicks, so it only has to be on screen.
      await expectUsable(page.getByRole('status', { name: 'Dialled number' }), size, {
        clickable: false,
      });
      if (size.width < 768) {
        await expectUsable(page.getByRole('button', { name: 'Listings' }), size);
      }
    });
  });
}
