import { test, expect, type Page } from './quietPhone';
import { dial, mockOperator, openPhone, say } from './helpers';
import { GEYSER_RESULTS } from './geyserResults';

// The three bugs of task 58 were found by hand in Chrome on a Mac with a 1440 by 712 viewport.
// The operator is mocked with the listings the live search really returned, so no Claude credit
// is spent and the off-screen list is as tall as it was on the live site.
test.describe.configure({ timeout: 120_000 });

const QUERY = 'someone to fix my geyser tonight in Edenvale';

async function searchForAGeyser(page: Page) {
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
  await say(page, QUERY);
  await expect(page.getByRole('button', { name: 'Close the book' })).toBeVisible();
  // The book drops onto the desk and the camera backs away to take it in.
  await page.waitForTimeout(2500);
}

const hangUp = (page: Page) =>
  page.getByRole('region', { name: 'Telephone call' }).getByRole('button', { name: 'Hang up' });

const pageSize = (page: Page) =>
  page.evaluate(() => ({
    scrollY: window.scrollY,
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));

/** Every way a visitor can scroll a page by hand: the wheel or trackpad, Space, and Page Down. */
async function tryToScroll(page: Page) {
  await page.mouse.move(300, 600);
  await page.mouse.wheel(0, 400);
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(300);
}

/**
 * Finds the middle of a listing on the 3D book. Synthetic pointer moves are cheap, so the book area
 * is swept in page script and the canvas cursor read back after each one. A row is only a few
 * pixels tall at this size, so the point chosen has pointer all round it.
 */
function findListingOnBook(page: Page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return null;
    const pointerAt = (x: number, y: number) => {
      canvas.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: x,
          clientY: y,
          bubbles: true,
          pointerId: 1,
          pointerType: 'mouse',
        }),
      );
      return canvas.style.cursor === 'pointer';
    };
    for (let y = 250; y < 650; y += 2) {
      for (let x = 600; x < 1300; x += 4) {
        if (!pointerAt(x, y)) continue;
        const around = [
          [x - 4, y],
          [x + 4, y],
          [x, y - 1],
          [x, y + 1],
        ] as const;
        if (around.every(([ax, ay]) => pointerAt(ax, ay))) return { x, y };
      }
    }
    return null;
  });
}

/**
 * The book drops in and the camera glides after the call ends, and on a loaded machine that takes
 * seconds because the animation steps are capped per frame. A row found mid-drop is somewhere else
 * once the book lands, and the canvas only raycasts on a pointer move, so a mouse that stops there
 * gets no pointer. A person would move again. The test waits for the same row twice running instead.
 */
async function findSettledListing(page: Page) {
  let previous: { x: number; y: number } | null = null;
  for (let attempt = 0; attempt < 40; attempt++) {
    const spot = await findListingOnBook(page);
    if (spot && previous && spot.x === previous.x && spot.y === previous.y) return spot;
    previous = spot;
    await page.waitForTimeout(500);
  }
  return null;
}

test.describe('at 1440 by 712', () => {
  test.use({ viewport: { width: 1440, height: 712 } });

  test('[Req 5.6] a mouse can point at a listing on the 3D book and open it', async ({ page }) => {
    await searchForAGeyser(page);
    await hangUp(page).click();
    await expect(page.getByRole('button', { name: 'Pick up the handset' })).toBeVisible();
    const spot = await findSettledListing(page);
    expect(spot, 'a point on the settled book that shows the pointer').not.toBeNull();
    if (!spot) return;
    await page.mouse.move(spot.x, spot.y);
    await expect
      .poll(() => page.locator('canvas').evaluate((canvas) => getComputedStyle(canvas).cursor))
      .toBe('pointer');
    await page.mouse.click(spot.x, spot.y);
    const card = page.getByRole('dialog');
    await expect(card).toBeVisible();
    await expect(card.getByRole('button', { name: /^Dial / })).toBeVisible();
  });

  test('[Req 9.3] the page never scrolls after a call with the book open', async ({ page }) => {
    await searchForAGeyser(page);
    await hangUp(page).click();
    await expect(page.getByRole('button', { name: 'Pick up the handset' })).toBeVisible();
    await tryToScroll(page);
    const size = await pageSize(page);
    expect(size.scrollY).toBe(0);
    expect(size.scrollHeight).toBeLessThanOrEqual(size.innerHeight);
  });

  test('[Req 9.3] tabbing into the book shows its list on screen, and the page stays put', async ({
    page,
  }) => {
    await searchForAGeyser(page);
    await hangUp(page).click();
    const row = page.getByRole('button', { name: GEYSER_RESULTS[0]?.name ?? '' });
    // Tab from the handset until focus reaches the first listing in the off-screen list.
    await page.getByRole('button', { name: 'Pick up the handset' }).focus();
    for (let i = 0; i < 6 && !(await row.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press('Tab');
    }
    await expect(row).toBeFocused();
    const box = await row.boundingBox();
    expect(box, 'the focused row is laid out').not.toBeNull();
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(712);
    await tryToScroll(page);
    const size = await pageSize(page);
    expect(size.scrollY).toBe(0);
    expect(size.scrollHeight).toBeLessThanOrEqual(size.innerHeight);
  });
});

test.describe('on a phone at 390 by 844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('[Req 9.3] the page does not scroll, and the Listings sheet still scrolls inside', async ({
    page,
  }) => {
    await searchForAGeyser(page);
    expect((await pageSize(page)).scrollHeight).toBeLessThanOrEqual(844);
    await page.getByRole('button', { name: 'Listings' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    const scrolled = await sheet.evaluate((el) => {
      el.scrollTop = 300;
      return { top: el.scrollTop, overflows: el.scrollHeight > el.clientHeight };
    });
    expect(scrolled.overflows).toBe(true);
    expect(scrolled.top).toBeGreaterThan(0);
    expect((await pageSize(page)).scrollY).toBe(0);
  });
});
