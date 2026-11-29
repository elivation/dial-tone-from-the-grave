import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { bandpass, lowpass, peak, rms, seededRandom } from './dsp';

describe('dsp', () => {
  it('[Req 8.2] the seeded random is repeatable, and stays between 0 and 1', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), (seed) => {
        const a = seededRandom(seed);
        const b = seededRandom(seed);
        for (let i = 0; i < 20; i++) {
          const value = a();
          expect(value).toBe(b());
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThan(1);
        }
      }),
    );
  });

  it('[Req 8.2] a bandpass keeps a tone at its centre and removes a tone far from it', () => {
    const rate = 48000;
    const tone = (hz: number) =>
      Float32Array.from({ length: rate / 4 }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
    const tail = (data: Float32Array) => data.slice(data.length / 2);
    const inBand = rms(tail(bandpass(tone(2000), rate, 2000, 2)));
    const outOfBand = rms(tail(bandpass(tone(200), rate, 2000, 2)));
    expect(inBand).toBeGreaterThan(0.6);
    expect(outOfBand).toBeLessThan(0.1);
  });

  it('[Req 8.2] a lowpass removes a tone far above its corner', () => {
    const rate = 48000;
    const tone = Float32Array.from({ length: rate / 4 }, (_, i) =>
      Math.sin((2 * Math.PI * 10000 * i) / rate),
    );
    expect(rms(lowpass(tone, rate, 1000).slice(6000))).toBeLessThan(0.02);
  });

  it('measures the peak and the RMS', () => {
    expect(peak(Float32Array.from([0.1, -0.4, 0.2]))).toBeCloseTo(0.4);
    expect(rms(Float32Array.from([1, -1, 1, -1]))).toBeCloseTo(1);
    expect(peak(new Float32Array(0))).toBe(0);
  });
});
