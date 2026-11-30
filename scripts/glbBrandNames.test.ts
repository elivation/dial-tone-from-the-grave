/**
 * The phone model was made by a third party and its internal names carried a real phone company's
 * name. Product rule: no real brand names anywhere in the repo, including inside the GLB files.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { findBrandNames } from '@/lib/brandNames';

const BRAND_WORDS = /western[\s_-]*electric|bell[\s_-]*(system|telephone|labs)/i;
const GLBS = ['assets-src/phone/we500.glb', 'public/models/we500.glb'];

function glbStrings(file: string): string[] {
  const buf = readFileSync(path.resolve(process.cwd(), file));
  const jsonLen = buf.readUInt32LE(12);
  const json: unknown = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(json);
  return out;
}

describe.each(GLBS)('%s', (file) => {
  it('[Req 1] has no brand names in any node, mesh, material or image name', () => {
    const bad = glbStrings(file).filter((s) => BRAND_WORDS.test(s) || findBrandNames(s).length > 0);
    expect(bad.length).toBe(0);
  });
});
