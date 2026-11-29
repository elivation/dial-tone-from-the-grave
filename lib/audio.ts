/**
 * Every sound in the game, made with the Web Audio API. No audio files.
 * See design.md "Audio Design".
 */
import { bellBurst, bookLand, dialClick, pageLand, pageTurn } from './sounds';

/** Session storage key for the mute choice. */
export const MUTE_KEY = 'dtftg_muted';

const DIAL_TONE_HZ = 400;
const RING_HZ = [400, 450] as const;
const BUSY_HZ = 400;
const PIP_HZ = 400;

/** How long, in seconds, each looping cadence is scheduled ahead. Calls and busy signals are far shorter. */
const RING_CYCLES = 12;
const BUSY_CYCLES = 60;
/** On and off times in seconds. The ring is a double burst, then a long gap. */
const RING_CADENCE = [
  [0.4, 0.2],
  [0.4, 2],
] as const;
const BUSY_CADENCE = [[0.375, 0.375]] as const;
const PIP_CADENCE = [[0.15, 0.15]] as const;
const PIP_COUNT = 3;

/** How many different clicks there are before the pattern repeats. */
const CLICK_VARIANTS = 12;
/** Every tone fades in and out over this long, in seconds, so a switch on or off never clicks. */
const EDGE_SECONDS = 0.006;
const STATIC_SECONDS = 2;
const STATIC_LEVEL = { low: 0.05, high: 0.4 };

/** What the dial knows about a pulse. The last one of a digit lands the wheel on its stop. */
export type DialPulse = { last: boolean };

type Cadence = ReadonlyArray<readonly [on: number, off: number]>;
type Playing = { stop: () => void };
type Sound = 'dialTone' | 'ring' | 'bell' | 'busy' | 'static' | 'pageTurn';

