import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import * as THREE from 'three';
import { frameCamera } from './cameraFraming';
import { CAMERA_FOV } from './sceneConstants';

type Frame = (state: unknown, delta: number) => void;

const shared = vi.hoisted(() => ({
  camera: null as unknown,
  frames: [] as Array<(state: unknown, delta: number) => void>,
  reduced: false,
  size: { width: 1440, height: 712 },
}));

vi.mock('@react-three/fiber', () => ({
  useThree: (select: (state: unknown) => unknown) =>
    select({
      camera: shared.camera,
      size: shared.size,
      get: () => ({ scene: { fog: new THREE.FogExp2('#000000', 1) } }),
    }),
  useFrame: (callback: Frame) => {
    shared.frames = [callback];
  },
}));
vi.mock('@/lib/useReducedMotion', () => ({ usePrefersReducedMotion: () => shared.reduced }));

import { CameraRig } from './CameraRig';

const aspect = () => shared.size.width / shared.size.height;
const camera = () => shared.camera as THREE.PerspectiveCamera;
/** How far the camera is from where a framing puts it. */
const apartFrom = (bookOpen: boolean) =>
  camera().position.distanceTo(frameCamera(aspect(), CAMERA_FOV, bookOpen).position);

function glide(seconds: number) {
  for (let t = 0; t < seconds; t += 1 / 60) shared.frames[0]?.({}, 1 / 60);
}

beforeEach(() => {
  shared.camera = new THREE.PerspectiveCamera(CAMERA_FOV, aspect(), 0.005, 10);
  shared.reduced = false;
});

describe('CameraRig', () => {
  it('[Req 5.3] the camera glides in when the book opens and out when it closes', () => {
    const { rerender } = render(<CameraRig bookOpen={false} />);
    expect(apartFrom(false)).toBeLessThan(1e-6);

    rerender(<CameraRig bookOpen />);
    // Not there yet at the first frame, so it is a glide and not a jump.
    glide(1 / 60);
    expect(apartFrom(true)).toBeGreaterThan(0.01);
    glide(0.6);
    expect(apartFrom(true)).toBeLessThan(0.02);
    glide(2);
    expect(apartFrom(true)).toBeLessThan(1e-3);

    rerender(<CameraRig bookOpen={false} />);
    glide(3);
    expect(apartFrom(false)).toBeLessThan(1e-3);
  });

  it('[Req 5.3] the camera jumps in one step with reduced motion', () => {
    shared.reduced = true;
    const { rerender } = render(<CameraRig bookOpen={false} />);
    rerender(<CameraRig bookOpen />);
    expect(apartFrom(true)).toBeLessThan(1e-6);
    rerender(<CameraRig bookOpen={false} />);
    expect(apartFrom(false)).toBeLessThan(1e-6);
  });

  it('[Req 5.3] the camera does not move when the book stays as it is', () => {
    const { rerender } = render(<CameraRig bookOpen />);
    glide(3);
    const before = camera().position.clone();
    rerender(<CameraRig bookOpen />);
    glide(1);
    expect(camera().position.distanceTo(before)).toBeLessThan(1e-9);
  });
});
