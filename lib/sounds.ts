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

/** Loudest sample of the line noise. The old static peaked near 0.39, so this matches it. */
export const LINE_PEAK = 0.4;
/** Loudest sample of the whisper, which sits under the crackle. */
export const WHISPER_PEAK = 0.12;

const LINE_SECONDS = 4;
/** The whisper starts this long after the line goes dead, so the crackle is heard first. */
const WHISPER_AT_SECONDS = 0.35;

/**
 * Makes the end of a loop run into its start. The sound is made `fade` samples longer, and the
 * extra tail is faded into the head, so the last sample is followed by one that is near it.
 */
function seamless(long: Float32Array, length: number): Float32Array {
  const fade = long.length - length;
  const out = long.slice(0, length);
  for (let i = 0; i < fade; i++) {
    const weight = i / fade;
    out[i] = (long[i] ?? 0) * weight + (long[length + i] ?? 0) * (1 - weight);
  }
  return out;
}

/**
 * A dead line: a low hiss with sparse, irregular pops, four seconds that loop. The pops come at
 * 5 to 30 a second, the rate drifting every quarter second, and each is a short decaying burst of
 * noise of a different size, mostly small.
 */
export function lineCrackle(rate: number): Float32Array {
  const random = seededRandom(1998);
  const length = Math.ceil(rate * LINE_SECONDS);
  const tail = Math.ceil(rate * 0.02);
  const hiss = lowpass(whiteNoise(length + tail, random), rate, 3000);
  normalise(hiss, 0.1);
  const out = seamless(hiss, length);

  const rates = Array.from({ length: LINE_SECONDS * 4 }, () => 5 + random() * 25);
  let t = 0;
  for (;;) {
    t += -Math.log(1 - random()) / (rates[Math.min(rates.length - 1, Math.floor(t * 4))] ?? 15);
    if (t > LINE_SECONDS - 0.005) break;
    const size = 0.18 + 0.22 * random() ** 2;
    const decay = rate * (0.0003 + random() * 0.0009);
    const start = Math.round(t * rate);
    for (let i = 0; start + i < length && i < decay * 6; i++) {
      out[start + i] = (out[start + i] ?? 0) + size * (random() * 2 - 1) * Math.exp(-i / decay);
    }
  }
  normalise(out, LINE_PEAK);
  return out;
}

/**
 * Something breathing on the line. Noise is run through a bandpass whose centre drifts at random
 * round two vowel regions (about 500 Hz and 2 kHz), shaped by a slow irregular swell. There is no
 * pitch and no words: it is meant to be felt, not understood.
 */
export function whisper(rate: number): Float32Array {
  const random = seededRandom(1313);
  const seconds = 1.2;
  const length = Math.ceil(rate * seconds);
  const drift = (count: number) => Array.from({ length: count }, () => random());
  const slow1 = drift(8);
  const slow2 = drift(8);
  const at = (points: number[], t: number) => {
    const position = (t / seconds) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(position));
    const mix = position - i;
    return (points[i] ?? 0) * (1 - mix) + (points[i + 1] ?? 0) * mix;
  };
  const noise = whiteNoise(length, random);
  const first = sweptBandpass(noise, rate, (t) => 400 + 300 * at(slow1, t), 9);
  const second = sweptBandpass(noise, rate, (t) => 1600 + 900 * at(slow2, t), 7);
  const out = new Float32Array(length);
  const swell = drift(14);
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    const p = t / seconds;
    // A breath in and out, broken up by a few syllable sized dips.
    const window = Math.sin(Math.PI * p) ** 2;
    const syllables = 0.35 + 0.65 * at(swell, t);
    out[i] = ((first[i] ?? 0) + 0.6 * (second[i] ?? 0)) * window * syllables;
  }
  normalise(out, WHISPER_PEAK);
  fadeEnd(out, rate, 0.01);
  return out;
}

/** What the wrong number plays: the dead line, with a whisper breathing under it from a third of a second in. */
export function lineNoise(rate: number): Float32Array {
  const out = lineCrackle(rate);
  mixInto(out, whisper(rate), Math.round(rate * WHISPER_AT_SECONDS));
  // A whisper landing on the biggest pop could pass the line level by a hair, so the peak is clamped.
  return out.map((sample) => Math.max(-LINE_PEAK, Math.min(LINE_PEAK, sample)));
}
