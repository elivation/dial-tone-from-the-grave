// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { preparePhone, type PreparedPhone } from './preparePhone';
import { LIFT, poseHandset, stepLift } from './handsetRig';
import { loadSourcePhone, REAL_MODEL_TEST_TIMEOUT } from './__fixtures__/loadSource';

const boxOf = (o: THREE.Object3D) => {
  o.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(o);
};
const named = (root: THREE.Object3D, name: string) => {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};

let phone: PreparedPhone;
beforeAll(async () => {
  phone = preparePhone(await loadSourcePhone());
}, 60_000);

describe('the handset rig on the real model', () => {
  it(
    '[Req 2.2] finds the handset, its plug and both cradle plungers by name in we500.glb',
    () => {
      expect(phone.handset.handset.name).toBe('Handset');
      expect(phone.handset.hooks.map((hook) => hook.name).sort()).toEqual([
        'Switch_Hook_L',
        'Switch_Hook_R',
      ]);
      // The plug where the cord meets the handset travels with it.
      expect(named(phone.object, 'Plug_Handset').parent).toBe(phone.handset.handset);
    },
    REAL_MODEL_TEST_TIMEOUT,
  );

  it(
    '[Req 2.2] lifted, the handset is up off the cradle and towards the camera, and the plungers pop up',
    () => {
      const restBox = boxOf(phone.handset.handset);
      const restHooks = phone.handset.hooks.map((hook) => boxOf(hook).min.y);
      poseHandset(phone.handset, 1);
      const liftedBox = boxOf(phone.handset.handset);
      // Clear of the cradle: even its lowest point has risen, and the far end is well up.
      expect(liftedBox.min.y).toBeGreaterThan(restBox.min.y + 0.01);
      expect(liftedBox.max.y).toBeGreaterThan(restBox.max.y + 0.03);
      expect(liftedBox.getCenter(new THREE.Vector3()).z).toBeGreaterThan(
        restBox.getCenter(new THREE.Vector3()).z + 0.01,
      );
      phone.handset.hooks.forEach((hook, i) =>
        expect(boxOf(hook).min.y).toBeCloseTo((restHooks[i] ?? 0) + LIFT.hookRise, 5),
      );
      poseHandset(phone.handset, 0);
      const back = boxOf(phone.handset.handset);
      expect(back.min.distanceTo(restBox.min)).toBeLessThan(1e-6);
      expect(back.max.distanceTo(restBox.max)).toBeLessThan(1e-6);
      phone.handset.hooks.forEach((hook, i) =>
        expect(boxOf(hook).min.y).toBeCloseTo(restHooks[i] ?? 0, 6),
      );
    },
    REAL_MODEL_TEST_TIMEOUT,
  );
});

describe('stepLift', () => {
  it('[Req 2.2] rises over LIFT.seconds when picked up, and settles back over the same time', () => {
    const half = stepLift(0, true, LIFT.seconds / 2, false);
    expect(half).toBeCloseTo(0.5, 6);
    expect(stepLift(half, true, LIFT.seconds, false)).toBe(1);
    expect(stepLift(1, false, LIFT.seconds / 2, false)).toBeCloseTo(0.5, 6);
    expect(stepLift(0.2, false, LIFT.seconds, false)).toBe(0);
  });

  it('[Req 9.4] with reduced motion it moves at once, whatever the frame time', () => {
    expect(stepLift(0, true, 0, true)).toBe(1);
    expect(stepLift(1, false, 0, true)).toBe(0);
  });
});
