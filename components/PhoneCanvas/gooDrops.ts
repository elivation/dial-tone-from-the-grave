import * as THREE from 'three';
import type { DialGeometry } from './dialGeometry';
import { colourGoo, type HoleOpening } from './goo';
import { CARD_MARGIN, type DialPoint } from './gooDecals';
import { buildSpecks, type Speck } from './gooShapes';
import { seededRandom } from './noise';
import { GOO_SHAPE } from './sceneConstants';

/** Drops land at least this many hole radii from a hole's middle, so none sits in a pool... */
const NEAREST = 1.15;
/** ...and at most this many, so every one is still next to a hole. */
const FARTHEST = 1.9;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Places for drops of splatter in dial space, each beside a finger hole: outside the hole and
 * within about twice its radius of its middle. Never closer to the dial's axis than `keepOut`,
 * which is where the card is. Every site is out of every hole.
 */
export function dropSites({
  openings,
  count,
  keepOut,
  dialRadius,
  random,
}: {
  openings: HoleOpening[];
  count: number;
  keepOut: number;
  dialRadius: number;
  random: () => number;
}): DialPoint[] {
  const sites: DialPoint[] = [];
  for (let tries = 0; sites.length < count && tries < count * 20; tries++) {
    const opening = openings[Math.floor(random() * openings.length)];
    if (!opening) break;
    const t = random() * Math.PI * 2;
    // Squared, so most drops crowd the lip and a few fly further.
    const reach = opening.radius * lerp(NEAREST, FARTHEST, random() ** 2);
    const site = { x: opening.x + Math.cos(t) * reach, y: opening.y + Math.sin(t) * reach };
    const r = Math.hypot(site.x, site.y);
    if (r < keepOut || r > dialRadius * 0.97) continue;
    if (openings.some((o) => Math.hypot(site.x - o.x, site.y - o.y) < o.radius * NEAREST)) continue;
    sites.push(site);
  }
  return sites;
}

export type DropsInput = {
  dial: DialGeometry;
  wheel: THREE.Mesh;
  /** The wheel's goo group, still in world space. */
  group: THREE.Group;
  material: THREE.MeshPhysicalMaterial;
  openings: HoleOpening[];
  cardRadius: number;
};

/**
 * Small irregular drops of slime on the wheel's face beside the finger holes. They turn with the
 * wheel, as a flick of goo from a pool would. One mesh for all of them.
 */
export function addDrops({ dial, wheel, group, material, openings, cardRadius }: DropsInput): void {
  const { normal, uAx, rAx, centre } = dial;
  const random = seededRandom(67);
  const raycaster = new THREE.Raycaster();
  const into = normal.clone().negate();
  const sites = dropSites({
    openings,
    count: GOO_SHAPE.specks,
    keepOut: cardRadius + CARD_MARGIN,
    dialRadius: dial.radius,
    random,
  });
  const spots: Speck[] = [];
  for (const site of sites) {
    const above = centre
      .clone()
      .addScaledVector(uAx, site.x)
      .addScaledVector(rAx, site.y)
      .addScaledVector(normal, 0.02);
    raycaster.set(above, into);
    const hit = raycaster.intersectObject(wheel, false)[0];
    if (!hit) continue;
    // Flung away from its hole, so a tail points outwards from the middle of the dial.
    const away = hit.point.clone().sub(centre);
    away.addScaledVector(normal, -away.dot(normal));
    spots.push({
      point: hit.point.clone().addScaledVector(normal, 0.00002),
      normal: normal.clone(),
      radius: 0.00014 + 0.00026 * random() ** 1.5,
      tail: random() < 0.35 ? away.normalize() : null,
    });
  }
  const age = spots.map(() => lerp(0.1, 0.6, random()));
  const geometry = buildSpecks({ spots, seed: 9 });
  // Each speck is 21 vertices. Fresh drops, so they shine; a few have started to dry.
  colourGoo(geometry, (t, i) => Math.min(1, (age[Math.floor(i / 21)] ?? 0.3) + 0.3 * (1 - t)));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'goo-drops';
  mesh.userData['count'] = spots.length;
  mesh.receiveShadow = true;
  group.add(mesh);
}
