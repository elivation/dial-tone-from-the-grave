import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AudioEngine, MUTE_KEY } from './audio';

type Call = { value: number; time: number };

class FakeParam {
  value = 0;
  sets: Call[] = [];
  ramps: Call[] = [];
  cancelled: number[] = [];
  linearRampToValueAtTime(value: number, time: number) {
    this.ramps.push({ value, time });
    return this;
  }
  cancelScheduledValues(time: number) {
    this.cancelled.push(time);
    return this;
  }
  setValueAtTime(value: number, time: number) {
    this.sets.push({ value, time });
    return this;
  }
}

class FakeNode {
  frequency = new FakeParam();
  gain = new FakeParam();
  Q = new FakeParam();
  type = '';
  buffer: { length: number; sampleRate: number } | null = null;
  loop = false;
  started: number | null = null;
  stopped: number | null = null;
  to: Array<FakeNode | FakeParam> = [];
  constructor(readonly kind: 'oscillator' | 'gain' | 'source' | 'filter') {}
  connect<T extends FakeNode | FakeParam>(target: T) {
    this.to.push(target);
    return target;
  }
  disconnect() {}
  start(when = 0) {
    this.started = when;
  }
  stop(when = 0) {
    this.stopped = when;
  }
}

class FakeContext {
  state: 'running' | 'suspended' = 'running';
  currentTime = 10;
  sampleRate = 8000;
  destination = new FakeNode('gain');
  nodes: FakeNode[] = [];
  resume = vi.fn(() => Promise.resolve());
  private make(kind: FakeNode['kind']) {
    const node = new FakeNode(kind);
    this.nodes.push(node);
    return node;
  }
  createOscillator() {
    return this.make('oscillator');
  }
  createGain() {
    return this.make('gain');
  }
  createBiquadFilter() {
    return this.make('filter');
  }
  createBufferSource() {
    return this.make('source');
  }
  createBuffer(_channels: number, length: number, sampleRate: number) {
    const data = new Float32Array(length);
    return { length, sampleRate, getChannelData: () => data };
  }
  of(kind: FakeNode['kind']) {
    return this.nodes.filter((n) => n.kind === kind);
  }
}

