import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { dropSites } from './gooDrops';
import { seededRandom } from './noise';
import type { HoleOpening } from './goo';

const openings: HoleOpening[] = Array.from({ length: 10 }, (_, i) => {
  const t = (i / 10) * Math.PI * 2;
  return {
    degrees: (t * 180) / Math.PI,
    x: Math.cos(t) * 0.02,
    y: Math.sin(t) * 0.02,
    radius: 0.0045,
  };
});

describe('dropSites', () => {
  it('[Req 1.1] puts every drop beside a hole: out of every pool, and within two radii of one', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5000 }), (seed) => {
        const sites = dropSites({
          openings,
          count: 40,
          keepOut: 0.012,
          dialRadius: 0.029,
          random: seededRandom(seed),
        });
        expect(sites.length).toBeGreaterThan(0);
        for (const s of sites) {
          const nearest = Math.min(
            ...openings.map((o) => Math.hypot(s.x - o.x, s.y - o.y) / o.radius),
          );
          expect(nearest).toBeGreaterThanOrEqual(1.15 - 1e-9);
          expect(nearest).toBeLessThanOrEqual(1.9 + 1e-9);
          expect(Math.hypot(s.x, s.y)).toBeGreaterThanOrEqual(0.012);
        }
      }),
      { numRuns: 50 },
    );
  });
  it('[Req 1.1] never places more than asked for', () => {
    const sites = dropSites({
      openings,
      count: 8,
      keepOut: 0.012,
      dialRadius: 0.029,
      random: seededRandom(3),
    });
    expect(sites.length).toBeLessThanOrEqual(8);
  });
});
