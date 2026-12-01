import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import * as THREE from 'three';
import { createRoot, extend, advance, type ReconcilerRoot } from '@react-three/fiber';
import { HandsetLift } from './HandsetLift';
import { rigHandset, type HandsetRig } from './handsetRig';

declare global {
  // React reads this flag to allow act() outside a test framework it recognises.
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

function stubRenderer() {
  const noop = () => {};
  return {
    render: noop,
    setSize: noop,
    setPixelRatio: noop,
    setClearColor: noop,
    dispose: noop,
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false, type: 0 },
    outputColorSpace: '',
    toneMapping: 0,
    xr: {
      enabled: false,
      addEventListener: noop,
      removeEventListener: noop,
      setAnimationLoop: noop,
    },
    getPixelRatio: () => 1,
    getSize: (target: THREE.Vector2) => target.set(100, 100),
    info: { autoReset: true, reset: noop },
    capabilities: { getMaxAnisotropy: () => 1 },
    setScissor: noop,
    setViewport: noop,
    setScissorTest: noop,
    getRenderTarget: () => null,
  };
}

/** A phone in miniature, with the parts of we500.glb the rig looks for, laid out the same way. */
function tinyPhone(): THREE.Group {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'Main_Body';
  root.add(body);
  const part = (name: string, size: [number, number, number], at: [number, number, number]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size));
    mesh.name = name;
    mesh.position.set(...at);
    body.add(mesh);
  };
  part('Handset', [0.19, 0.03, 0.04], [0.035, 0.08, -0.03]);
  part('Plug_Handset', [0.006, 0.006, 0.006], [-0.048, 0.07, -0.06]);
  part('Switch_Hook_L', [0.007, 0.01, 0.007], [0.005, 0.076, -0.043]);
  part('Switch_Hook_R', [0.007, 0.01, 0.007], [0.066, 0.076, -0.024]);
  root.updateMatrixWorld(true);
  return root;
}

let canvas: HTMLCanvasElement;
let root: ReconcilerRoot<HTMLCanvasElement> | undefined;
let rig: HandsetRig;
const restY = () => rig.handset.position.y;
let rest: number;

async function show(offHook: boolean) {
  await act(async () => {
    root ??= await createRoot(canvas).configure({
      gl: stubRenderer() as never,
      frameloop: 'never',
    });
    root?.render(<HandsetLift rig={rig} offHook={offHook} />);
  });
}
const frames = (...times: number[]) =>
  act(() => {
    times.forEach((time) => advance(time));
  });
const height = () => new THREE.Box3().setFromObject(rig.handset).max.y;

beforeEach(() => {
  extend(THREE as never);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  canvas = document.createElement('canvas');
  rig = rigHandset(tinyPhone());
  rest = restY();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
});

describe('HandsetLift', () => {
  it('[Req 2.2] leaves the handset on the cradle while the phone is on the hook', async () => {
    const before = height();
    await show(false);
    frames(10, 10.1, 10.5);
    expect(height()).toBeCloseTo(before, 9);
    expect(restY()).toBe(rest);
  });

  it('[Req 2.2] lifts the handset over a few frames when picked up, and settles it back on hang up', async () => {
    const before = height();
    await show(false);
    frames(10);
    await show(true);
    frames(10.05, 10.1);
    const partWay = height();
    expect(partWay).toBeGreaterThan(before);
    frames(10.5, 11, 11.5);
    const lifted = height();
    expect(lifted).toBeGreaterThan(partWay);
    await show(false);
    frames(12, 12.5, 13, 13.5);
    expect(height()).toBeCloseTo(before, 9);
  });

  describe('with reduced motion', () => {
    const original = window.matchMedia;
    beforeEach(() => {
      window.matchMedia = ((query: string) => ({
        matches: true,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia;
    });
    afterEach(() => {
      window.matchMedia = original;
    });

    it('[Req 9.4] moves the handset at once, with no frames in between', async () => {
      const before = height();
      await show(true);
      frames(10);
      const lifted = height();
      expect(lifted).toBeGreaterThan(before + 0.03);
      frames(10.01, 10.02);
      expect(height()).toBeCloseTo(lifted, 9);
      await show(false);
      frames(10.03);
      expect(height()).toBeCloseTo(before, 9);
    });
  });
});
