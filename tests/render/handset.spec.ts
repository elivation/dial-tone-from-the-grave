import { test, expect, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

const OUT = 'assets-src/renders';

async function shoot(page: Page, query: string, path: string) {
  await page.goto(`/dev/phone?${query}`);
  await page.waitForFunction(
    () => document.querySelector('[aria-hidden="true"].opacity-0') !== null,
    undefined,
    { timeout: 150_000 },
  );
  // The handset lifts over 0.35 s, the book drops over 0.6 s and the camera settles after it.
  await page.waitForTimeout(2500);
  return PNG.sync.read(await page.screenshot({ path }));
}

/** Share of pixels that changed by more than a small amount in any channel. */
function changed(a: PNG, b: PNG): number {
  let count = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const delta = Math.max(
      Math.abs((a.data[i] ?? 0) - (b.data[i] ?? 0)),
      Math.abs((a.data[i + 1] ?? 0) - (b.data[i + 1] ?? 0)),
      Math.abs((a.data[i + 2] ?? 0) - (b.data[i + 2] ?? 0)),
    );
    if (delta > 24) count += 1;
  }
  return count / (a.width * a.height);
}

const SIZES = [
  { width: 1440, height: 712 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

for (const size of SIZES) {
  const name = `${size.width}x${size.height}`;
  test.describe(`the handset at ${name}`, () => {
    test.use({ viewport: size });

    test(`[render] [Req 2.2] the handset lifts off the cradle when off the hook, at ${name}`, async ({
      page,
    }) => {
      test.setTimeout(240_000);
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.message));
      const onHook = await shoot(page, 'book=business', `${OUT}/handset-on-${name}.png`);
      const offHook = await shoot(
        page,
        'book=business&offhook=1',
        `${OUT}/handset-off-${name}.png`,
      );
      // The candle flickers and the dust drifts, so two on-hook frames already differ a little.
      // A lifted handset changes far more of the frame than that.
      const again = await shoot(
        page,
        'book=business',
        test.info().outputPath(`handset-on-again-${name}.png`),
      );
      const noise = changed(onHook, again);
      const lift = changed(onHook, offHook);
      expect(lift, `lift ${lift.toFixed(4)} against noise ${noise.toFixed(4)}`).toBeGreaterThan(
        Math.max(0.004, noise * 3),
      );
      expect(problems).toEqual([]);
    });
  });
}