export type AudioEngineOptions = {
  /** Makes the audio context. Returns null where Web Audio does not exist. */
  createContext?: () => AudioContext | null;
  /** Where the mute choice is kept for the session. Null if there is none. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
};

function defaultContext(): AudioContext | null {
  return typeof AudioContext === 'undefined' ? null : new AudioContext();
}

function defaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    // Some privacy settings make session storage throw on access.
    return null;
  }
}

/**
 * The phone's sound. The audio context is made on first use, starts muted, and wakes on the
 * first pointer or key press. Muting turns the master gain to 0 and leaves the sounds running,
 * so unmuting is instant. Sound ignores prefers-reduced-motion: only the mute toggle controls it.
 */
export class AudioEngine {
  private readonly createContext: () => AudioContext | null;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted: boolean;
  private readonly playing = new Map<Sound, Playing>();
  private readonly muteListeners = new Set<() => void>();
  private readonly clickBuffers = new Map<string, AudioBuffer>();
  private readonly shotBuffers = new Map<string, AudioBuffer>();
  private clickCount = 0;
  private noiseBuffer: AudioBuffer | null = null;

  constructor({
    createContext = defaultContext,
    storage = defaultStorage(),
  }: AudioEngineOptions = {}) {
    this.createContext = createContext;
    this.storage = storage;
    this.muted = this.readMuted();
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** Mutes or unmutes, and remembers the choice for the session. Unmuting is a user action, so it also wakes the audio. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      this.storage?.setItem(MUTE_KEY, String(muted));
    } catch {
      // The choice still holds for this page. It just is not remembered.
    }
    if (!muted) this.ready();
    if (this.master) this.master.gain.value = muted ? 0 : 1;
    this.muteListeners.forEach((listener) => listener());
  }

  /** Calls the listener whenever the mute choice is set. Returns a function that stops the calls. */
  onMuteChange(listener: () => void): () => void {
    this.muteListeners.add(listener);
    return () => void this.muteListeners.delete(listener);
  }

  /** Wakes the audio on the first pointer press or key press, which browsers need before they allow sound. */
  unlockOnFirstInteraction(target: EventTarget = window): () => void {
    const events = ['pointerdown', 'keydown'];
    const remove = () => events.forEach((e) => target.removeEventListener(e, unlock));
    const unlock = () => {
      remove();
      this.ready();
    };
    events.forEach((e) => target.addEventListener(e, unlock));
    return remove;
  }

  startDialTone(): void {
    this.loop('dialTone', (ctx, out) => {
      const mix = this.gain(ctx, 0, out);
      const tones = this.oscillators(ctx, [DIAL_TONE_HZ], mix);
      mix.gain.setValueAtTime(0, ctx.currentTime);
      mix.gain.linearRampToValueAtTime(0.3, ctx.currentTime + EDGE_SECONDS);
      return () => this.fadeOut(ctx, mix, tones);
    });
  }
  stopDialTone(): void {
    this.end('dialTone');
  }

  startRingTone(): void {
    this.loop('ring', (ctx, out) => {
      const mix = this.gain(ctx, 0, out);
      const tones = this.oscillators(ctx, RING_HZ, mix);
      this.schedule(mix.gain, 0.25, RING_CADENCE, RING_CYCLES, ctx.currentTime, tones);
      return () => this.fadeOut(ctx, mix, tones);
    });
  }
  stopRingTone(): void {
    this.end('ring');
  }

  /**
   * The phone ringing by itself: a struck bell on the same 0.4, 0.2, 0.4, 2 s cadence as the
   * ringback, which stays the 400 and 450 Hz exchange tone. Each burst is its own buffer source.
   */
  startBell(): void {
    this.loop('bell', (ctx, out) => {
      const level = this.gain(ctx, 1, out);
      let buffer = this.shotBuffers.get('bell');
      if (!buffer) {
        buffer = this.bufferOf(ctx, bellBurst(ctx.sampleRate));
        this.shotBuffers.set('bell', buffer);
      }
      const sources: AudioBufferSourceNode[] = [];
      let t = ctx.currentTime;
      for (let cycle = 0; cycle < RING_CYCLES; cycle++) {
        for (const [on, off] of RING_CADENCE) {
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(level);
          source.start(t);
          sources.push(source);
          t += on + off;
        }
      }
      return () => {
        const now = ctx.currentTime;
        const end = now + EDGE_SECONDS;
        this.safely(() => {
          level.gain.cancelScheduledValues(now);
          level.gain.setValueAtTime(level.gain.value, now);
          level.gain.linearRampToValueAtTime(0, end);
        });
        for (const source of sources) this.safely(() => source.stop(end));
      };
    });
  }
  stopBell(): void {
    this.end('bell');
  }

  startBusyTone(): void {
    this.loop('busy', (ctx, out) => {
      const mix = this.gain(ctx, 0, out);
      const tones = this.oscillators(ctx, [BUSY_HZ], mix);
      this.schedule(mix.gain, 0.3, BUSY_CADENCE, BUSY_CYCLES, ctx.currentTime, tones);
      return () => this.fadeOut(ctx, mix, tones);
    });
  }
  stopBusyTone(): void {
    this.end('busy');
  }

  /** Three quick pips, then silence. Plays once and stops itself. */
  playDisconnectedTone(): void {
    const ready = this.ready();
    if (!ready) return;
    const { ctx, out } = ready;
    const mix = this.gain(ctx, 0, out);
    const tones = this.oscillators(ctx, [PIP_HZ], mix);
    this.schedule(mix.gain, 0.3, PIP_CADENCE, PIP_COUNT, ctx.currentTime, tones);
  }

  /**
   * One dial pulse: a tick and a thump from lib/sounds.ts, one buffer source. Each click is a
   * little different, in a repeating pattern of twelve. The last pulse of a digit is the clunk.
   */
  click(pulse: DialPulse = { last: false }): void {
    const ready = this.ready();
    if (!ready) return;
    const { ctx, out } = ready;
    const seed = this.clickCount++ % CLICK_VARIANTS;
    const key = `${pulse.last ? 'clunk' : 'click'}${seed}`;
    let buffer = this.clickBuffers.get(key);
    if (!buffer) {
      buffer = this.bufferOf(ctx, dialClick(ctx.sampleRate, seed, pulse.last));
      this.clickBuffers.set(key, buffer);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(out);
    source.start();
  }

  /** The book hitting the desk. `soft` is for reduced motion, where the book appears with no drop. */
  bookLand(soft = false): void {
    const ready = this.ready();
    if (ready) this.shot(ready, `bookLand${soft}`, (rate) => bookLand(rate, soft));
  }

  /**
   * The swish of a page turning. A turn that starts while another is still sounding cuts it short,
   * with a quick fade, instead of stacking. `quick` is the short version for a page that swaps at once.
   */
  pageTurn(direction: 1 | -1, quick = false): void {
    const ready = this.ready();
    if (!ready) return;
    this.end('pageTurn');
    const { ctx, out } = ready;
    const level = ctx.createGain();
    level.connect(out);
    const source = this.shot({ ctx, out: level }, `pageTurn${direction}${quick}`, (rate) =>
      pageTurn(rate, direction, quick),
    );
    const handle: Playing = {
      stop: () => {
        const now = ctx.currentTime;
        this.safely(() => {
          level.gain.cancelScheduledValues(now);
          level.gain.setValueAtTime(level.gain.value, now);
          level.gain.linearRampToValueAtTime(0, now + EDGE_SECONDS);
          source.stop(now + EDGE_SECONDS);
        });
      },
    };
    this.playing.set('pageTurn', handle);
    source.onended = () => {
      if (this.playing.get('pageTurn') === handle) this.playing.delete('pageTurn');
    };
  }

  /** The small tick when a turned page settles. */
  pageLand(): void {
    const ready = this.ready();
    if (ready) this.shot(ready, 'pageLand', pageLand);
  }

  /** Crackling static: looping noise whose level wobbles between 0.05 and 0.4 at 7 to 12 Hz. */
  startStatic(): void {
    this.loop('static', (ctx, out) => {
      this.noiseBuffer ??= this.noise(ctx, STATIC_SECONDS);
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.loop = true;
      const crackle = ctx.createGain();
      const middle = (STATIC_LEVEL.low + STATIC_LEVEL.high) / 2;
      crackle.gain.value = middle;
      source
        .connect(this.bandpass(ctx, 2000, 0.5))
        .connect(crackle)
        .connect(out);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 7 + Math.random() * 5;
      const depth = ctx.createGain();
      depth.gain.value = middle - STATIC_LEVEL.low;
      lfo.connect(depth).connect(crackle.gain);
      source.start();
      lfo.start();
      return () => {
        this.safely(() => source.stop());
        this.safely(() => lfo.stop());
      };
    });
  }
  stopStatic(): void {
    this.end('static');
  }

  stopAll(): void {
    for (const sound of [...this.playing.keys()]) this.end(sound);
  }

  private readMuted(): boolean {
    try {
      return this.storage?.getItem(MUTE_KEY) !== 'false';
    } catch {
      return true;
    }
  }

  /** The audio context and the master gain, made on first use and woken if it is asleep. Null if there is no Web Audio. */
  private ready(): { ctx: AudioContext; out: GainNode } | null {
    if (!this.context) {
      const ctx = this.createContext();
      if (!ctx) return null;
      this.context = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(ctx.destination);
    }
    if (this.context.state === 'suspended') {
      // Without a user gesture the browser refuses. That is fine: the next gesture wakes it.
      void this.context.resume().catch(() => {});
    }
    return this.master ? { ctx: this.context, out: this.master } : null;
  }

  /** Starts a sound that plays until stopped. A sound already playing is left alone. */
  private loop(name: Sound, start: (ctx: AudioContext, out: GainNode) => () => void): void {
    if (this.playing.has(name)) return;
    const ready = this.ready();
    if (!ready) return;
    this.playing.set(name, { stop: start(ready.ctx, ready.out) });
  }

  private end(name: Sound): void {
    this.playing.get(name)?.stop();
    this.playing.delete(name);
  }

  private gain(ctx: AudioContext, level: number, to: AudioNode): GainNode {
    const node = ctx.createGain();
    node.gain.value = level;
    node.connect(to);
    return node;
  }

  private bandpass(ctx: AudioContext, hz: number, q: number): BiquadFilterNode {
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = hz;
    filter.Q.value = q;
    return filter;
  }

  private oscillators(ctx: AudioContext, hz: readonly number[], to: AudioNode) {
    const nodes = hz.map((frequency) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = frequency;
      osc.connect(to);
      osc.start();
      return osc;
    });
    return {
      nodes,
      stop: () => nodes.forEach((osc) => this.safely(() => osc.stop())),
    };
  }

  /**
   * Switches the gain on and off along the cadence, from `from`, for `cycles` repeats. The tones
   * are told to stop when it ends, so a schedule can never play on for ever.
   */
  private schedule(
    gain: AudioParam,
    level: number,
    cadence: Cadence,
    cycles: number,
    from: number,
    tones: { nodes: OscillatorNode[] },
  ): void {
    gain.setValueAtTime(0, from);
    let t = from;
    for (let i = 0; i < cycles; i++) {
      for (const [on, off] of cadence) {
        // The ramps keep the cadence: each burst starts at t and is silent again at t + on.
        gain.setValueAtTime(0, t);
        gain.linearRampToValueAtTime(level, t + EDGE_SECONDS);
        gain.setValueAtTime(level, t + on - EDGE_SECONDS);
        gain.linearRampToValueAtTime(0, t + on);
        t += on + off;
      }
    }
    for (const osc of tones.nodes) osc.stop(t);
  }

  /** Plays a sound made in lib/sounds.ts once, keeping the buffer for next time. */
  private shot(
    { ctx, out }: { ctx: AudioContext; out: AudioNode },
    key: string,
    make: (rate: number) => Float32Array,
  ): AudioBufferSourceNode {
    let buffer = this.shotBuffers.get(key);
    if (!buffer) {
      buffer = this.bufferOf(ctx, make(ctx.sampleRate));
      this.shotBuffers.set(key, buffer);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(out);
    source.start();
    return source;
  }

  private bufferOf(ctx: AudioContext, samples: Float32Array): AudioBuffer {
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.getChannelData(0).set(samples);
    return buffer;
  }

  /** Brings a tone down over a few milliseconds, then stops its oscillators, so hanging up does not click. */
  private fadeOut(ctx: AudioContext, mix: GainNode, tones: { nodes: OscillatorNode[] }): void {
    const now = ctx.currentTime;
    const end = now + EDGE_SECONDS;
    this.safely(() => {
      mix.gain.cancelScheduledValues(now);
      mix.gain.setValueAtTime(mix.gain.value, now);
      mix.gain.linearRampToValueAtTime(0, end);
    });
    for (const osc of tones.nodes) this.safely(() => osc.stop(end));
  }

  private noise(ctx: AudioContext, seconds: number): AudioBuffer {
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** Stopping a node that has already ended can throw in some browsers. */
  private safely(action: () => void): void {
    try {
      action();
    } catch {
      // Already stopped.
    }
  }
}

let shared: AudioEngine | null = null;

/** The one engine for the page, made on first use so it never runs on the server. */
export function getAudioEngine(): AudioEngine {
  shared ??= new AudioEngine();
  return shared;
}
