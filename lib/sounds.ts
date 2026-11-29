/**
 * The sounds that are built as sample arrays in code, with no recordings. Each function returns
 * the finished waveform at its final level, so a WAV rendered from it is what the browser plays.
 * Randomness is seeded: the same seed always gives the same sound.
 */
import { bandpass, mixInto, normalise, seededRandom, whiteNoise } from './dsp';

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
