import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { TURN_SECONDS } from '@/components/PhoneCanvas/pageTurn';
import { highpass, peak, rms } from './dsp';
import {
  BELL_PEAK,
  BOOK_LAND_PEAK,
  CLICK_PEAK,
  CLUNK_PEAK,
  PAGE_LAND_PEAK,
  PAGE_TURN_PEAK,
  bellBurst,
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

/** The strength of one frequency in the samples (the Goertzel algorithm), to see which pitches are there. */
function strengthAt(data: Float32Array, rate: number, hz: number): number {
  const coefficient = 2 * Math.cos((2 * Math.PI * hz) / rate);
  let s1 = 0;
  let s2 = 0;
  for (const sample of data) {
    const s0 = sample + coefficient * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return Math.sqrt(s1 * s1 + s2 * s2 - coefficient * s1 * s2) / data.length;
}

describe('bellBurst', () => {
  it('[Req 12.2] is a struck bell of inharmonic partials round 900 Hz, under 0.35', () => {
    const bell = bellBurst(RATE);
    expect(peak(bell)).toBeGreaterThan(0.3);
    expect(peak(bell)).toBeLessThanOrEqual(BELL_PEAK + FLOAT32_SLACK);
    expect(BELL_PEAK).toBeLessThanOrEqual(0.35);
    const at = (hz: number) => strengthAt(bell, RATE, hz);
    expect(at(900)).toBeGreaterThan(at(1300) * 4);
    expect(at(900 * 2.4)).toBeGreaterThan(at(1300) * 2);
    // Not a harmonic series: nothing special at twice the base pitch.
    expect(at(900 * 2.4)).toBeGreaterThan(at(1800) * 2);
  });

  it('[Req 12.2] the clapper strikes about 18 times a second for 0.4 s, then the bell rings out', () => {
    const bell = bellBurst(RATE);
    // The highest partial dies fastest, so it shows each strike on its own.
    const bright = highpass(bell, RATE, 4500);
    expect(bell.length / RATE).toBeGreaterThan(0.55);
    expect(bell.length / RATE).toBeLessThan(0.8);
    const window = Math.ceil(RATE * 0.005);
    const onsets = [];
    for (let i = window; i < Math.ceil(RATE * 0.4); i += window) {
      const now = peak(bright.subarray(i, i + window));
      const before = peak(bright.subarray(i - window, i));
      if (now > before * 1.5 && now > 0.01) onsets.push(i / RATE);
    }
    expect(onsets.length).toBeGreaterThanOrEqual(6);
    expect(onsets.length).toBeLessThanOrEqual(9);
  });

  it('[Req 12.2] is repeatable and ends near zero', () => {
    expect(bellBurst(RATE)).toEqual(bellBurst(RATE));
    expect(Math.abs(bellBurst(RATE).at(-1) ?? 1)).toBeLessThan(0.005);
  });
});
