import { test, expect } from '@playwright/test';

const OUT = 'assets-src/renders';
const SIZES = [
  { width: 1440, height: 712 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

// The camera glides in once the book lands, so the shot waits for it to settle.
for (const size of SIZES) {
  for (const section of ['business', 'white'] as const) {
    const name = `${section}-${size.width}x${size.height}`;
    test.describe(`the zoomed book, ${name}`, () => {
      test.use({ viewport: size, deviceScaleFactor: 2 });

      test(`[render] [Req 5.3] the open book is zoomed in, ${name}`, async ({ page }) => {
        test.setTimeout(240_000);
        const problems: string[] = [];
        page.on('pageerror', (e) => problems.push(e.message));
        await page.goto(`/dev/phone?book=${section}`);
        await page.waitForFunction(
          () => document.querySelector('[aria-hidden="true"].opacity-0') !== null,
          undefined,
          { timeout: 150_000 },
        );
        await page.waitForTimeout(2500);
        await page.screenshot({ path: `${OUT}/book-zoom-${name}.png` });
        expect(problems).toEqual([]);
      });
    });
  }
}
