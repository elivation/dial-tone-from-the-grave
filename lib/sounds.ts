/**
 * The sounds that are built as sample arrays in code, with no recordings. Each function returns
 * the finished waveform at its final level, so a WAV rendered from it is what the browser plays.
 * Randomness is seeded: the same seed always gives the same sound.
 */
import {
  bandpass,
  lowpass,
  mixInto,
  normalise,
  seededRandom,
  sweptBandpass,
  whiteNoise,
} from './dsp';

/** Loudest sample of a dial click. The dial tone peaks at 0.3, so a click stays under it. */
export const CLICK_PEAK = 0.28;
/** Loudest sample of the click that lands the finger wheel against the stop. */
export const CLUNK_PEAK = 0.3;

const CLICK_SECONDS = 0.055;
const CLUNK_SECONDS = 0.09;

/** Fades the last few samples to zero so a buffer never ends on a step. */
function fadeEnd(data: Float32Array, rate: number, seconds = 0.002): void {
  const count = Math.min(data.length, Math.ceil(rate * seconds));
  for (let i = 0; i < count; i++) {
    const index = data.length - 1 - i;
    data[index] = (data[index] ?? 0) * (i / count);
  }
}

/**
 * One dial pulse: a 1.5 ms tick of noise round 1.5 to 3 kHz on top of a short low thump from the
 * body of the phone. The seed nudges the pitch, the weight and the level so ten pulses in a row
 * are not ten copies. `heavy` is the last pulse of a digit, when the wheel lands on its stop: a
 * lower, longer thump and a small rattle.
 */
export function dialClick(rate: number, seed: number, heavy: boolean): Float32Array {
  const random = seededRandom(seed * 7919 + (heavy ? 104729 : 1));
  const length = Math.ceil(rate * (heavy ? CLUNK_SECONDS : CLICK_SECONDS));
  const out = new Float32Array(length);

  const tickLength = Math.ceil(rate * 0.0015);
  const tickNoise = whiteNoise(tickLength + 64, random);
  const tick = bandpass(tickNoise, rate, 1500 + random() * 1500, 1.5);
  for (let i = 0; i < tickLength; i++) {
    tick[i] = (tick[i] ?? 0) * Math.exp((-4 * i) / tickLength);
  }
  mixInto(out, normalise(tick.subarray(0, tickLength), 1));

  const thumpHz = heavy ? 95 + random() * 25 : 150 + random() * 70;
  const thumpDecay = heavy ? 0.022 : 0.008;
  const thumpWeight = heavy ? 1.6 : 0.8 + random() * 0.3;
  const thump = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    thump[i] = thumpWeight * Math.sin(2 * Math.PI * thumpHz * t) * Math.exp(-t / thumpDecay);
  }
  mixInto(out, thump);

  if (heavy) {
    const rattleLength = Math.ceil(rate * 0.012);
    const rattle = bandpass(whiteNoise(rattleLength + 64, random), rate, 700, 1);
    for (let i = 0; i < rattleLength; i++) {
      rattle[i] = (rattle[i] ?? 0) * Math.exp((-5 * i) / rattleLength);
    }
    mixInto(out, normalise(rattle.subarray(0, rattleLength), 0.5), Math.ceil(rate * 0.006));
  }

  const top = heavy ? CLUNK_PEAK : CLICK_PEAK * (0.9 + random() * 0.1);
  normalise(out, top);
  fadeEnd(out, rate);
  return out;
}

/** Loudest sample of the book landing on the desk. */
export const BOOK_LAND_PEAK = 0.3;
/** Loudest sample of a page turn. Paper is quiet next to the dial tone, which peaks at 0.3. */
export const PAGE_TURN_PEAK = 0.2;
/** Loudest sample of the tick when a turned page lands. */
export const PAGE_LAND_PEAK = 0.12;

/** How long a page turn takes on screen, in seconds. Mirrors TURN_SECONDS in pageTurn.ts. */
const TURN_SECONDS = 0.7;
const QUICK_SECONDS = 0.14;

/**
 * The book dropping onto the desk: a low thump whose pitch falls from 110 to 70 Hz over 80 ms,
 * and 300 ms of lowpassed noise for the paper. `soft` is for reduced motion, where the book just
 * appears and the sound only has to say it arrived.
 */
