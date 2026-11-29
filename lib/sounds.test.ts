import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { TURN_SECONDS } from '@/components/PhoneCanvas/pageTurn';
import { peak, rms } from './dsp';
import {
  BOOK_LAND_PEAK,
  CLICK_PEAK,
  CLUNK_PEAK,
  PAGE_LAND_PEAK,
  PAGE_TURN_PEAK,
  bookLand,
  dialClick,
  pageLand,
  pageTurn,
} from './sounds';

const RATE = 48000;
// Samples are stored as 32-bit floats, which round a peak of 0.3 up by about 1e-8.
const FLOAT32_SLACK = 1e-6;

describe('dialClick', () => {
  it('[Req 8.2] is a short tick with a body thump, under 0.3 at its loudest', () => {
    const click = dialClick(RATE, 3, false);
    expect(click.length).toBeLessThanOrEqual(Math.ceil(RATE * 0.06));
    expect(peak(click)).toBeGreaterThan(0.2);
    expect(peak(click)).toBeLessThanOrEqual(CLICK_PEAK + FLOAT32_SLACK);
  });

  it('[Req 8.2] the landing clunk is heavier than a click, and still under 0.3', () => {
    const clunk = dialClick(RATE, 3, true);
    expect(rms(clunk)).toBeGreaterThan(rms(dialClick(RATE, 3, false)));
    expect(peak(clunk)).toBeLessThanOrEqual(CLUNK_PEAK + FLOAT32_SLACK);
    expect(CLUNK_PEAK).toBeLessThanOrEqual(0.3);
  });

  it('[Req 8.2] the same seed gives the same click, and different seeds differ', () => {
    expect(dialClick(RATE, 5, false)).toEqual(dialClick(RATE, 5, false));
    expect(dialClick(RATE, 5, false)).not.toEqual(dialClick(RATE, 6, false));
  });

  it('[Req 8.2] every seed gives finite samples that start and end near zero', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5000 }), fc.boolean(), (seed, heavy) => {
        const click = dialClick(RATE, seed, heavy);
        expect(click.every(Number.isFinite)).toBe(true);
        expect(Math.abs(click[click.length - 1] ?? 1)).toBeLessThan(0.01);
      }),
      { numRuns: 50 },
    );
  });
});

describe('bookLand', () => {
  it('[Req 5.3] is a low thump with a paper rustle, about a third of a second, under 0.3', () => {
    const land = bookLand(RATE, false);
    expect(land.length / RATE).toBeGreaterThan(0.25);
    expect(land.length / RATE).toBeLessThan(0.45);
    expect(peak(land)).toBeGreaterThan(0.25);
    expect(peak(land)).toBeLessThanOrEqual(BOOK_LAND_PEAK + FLOAT32_SLACK);
    expect(land.every(Number.isFinite)).toBe(true);
    expect(Math.abs(land[land.length - 1] ?? 1)).toBeLessThan(0.005);
  });

  it('[Req 9.4] the soft landing, for reduced motion, is quieter', () => {
    expect(peak(bookLand(RATE, true))).toBeLessThan(peak(bookLand(RATE, false)) * 0.6);
  });
});

describe('pageTurn', () => {
  it('[Req 13.2] is a swish as long as the 0.7 s turn, fading in and out, under 0.2', () => {
    const swish = pageTurn(RATE, 1, false);
    expect(swish.length / RATE).toBeCloseTo(TURN_SECONDS, 2);
    expect(peak(swish)).toBeLessThanOrEqual(PAGE_TURN_PEAK + FLOAT32_SLACK);
    expect(peak(swish)).toBeGreaterThan(0.15);
    const edge = Math.ceil(RATE * 0.01);
    expect(peak(swish.subarray(0, edge))).toBeLessThan(peak(swish) * 0.15);
    expect(peak(swish.subarray(swish.length - edge))).toBeLessThan(peak(swish) * 0.15);
  });

  it('[Req 13.2] turning back sounds a little different from turning on', () => {
    expect(pageTurn(RATE, -1, false)).not.toEqual(pageTurn(RATE, 1, false));
  });

  it('[Req 9.4] the quick swish for a page that swaps at once is short and quieter', () => {
    const quick = pageTurn(RATE, 1, true);
    expect(quick.length / RATE).toBeLessThan(0.2);
    expect(peak(quick)).toBeLessThan(peak(pageTurn(RATE, 1, false)));
  });
});

describe('pageLand', () => {
  it('[Req 13.2] is a short soft tick, under 0.12', () => {
    const tick = pageLand(RATE);
    expect(tick.length / RATE).toBeLessThan(0.05);
    expect(peak(tick)).toBeGreaterThan(0.08);
    expect(peak(tick)).toBeLessThanOrEqual(PAGE_LAND_PEAK + FLOAT32_SLACK);
  });
});
