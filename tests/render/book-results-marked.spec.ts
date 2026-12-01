import { test, expect } from '@playwright/test';
import {
  FIXTURE_BUSINESSES,
  FIXTURE_RESIDENTS,
} from '../../components/PhoneCanvas/__fixtures__/book';

const OUT = 'assets-src/renders';
test.use({ viewport: { width: 1440, height: 712 }, deviceScaleFactor: 3 });

/** Names that sort early in the alphabet, so the results land on the left page, where they were missed. */
const EARLY_NAMES = [
  'Abacus Geyser Rescue',
  'Bedford Drain and Pipe',
  'Calder Plumbing',
  'Dube Leak Detection',
];
const EARLY_SURNAMES = ['Abrams', 'Bester', 'Coetzee'];
const businesses = FIXTURE_BUSINESSES.map((b, n) => ({ ...b, name: EARLY_NAMES[n] ?? b.name }));
const residents = FIXTURE_RESIDENTS.map((r, n) => ({
  ...r,
  surname: EARLY_SURNAMES[n] ?? r.surname,
}));

const sessionFor = (section: 'business' | 'white') =>
  JSON.stringify({
    pages: [
      {
        id: 'p1',
        section,
        query: 'fixture search',
        results: section === 'business' ? businesses : residents,
        calledIds: [],
        dogEared: false,
      },
    ],
    current: 0,
    nextId: 2,
  });

for (const section of ['business', 'white'] as const) {
  test(`[render] the search results are marked on the open book, ${section} pages`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    await page.addInitScript((session) => {
      window.sessionStorage.setItem('dtftg_book', session);
    }, sessionFor(section));
    await page.goto('/');
    await page.mouse.click(4, 4);
    await page.waitForFunction(
      () => document.querySelector('[aria-hidden="true"].opacity-0') !== null,
      undefined,
      { timeout: 150_000 },
    );
    await page.getByRole('button', { name: 'Open the book' }).click();
    await page.waitForTimeout(2500);
    await page.screenshot({
      path: `${OUT}/book-results-marked-${section}-scene.png`,
      scale: 'css',
    });
    await page.screenshot({
      path: `${OUT}/book-results-marked-${section}-left.png`,
      clip: { x: 690, y: 385, width: 310, height: 180 },
    });
    await page.screenshot({
      path: `${OUT}/book-results-marked-${section}-right.png`,
      clip: { x: 900, y: 380, width: 330, height: 170 },
    });
    expect(problems).toEqual([]);
  });
}