export function bookLand(rate: number, soft: boolean): Float32Array {
  const random = seededRandom(31337);
  const length = Math.ceil(rate * 0.34);
  const out = new Float32Array(length);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    const hz = 70 + 40 * Math.exp(-t / 0.03);
    phase += (2 * Math.PI * hz) / rate;
    out[i] = Math.sin(phase) * Math.exp(-t / 0.08) * Math.min(1, t / 0.002);
  }
  const rustle = lowpass(whiteNoise(length, random), rate, 1400);
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    rustle[i] = (rustle[i] ?? 0) * Math.exp(-t / 0.09) * Math.min(1, t / 0.004);
  }
  mixInto(out, normalise(rustle, 0.45));
  normalise(out, soft ? BOOK_LAND_PEAK * 0.4 : BOOK_LAND_PEAK);
  fadeEnd(out, rate, 0.01);
  return out;
}

/**
 * A leaf of paper swung over: noise through a bandpass that sweeps up from about 1.5 kHz to 4 kHz
 * and back down to 1 kHz, loudest where the leaf moves fastest (the middle of a smoothstep turn).
 * Turning back sweeps a little lower. `quick` is a short soft swish for a page that swaps at once.
 */
export function pageTurn(rate: number, direction: 1 | -1, quick: boolean): Float32Array {
  const random = seededRandom(direction === 1 ? 4242 : 2424);
  const seconds = quick ? QUICK_SECONDS : TURN_SECONDS;
  const length = Math.ceil(rate * seconds);
  const tilt = direction === 1 ? 1 : 0.8;
  const sweep = (t: number) => {
    const p = t / seconds;
    const hz = p < 0.5 ? 1500 + 2500 * (p / 0.5) : 4000 - 3000 * ((p - 0.5) / 0.5);
    return hz * tilt;
  };
  const swept = sweptBandpass(whiteNoise(length, random), rate, sweep, 1.2);
  for (let i = 0; i < length; i++) {
    const p = i / length;
    // The slope of a smoothstep is 6p(1 - p): zero at both ends, so the swish fades in and out.
    swept[i] = (swept[i] ?? 0) * 6 * p * (1 - p);
  }
  normalise(swept, quick ? PAGE_TURN_PEAK * 0.5 : PAGE_TURN_PEAK);
  fadeEnd(swept, rate, 0.005);
  return swept;
}

/** The soft tick when a turned page settles: 3 ms of noise round 2.5 kHz over a very small thump. */
export function pageLand(rate: number): Float32Array {
  const random = seededRandom(777);
  const length = Math.ceil(rate * 0.04);
  const out = new Float32Array(length);
  const tickLength = Math.ceil(rate * 0.003);
  const tick = bandpass(whiteNoise(tickLength + 64, random), rate, 2500, 1.2);
  for (let i = 0; i < tickLength; i++) {
    tick[i] = (tick[i] ?? 0) * Math.exp((-4 * i) / tickLength);
  }
  mixInto(out, normalise(tick.subarray(0, tickLength), 1));
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    out[i] = (out[i] ?? 0) + 0.5 * Math.sin(2 * Math.PI * 180 * t) * Math.exp(-t / 0.008);
  }
  normalise(out, PAGE_LAND_PEAK);
  fadeEnd(out, rate);
  return out;
}

/** Loudest sample of the incoming bell. Brighter than a sine, so it is held under 0.35. */
export const BELL_PEAK = 0.35;

const BELL_HZ = 900;
/** Partial pitch as a multiple of the base, loudness, and decay time in seconds. Not a harmonic series, which is what makes it a bell. */
const BELL_PARTIALS = [
  [1, 1, 0.12],
  [2.4, 0.55, 0.07],
  [4.1, 0.35, 0.045],
  [5.8, 0.2, 0.03],
] as const;
const CLAPPER_HZ = 18;
const BURST_SECONDS = 0.4;
const RING_OUT_SECONDS = 0.25;

/**
 * One 0.4 s burst of the bell: the clapper strikes about 18 times a second, and each strike
 * sets four inharmonic partials ringing. The last strike rings out for a quarter of a second.
 */
export function bellBurst(rate: number): Float32Array {
  const random = seededRandom(9001);
  const out = new Float32Array(Math.ceil(rate * (BURST_SECONDS + RING_OUT_SECONDS)));
  for (let k = 0; k / CLAPPER_HZ < BURST_SECONDS; k++) {
    const start = Math.round((k / CLAPPER_HZ) * rate);
    const strength = 0.85 + random() * 0.3;
    for (const [ratio, weight, decay] of BELL_PARTIALS) {
      for (let i = 0; start + i < out.length; i++) {
        const t = i / rate;
        const decayed = Math.exp(-t / decay);
        if (decayed < 0.001) break;
        const envelope = decayed * Math.min(1, t / 0.0006);
        out[start + i] =
          (out[start + i] ?? 0) +
          strength * weight * envelope * Math.sin(2 * Math.PI * BELL_HZ * ratio * t);
      }
    }
  }
  normalise(out, BELL_PEAK);
  fadeEnd(out, rate, 0.005);
  return out;
}
