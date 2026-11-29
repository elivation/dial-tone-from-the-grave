import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { readFileSync } from 'fs';
import path from 'path';

/** GLTFLoader reads a browser global when it meets a WebP texture. Geometry is all the tests need. */
(globalThis as unknown as { self: unknown }).self = globalThis;

/**
 * Tests that raycast or walk every vertex of the real model take 1 to 2 seconds on an idle
 * machine, so the 5 second default fails them when the full suite runs in parallel.
 */
export const REAL_MODEL_TEST_TIMEOUT = 60_000;

/** Loads the optimised phone model from disk, the way the browser would, without textures. */
export async function loadSourcePhone(): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const file = readFileSync(path.resolve(process.cwd(), 'public/models/we500.glb'));
  const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  return (await loader.parseAsync(bytes, '')).scene;
}
