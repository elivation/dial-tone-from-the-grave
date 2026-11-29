/**
 * Small signal helpers for building sounds as plain sample arrays. Keeping the sounds as arrays,
 * not live audio nodes, means the same code feeds the browser and the WAV audition script.
 */

/** A repeatable random number source (mulberry32). The same seed always gives the same run. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** White noise between -1 and 1. */
export function whiteNoise(length: number, random: () => number): Float32Array {
  return Float32Array.from({ length }, () => random() * 2 - 1);
}

type Coefficients = { b0: number; b1: number; b2: number; a1: number; a2: number };

function run(input: Float32Array, c: Coefficients): Float32Array {
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x0 = input[i] ?? 0;
    const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

/** A second order bandpass with unity gain at the centre (RBJ cookbook, the same filter the browser uses). */
export function bandpass(input: Float32Array, rate: number, hz: number, q: number): Float32Array {
  const w = (2 * Math.PI * hz) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  return run(input, {
    b0: alpha / a0,
    b1: 0,
    b2: -alpha / a0,
    a1: (-2 * Math.cos(w)) / a0,
    a2: (1 - alpha) / a0,
  });
}

/** A second order lowpass. */
export function lowpass(
  input: Float32Array,
  rate: number,
  hz: number,
  q = Math.SQRT1_2,
): Float32Array {
  const w = (2 * Math.PI * hz) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  return run(input, {
    b0: (1 - cos) / 2 / a0,
    b1: (1 - cos) / a0,
    b2: (1 - cos) / 2 / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  });
}

/** A second order highpass. */
export function highpass(
  input: Float32Array,
  rate: number,
  hz: number,
  q = Math.SQRT1_2,
): Float32Array {
  const w = (2 * Math.PI * hz) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  return run(input, {
    b0: (1 + cos) / 2 / a0,
    b1: -(1 + cos) / a0,
    b2: (1 + cos) / 2 / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  });
}

export function peak(data: Float32Array): number {
  let top = 0;
  for (const sample of data) top = Math.max(top, Math.abs(sample));
  return top;
}

export function rms(data: Float32Array): number {
  if (data.length === 0) return 0;
  let sum = 0;
  for (const sample of data) sum += sample * sample;
  return Math.sqrt(sum / data.length);
}

/** Scales the samples in place so the loudest one is exactly `target`. Silence is left alone. */
export function normalise(data: Float32Array, target: number): Float32Array {
  const top = peak(data);
  if (top === 0) return data;
  const scale = target / top;
  for (let i = 0; i < data.length; i++) data[i] = (data[i] ?? 0) * scale;
  return data;
}

/** Adds `part` into `into`, starting at sample `at`. Samples past the end are dropped. */
export function mixInto(into: Float32Array, part: Float32Array, at = 0): void {
  for (let i = 0; i < part.length && at + i < into.length; i++) {
    into[at + i] = (into[at + i] ?? 0) + (part[i] ?? 0);
  }
}

/**
 * A bandpass whose centre moves with time. `hzAt` is given the time in seconds. The coefficients
 * are worked out for every sample, which is slow for long sounds but fine for under a second.
 */
export function sweptBandpass(
  input: Float32Array,
  rate: number,
  hzAt: (seconds: number) => number,
  q: number,
): Float32Array {
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const w = (2 * Math.PI * hzAt(i / rate)) / rate;
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    const x0 = input[i] ?? 0;
    const y0 =
      (alpha / a0) * x0 -
      (alpha / a0) * x2 -
      ((-2 * Math.cos(w)) / a0) * y1 -
      ((1 - alpha) / a0) * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}
