/**
 * Renders the generated sounds to WAV files so they can be listened to without the app.
 * Run: pnpm exec tsx scripts/audition-audio.ts
 * Files go to /tmp/dtftg-audio, outside the repo. The table printed at the end gives peak and
 * RMS for each, next to the existing dial tone and ring, so nothing is much louder than the rest.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bandpass, peak, rms, seededRandom, whiteNoise } from '../lib/dsp';
import {
  bellBurst,
  bookLand,
  dialClick,
  lineCrackle,
  lineNoise,
  pageLand,
  pageTurn,
  whisper,
} from '../lib/sounds';

const RATE = 48000;
const OUT = '/tmp/dtftg-audio';

type Entry = { name: string; note: string; data: Float32Array };

function wav(data: Float32Array): Buffer {
  const bytes = Buffer.alloc(44 + data.length * 2);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(36 + data.length * 2, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(RATE, 24);
  bytes.writeUInt32LE(RATE * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(data.length * 2, 40);
  data.forEach((sample, i) => {
    bytes.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + i * 2);
  });
  return bytes;
}

/** Puts each part at its start time, in seconds, in one buffer of the given length. */
function arrange(seconds: number, parts: Array<[at: number, data: Float32Array]>): Float32Array {
  const out = new Float32Array(Math.ceil(RATE * seconds));
  for (const [at, data] of parts) {
    const start = Math.round(at * RATE);
    data.forEach((sample, i) => {
      if (start + i < out.length) out[start + i] = (out[start + i] ?? 0) + sample;
    });
  }
  return out;
}

function sine(hz: number[], level: number, seconds: number): Float32Array {
  return Float32Array.from({ length: Math.ceil(RATE * seconds) }, (_, i) =>
    hz.reduce((sum, f) => sum + level * Math.sin((2 * Math.PI * f * i) / RATE), 0),
  );
}

/** The sounds that exist today, kept as the yardstick for level. */
function references(): Entry[] {
  const ringBurst = sine([400, 450], 0.25, 0.4);
  const random = seededRandom(1);
  const oldClick = bandpass(whiteNoise(Math.ceil(RATE * 0.005), random), RATE, 800, 2).map(
    (x) => x * 0.5,
  );
  const oldStatic = bandpass(whiteNoise(RATE * 2, seededRandom(2)), RATE, 2000, 0.5).map(
    (x, i) => x * (0.225 + 0.175 * Math.sin((2 * Math.PI * 9 * i) / RATE)),
  );
  return [
    {
      name: 'ref-old-static',
      note: 'the static before S1, 2 s (my filter, not the browser)',
      data: oldStatic,
    },
    { name: 'ref-dial-tone', note: 'existing dial tone, 1 s', data: sine([400], 0.3, 1) },
    {
      name: 'ref-ring',
      note: 'existing ringback, one double burst',
      data: arrange(1.2, [
        [0, ringBurst],
        [0.6, ringBurst],
      ]),
    },
    { name: 'ref-old-click', note: 'the click before D1, one pulse', data: oldClick },
  ];
}

function dialSounds(): Entry[] {
  const clicks = [1, 2, 3].map((seed) => dialClick(RATE, seed, false));
  const digit5 = arrange(
    0.7,
    Array.from({ length: 5 }, (_, i): [number, Float32Array] => [
      i * 0.1,
      dialClick(RATE, 10 + i, i === 4),
    ]),
  );
  return [
    { name: 'dial-click-a', note: 'one pulse, seed 1', data: clicks[0] as Float32Array },
    { name: 'dial-click-b', note: 'one pulse, seed 2', data: clicks[1] as Float32Array },
    { name: 'dial-click-c', note: 'one pulse, seed 3', data: clicks[2] as Float32Array },
    {
      name: 'dial-clunk',
      note: 'the last pulse, landing on the stop',
      data: dialClick(RATE, 1, true),
    },
    { name: 'dial-digit-5', note: 'five pulses at 10 a second, the last one lands', data: digit5 },
  ];
}

function bookSounds(): Entry[] {
  return [
    { name: 'book-land', note: 'the book drops onto the desk', data: bookLand(RATE, false) },
    { name: 'book-land-soft', note: 'the same, for reduced motion', data: bookLand(RATE, true) },
    { name: 'page-turn-forward', note: 'a page turned on, 0.7 s', data: pageTurn(RATE, 1, false) },
    { name: 'page-turn-back', note: 'a page turned back, 0.7 s', data: pageTurn(RATE, -1, false) },
    {
      name: 'page-turn-quick',
      note: 'the short swish for reduced motion',
      data: pageTurn(RATE, 1, true),
    },
    { name: 'page-land', note: 'the tick as a turned page settles', data: pageLand(RATE) },
    {
      name: 'page-turn-full',
      note: 'swish then tick, as in the app',
      data: arrange(0.9, [
        [0, pageTurn(RATE, 1, false)],
        [0.7, pageLand(RATE)],
      ]),
    },
  ];
}

function bellSounds(): Entry[] {
  const burst = bellBurst(RATE);
  return [
    { name: 'bell-burst', note: 'one 0.4 s burst of the incoming bell', data: burst },
    {
      name: 'bell-ring',
      note: 'the double ring on the 0.4, 0.2, 0.4 cadence, two rings',
      data: arrange(6.6, [
        [0, burst],
        [0.6, burst],
        [3, burst],
        [3.6, burst],
      ]),
    },
  ];
}

function lineSounds(): Entry[] {
  const wrongNumber = lineNoise(RATE).slice(0, RATE * 2);
  const pip = sine([400], 0.3, 0.15);
  return [
    { name: 'line-crackle', note: 'hiss and pops only, 4 s loop', data: lineCrackle(RATE) },
    { name: 'line-whisper', note: 'the whisper alone, 1.2 s', data: whisper(RATE) },
    {
      name: 'line-noise',
      note: 'what the engine loops: crackle with the whisper, 4 s',
      data: lineNoise(RATE),
    },
    {
      name: 'wrong-number',
      note: 'the 2 s of line noise, then the three pips, as in the app',
      data: arrange(2.9, [
        [0, wrongNumber],
        [2, pip],
        [2.3, pip],
        [2.6, pip],
      ]),
    },
  ];
}

/** RMS over the part of the file that is not near silence, so a short sound is not averaged with its gaps. */
function activeRms(data: Float32Array): number {
  const floor = peak(data) * 0.05;
  return rms(data.filter((sample) => Math.abs(sample) > floor));
}

const db = (value: number) => (value === 0 ? -Infinity : 20 * Math.log10(value)).toFixed(1);

mkdirSync(OUT, { recursive: true });
const entries = [
  ...references(),
  ...dialSounds(),
  ...bookSounds(),
  ...bellSounds(),
  ...lineSounds(),
];
console.log('file'.padEnd(34), 'secs', 'peak', 'dBFS', 'rms*', 'rms ', ' note');
for (const { name, note, data } of entries) {
  const file = join(OUT, `${name}.wav`);
  writeFileSync(file, wav(data));
  console.log(
    file.padEnd(34),
    (data.length / RATE).toFixed(2).padStart(4),
    peak(data).toFixed(3),
    db(peak(data)).padStart(5),
    activeRms(data).toFixed(3),
    rms(data).toFixed(3),
    ' ',
    note,
  );
}
console.log(
  '* rms* is the RMS over samples above 5 percent of the peak, so gaps do not dilute it.',
);
