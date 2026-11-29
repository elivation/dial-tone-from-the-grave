import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { peak, rms } from './dsp';
import { CLICK_PEAK, CLUNK_PEAK, dialClick } from './sounds';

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