class FakeStorage {
  items = new Map<string, string>();
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

let ctx: FakeContext;
let storage: FakeStorage;
let created: number;

function makeEngine(options: { storage?: FakeStorage | null; noAudio?: boolean } = {}) {
  return new AudioEngine({
    createContext: () => {
      if (options.noAudio) return null;
      created++;
      return ctx as unknown as AudioContext;
    },
    storage: options.storage === undefined ? storage : options.storage,
  });
}

const reaches = (node: FakeNode, target: FakeNode, seen = new Set<FakeNode>()): boolean => {
  if (node === target) return true;
  if (seen.has(node)) return false;
  seen.add(node);
  return node.to.some((n) => n instanceof FakeNode && reaches(n, target, seen));
};

/** Each burst of a cadence: when it starts and when it is silent again, in seconds from the start. */
const bursts = (mixer: FakeNode) => {
  const ups = mixer.gain.ramps.filter((r) => r.value > 0);
  const downs = mixer.gain.ramps.filter((r) => r.value === 0);
  return ups.map((up, i) => ({
    on: +(up.time - 0.006 - 10).toFixed(3),
    off: +((downs[i]?.time ?? NaN) - 10).toFixed(3),
  }));
};

/** The gain the sound passes through before the master gain. */
const masterOf = () => ctx.of('gain')[0] as FakeNode;

beforeEach(() => {
  ctx = new FakeContext();
  storage = new FakeStorage();
  created = 0;
});

describe('AudioEngine mute and set-up', () => {
  it('[Req 8.7] starts muted, and makes no audio context until a sound is needed', () => {
    const engine = makeEngine();
    expect(engine.isMuted()).toBe(true);
    expect(created).toBe(0);
    engine.click();
    expect(created).toBe(1);
    expect(masterOf().gain.value).toBe(0);
  });

  it('[Req 8.7] setMuted(false) lifts the master gain to 1, and setMuted(true) sets it back to 0', () => {
    const engine = makeEngine();
    engine.setMuted(false);
    expect(engine.isMuted()).toBe(false);
    expect(masterOf().gain.value).toBe(1);
    engine.setMuted(true);
    expect(masterOf().gain.value).toBe(0);
  });

  it('[Req 8.7] tells listeners when the mute choice changes, until they unsubscribe', () => {
    const engine = new AudioEngine({ createContext: () => null, storage: null });
    const listener = vi.fn();
    const off = engine.onMuteChange(listener);
    engine.setMuted(false);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    engine.setMuted(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('[Req 8.7] remembers the choice for the session, and reads it back', () => {
    makeEngine().setMuted(false);
    expect(storage.getItem(MUTE_KEY)).toBe('false');
    expect(makeEngine().isMuted()).toBe(false);
    makeEngine().setMuted(true);
    expect(storage.getItem(MUTE_KEY)).toBe('true');
    expect(makeEngine().isMuted()).toBe(true);
  });

  it('[Req 8.7] treats anything but a saved "false" as muted', () => {
    storage.setItem(MUTE_KEY, 'banana');
    expect(makeEngine().isMuted()).toBe(true);
  });

  it('[Req 8.7] still works when session storage is not available', () => {
    const engine = makeEngine({ storage: null });
    expect(engine.isMuted()).toBe(true);
    engine.setMuted(false);
    expect(engine.isMuted()).toBe(false);
  });

  it('[Req 8.7] creates the context and wakes it on the first pointer or key press, once', () => {
    const engine = makeEngine();
    ctx.state = 'suspended';
    const target = new EventTarget();
    engine.unlockOnFirstInteraction(target);
    target.dispatchEvent(new Event('pointerdown'));
    expect(created).toBe(1);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    target.dispatchEvent(new Event('keydown'));
    expect(ctx.resume).toHaveBeenCalledTimes(1);
  });

  it('wakes a suspended context before playing, and carries on if that fails', () => {
    const engine = makeEngine();
    ctx.state = 'suspended';
    ctx.resume.mockImplementation(() => Promise.reject(new Error('needs a gesture')));
    expect(() => engine.startDialTone()).not.toThrow();
    expect(ctx.resume).toHaveBeenCalled();
  });

  it('does nothing, without throwing, in a browser with no Web Audio', () => {
    const engine = makeEngine({ noAudio: true });
    expect(() => {
      engine.startDialTone();
      engine.startRingTone();
      engine.startBusyTone();
      engine.playDisconnectedTone();
      engine.startStatic();
      engine.click();
      engine.stopAll();
      engine.setMuted(false);
    }).not.toThrow();
  });

  it('[Req 8.8] ignores prefers-reduced-motion: sound is only the mute toggle', () => {
    const matchMedia = vi.fn(() => ({ matches: true }));
    vi.stubGlobal('matchMedia', matchMedia);
    const engine = makeEngine();
    engine.setMuted(false);
    engine.click();
    expect(matchMedia).not.toHaveBeenCalled();
    expect(ctx.of('source')).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});

describe('AudioEngine sounds', () => {
  it('[Req 8.3] dial tone is a 400 Hz sine, and stops when told to', () => {
    const engine = makeEngine();
    engine.startDialTone();
    const [tone] = ctx.of('oscillator') as [FakeNode];
    expect(tone.type).toBe('sine');
    expect(tone.frequency.value).toBe(400);
    expect(tone.started).not.toBeNull();
    engine.stopDialTone();
    expect(tone.stopped).not.toBeNull();
  });

  it('starting a sound that is already playing does not stack a second one', () => {
    const engine = makeEngine();
    engine.startDialTone();
    engine.startDialTone();
    expect(ctx.of('oscillator')).toHaveLength(1);
  });

  // Changed for task 53 (Q1): the gain no longer jumps at each edge, it ramps over EDGE seconds.
  // The cadence is the same: a burst starts at its time, and is silent again when it ends.
  it('[Req 8.4] ring tone mixes 400 and 450 Hz, 400 ms on, 200 off, 400 on, 2 s off', () => {
    makeEngine().startRingTone();
    const oscillators = ctx.of('oscillator');
    expect(oscillators.map((o) => o.frequency.value).sort()).toEqual([400, 450]);
    const mixer = ctx.of('gain').find((g) => g.gain.ramps.length > 0) as FakeNode;
    expect(bursts(mixer).slice(0, 3)).toEqual([
      { on: 0, off: 0.4 },
      { on: 0.6, off: 1 },
      { on: 3, off: 3.4 },
    ]);
    expect(mixer.gain.ramps[0]?.value).toBe(0.25);
  });

  it('[Req 8.6] busy tone is 400 Hz, 375 ms on and 375 ms off', () => {
    makeEngine().startBusyTone();
    const [tone] = ctx.of('oscillator') as [FakeNode];
    expect(tone.frequency.value).toBe(400);
    const mixer = ctx.of('gain').find((g) => g.gain.ramps.length > 0) as FakeNode;
    expect(bursts(mixer).slice(0, 3)).toEqual([
      { on: 0, off: 0.375 },
      { on: 0.75, off: 1.125 },
      { on: 1.5, off: 1.875 },
    ]);
  });

  it('[Req 8.5] disconnected tone is three 400 Hz pips, 150 ms on and 150 ms off, then silence', () => {
    makeEngine().playDisconnectedTone();
    const [tone] = ctx.of('oscillator') as [FakeNode];
    expect(tone.frequency.value).toBe(400);
    const mixer = ctx.of('gain').find((g) => g.gain.ramps.length > 0) as FakeNode;
    expect(bursts(mixer)).toEqual([
      { on: 0, off: 0.15 },
      { on: 0.3, off: 0.45 },
      { on: 0.6, off: 0.75 },
    ]);
    expect(tone.stopped).toBeCloseTo(10.9, 6);
  });

  it('[Req 8.3] tones fade in and out over a few milliseconds, so no edge clicks', () => {
    const engine = makeEngine();
    engine.startDialTone();
    const mixer = ctx.of('gain').find((g) => g.gain.ramps.length > 0) as FakeNode;
    expect(mixer.gain.value).toBe(0);
    expect(mixer.gain.ramps[0]).toEqual({ value: 0.3, time: 10.006 });
    const [tone] = ctx.of('oscillator') as [FakeNode];
    engine.stopDialTone();
    expect(mixer.gain.ramps[1]).toEqual({ value: 0, time: 10.006 });
    expect(tone.stopped).toBeCloseTo(10.006, 6);
  });

  it('[Req 8.4] every ramp in a cadence is a few milliseconds long, and none is a step', () => {
    makeEngine().startRingTone();
    const mixer = ctx.of('gain').find((g) => g.gain.ramps.length > 0) as FakeNode;
    for (const ramp of mixer.gain.ramps.filter((r) => r.value > 0)) {
      expect(mixer.gain.sets.some((s) => Math.abs(s.time - (ramp.time - 0.006)) < 1e-9)).toBe(true);
    }
  });

  // Changed for task 53 (D1), at the owner's request: the old spec (5 ms of noise through an 800 Hz
  // Q 2 bandpass at gain 0.5) peaked near 0.11 and played the same waveform every pulse. The click is
  // now a seeded tick and thump built in lib/sounds.ts. One source per pulse is kept, so the
  // 10 pulses per second timing and the end to end click count are unchanged.
  it('[Req 8.2] a dial click is one buffer source, played once, straight to the master gain', () => {
    makeEngine().click();
    const sources = ctx.of('source');
    expect(sources).toHaveLength(1);
    const [source] = sources as [FakeNode];
    expect(source.started).not.toBeNull();
    expect(source.loop).toBe(false);
    expect(source.to).toContain(masterOf());
    expect(ctx.of('filter')).toHaveLength(0);
  });

  it('[Req 8.2] each pulse is a little different, and the pattern repeats after twelve', () => {
    const engine = makeEngine();
    for (let i = 0; i < 13; i++) engine.click();
    const buffers = ctx.of('source').map((s) => s.buffer);
    expect(buffers[0]).not.toBe(buffers[1]);
    expect(buffers[12]).toBe(buffers[0]);
  });

  it('[Req 8.2] the last pulse of a digit is the heavier clunk, and still one source', () => {
    const engine = makeEngine();
    engine.click({ last: false });
    engine.click({ last: true });
    const [light, heavy] = ctx.of('source').map((s) => s.buffer?.length ?? 0) as [number, number];
    expect(ctx.of('source')).toHaveLength(2);
    expect(heavy).toBeGreaterThan(light);
  });

  // Changed for task 53 (S1), at the owner's request: the old static (noise through a 2000 Hz bandpass
  // with a 7 to 12 Hz sine on its level) stuttered like a machine. It is now one looping buffer of
  // hiss, irregular pops and a whisper from lib/sounds.ts. Still one looping source, so the
  // end to end count of statics is unchanged.
  it('[Req 8.5] static is one looping 4 s buffer of line noise, with no filter or LFO', () => {
    const engine = makeEngine();
    engine.startStatic();
    const sources = ctx.of('source');
    expect(sources).toHaveLength(1);
    const [source] = sources as [FakeNode];
    expect(source.loop).toBe(true);
    expect(source.buffer?.length).toBe(8000 * 4);
    expect(ctx.of('filter')).toHaveLength(0);
    expect(ctx.of('oscillator')).toHaveLength(0);
    expect(reaches(source, masterOf())).toBe(true);
  });

  it('[Req 8.5] stopping the static fades it over a few milliseconds before the source stops', () => {
    const engine = makeEngine();
    engine.startStatic();
    const [source] = ctx.of('source') as [FakeNode];
    engine.stopStatic();
    expect(source.stopped).toBeCloseTo(10.006, 6);
    const fade = ctx.of('gain').find((g) => g.gain.ramps.some((r) => r.value === 0));
    expect(fade).toBeDefined();
  });

  it('[Req 8.5] the whisper is made in code: no speech synthesis is used for it', () => {
    const speak = vi.fn();
    vi.stubGlobal('speechSynthesis', { speak });
    makeEngine().startStatic();
    expect(speak).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('[Req 5.3] the book landing is one buffer source through the master gain, soft for reduced motion', () => {
    const engine = makeEngine();
    engine.bookLand();
    engine.bookLand(true);
    const [loud, soft] = ctx.of('source') as [FakeNode, FakeNode];
    expect(loud.started).not.toBeNull();
    expect(loud.buffer?.length).toBeGreaterThan(8000 * 0.25);
    expect(soft.buffer).not.toBe(loud.buffer);
    expect(reaches(loud, masterOf())).toBe(true);
  });

  it('[Req 13.2] a page turn plays one swish, and a new turn cuts the old swish short instead of stacking', () => {
    const engine = makeEngine();
    engine.pageTurn(1);
    engine.pageTurn(-1);
    const [first, second] = ctx.of('source') as [FakeNode, FakeNode];
    expect(first.stopped).not.toBeNull();
    expect(second.stopped).toBeNull();
    expect(first.buffer).not.toBe(second.buffer);
    expect(reaches(second, masterOf())).toBe(true);
    engine.stopAll();
    expect(second.stopped).not.toBeNull();
  });

  it('[Req 13.2] the cut fades over a few milliseconds, so it does not click', () => {
    const engine = makeEngine();
    engine.pageTurn(1);
    engine.pageTurn(1);
    const fades = ctx.of('gain').filter((g) => g.gain.ramps.some((r) => r.value === 0));
    expect(fades).toHaveLength(1);
    expect(fades[0]?.gain.ramps[0]?.time).toBeCloseTo(10.006, 6);
  });

  it('[Req 9.4] the quick swish and the landing tick are separate short sources', () => {
    const engine = makeEngine();
    engine.pageTurn(1, true);
    engine.pageLand();
    const [quick, tick] = ctx.of('source') as [FakeNode, FakeNode];
    expect(quick.buffer?.length).toBeLessThan(8000 * 0.2);
    expect(tick.buffer?.length).toBeLessThan(8000 * 0.05);
  });

  it('[Req 12.2] the incoming bell strikes two bursts per ring on the 0.4, 0.2, 0.4, 2 s cadence', () => {
    makeEngine().startBell();
    const starts = ctx.of('source').map((s) => +((s.started ?? 0) - 10).toFixed(3));
    expect(starts.slice(0, 5)).toEqual([0, 0.6, 3, 3.6, 6]);
    expect(ctx.of('oscillator')).toHaveLength(0);
  });

  it('[Req 12.2] the bell does not stack, stops with a fade, and is silenced by stopAll', () => {
    const engine = makeEngine();
    engine.startBell();
    const count = ctx.of('source').length;
    engine.startBell();
    expect(ctx.of('source')).toHaveLength(count);
    engine.stopBell();
    const fade = ctx.of('gain').find((g) => g.gain.ramps.some((r) => r.value === 0));
    expect(fade).toBeDefined();
    for (const source of ctx.of('source')) expect(source.stopped).not.toBeNull();
    engine.startBell();
    engine.stopAll();
    expect(
      ctx
        .of('source')
        .slice(count)
        .every((s) => s.stopped !== null),
    ).toBe(true);
  });

  it('[Req 12.2] the outbound ringback is still the 400 and 450 Hz exchange tone', () => {
    const engine = makeEngine();
    engine.startRingTone();
    expect(
      ctx
        .of('oscillator')
        .map((o) => o.frequency.value)
        .sort(),
    ).toEqual([400, 450]);
  });

  it('every sound goes through the master gain, so muting silences all of them', () => {
    const engine = makeEngine();
    engine.startDialTone();
    engine.click();
    engine.startStatic();
    const master = masterOf();
    const reachesMaster = (node: FakeNode, seen = new Set<FakeNode>()): boolean => {
      if (node === master) return true;
      if (seen.has(node)) return false;
      seen.add(node);
      return node.to.some((n) => n instanceof FakeNode && reachesMaster(n, seen));
    };
    for (const node of [...ctx.of('oscillator'), ...ctx.of('source')]) {
      // A crackle LFO only drives a gain. It makes no sound itself.
      if (node.frequency.value > 0 && node.frequency.value < 20) continue;
      expect(reachesMaster(node), `${node.kind} is routed through the master gain`).toBe(true);
    }
  });

  it('stopAll silences every sound that is playing', () => {
    const engine = makeEngine();
    engine.startDialTone();
    engine.startRingTone();
    engine.startBusyTone();
    engine.startStatic();
    engine.stopAll();
    for (const node of [...ctx.of('oscillator'), ...ctx.of('source')]) {
      expect(node.stopped, `${node.kind} stopped`).not.toBeNull();
    }
  });
});
