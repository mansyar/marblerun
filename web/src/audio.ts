import type { MedalKind } from "../../src/game/state";

export type MusicTheme = "day" | "twilight" | "frost" | "night" | "storm" | "wind";

const TAU = Math.PI * 2;
const STEP = 0.008;

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let rumbleGain: GainNode | null = null;
let rumbleSrc: AudioBufferSourceNode | null = null;
let windGain: GainNode | null = null;
let windFilter: BiquadFilterNode | null = null;
let iceGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let musicSrc: AudioBufferSourceNode | null = null;
let activeTheme: MusicTheme = "day";
let muted = false;
let initialized = false;

const clips = new Map<string, AudioBuffer>();
const musicCache = new Map<MusicTheme, AudioBuffer>();

function clampUnit(v: number): number {
  return v > 1 ? 1 : v < -1 ? -1 : v;
}

function waveAt(phase: number, type: number): number {
  if (type === 0) return Math.sin(phase * TAU);
  if (type === 1) {
    const f = phase - Math.floor(phase);
    return 4 * Math.abs(f - 0.5) - 1;
  }
  if (type === 2) {
    const f = phase - Math.floor(phase);
    return 2 * f - 1;
  }
  return Math.sin(phase * TAU) + 0.34 * Math.sin(phase * TAU * 2);
}

function note(t: number, start: number, freq: number, decay: number, type: number, gain: number): number {
  const tt = t - start;
  if (tt < 0) return 0;
  const e = tt < STEP ? tt / STEP : Math.exp(-(tt - STEP) / decay);
  return waveAt(freq * tt, type) * e * gain;
}

function sweep(t: number, start: number, dur: number, f0: number, f1: number, gain: number, type: number): number {
  const tt = t - start;
  if (tt < 0 || tt > dur) return 0;
  const k = tt / dur;
  const r = f1 / f0;
  const phase = (f0 * dur * (Math.pow(r, k) - 1)) / Math.log(r);
  return waveAt(phase, type) * Math.pow(Math.sin(Math.PI * k), 0.8) * gain;
}

function noise(t: number, start: number, dur: number, gain: number, smoothing: number): number {
  const tt = t - start;
  if (tt < 0 || tt > dur) return 0;
  let sum = 0;
  for (let i = 0; i < smoothing; i += 1) sum += Math.random() * 2 - 1;
  return (sum / smoothing) * Math.pow(Math.sin((Math.PI * tt) / dur), 1.4) * gain;
}

function makeBuf(ac: AudioContext, seconds: number, rate: number, fn: (t: number) => number): AudioBuffer {
  const len = Math.max(1, Math.floor(seconds * rate));
  const b = ac.createBuffer(1, len, rate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i += 1) d[i] = clampUnit(fn(i / rate));
  return b;
}

type ThemeSpec = {
  bar: number;
  chords: number[][];
  melody: Array<[number, number, number]>;
  harm2: number;
  decay: number;
  subGain: number;
};

function themeSpec(theme: MusicTheme): ThemeSpec {
  switch (theme) {
    case "twilight":
      return {
        bar: 2.8,
        chords: [
          [123.47, 185.0, 246.94, 329.63],
          [98.0, 146.83, 220.0, 293.66],
          [110.0, 164.81, 246.94, 329.63],
          [92.5, 138.59, 185.0, 277.18],
        ],
        melody: [
          [0.0, 659.25, 0.09], [1.4, 739.99, 0.09],
          [2.8 + 0.7, 587.33, 0.095], [2.8 + 2.1, 659.25, 0.08],
          [5.6 + 0.0, 880.0, 0.085], [5.6 + 1.4, 739.99, 0.085],
          [8.4 + 0.7, 554.37, 0.09], [8.4 + 2.1, 493.88, 0.08],
        ],
        harm2: 0.22,
        decay: 0.7,
        subGain: 0.13,
      };
    case "frost":
      return {
        bar: 2.4,
        chords: [
          [185.0, 277.18, 369.99, 440.0],
          [146.83, 220.0, 293.66, 369.99],
          [164.81, 246.94, 329.63, 415.3],
          [138.59, 207.65, 277.18, 329.63],
        ],
        melody: [
          [0.0, 1108.73, 0.085], [0.6, 1318.51, 0.08], [1.2, 1479.98, 0.09], [1.8, 1318.51, 0.07],
          [2.4, 1174.66, 0.085], [3.0, 987.77, 0.08], [3.6, 1108.73, 0.085],
          [4.8, 1318.51, 0.09], [5.4, 1479.98, 0.08], [6.0, 1661.22, 0.085],
          [7.2, 1318.51, 0.085], [7.8, 1108.73, 0.075], [8.4, 987.77, 0.07],
        ],
        harm2: 0.16,
        decay: 0.55,
        subGain: 0.08,
      };
    case "night":
      return {
        bar: 3.1,
        chords: [
          [130.81, 196.0, 261.63, 329.63],
          [110.0, 164.81, 220.0, 293.66],
          [146.83, 220.0, 293.66, 349.23],
          [98.0, 146.83, 220.0, 261.63],
        ],
        melody: [
          [0.0, 523.25, 0.095], [1.55, 659.25, 0.09],
          [3.1 + 0.5, 587.33, 0.09], [3.1 + 2.0, 783.99, 0.085],
          [6.2 + 0.2, 698.46, 0.09], [6.2 + 1.8, 659.25, 0.085],
          [9.3 + 0.6, 523.25, 0.095], [9.3 + 2.1, 392.0, 0.08],
        ],
        harm2: 0.2,
        decay: 0.85,
        subGain: 0.14,
      };
    case "storm":
      return {
        bar: 2.6,
        chords: [
          [110.0, 164.81, 220.0, 261.63],
          [87.31, 130.81, 174.61, 220.0],
          [98.0, 146.83, 196.0, 246.94],
          [82.41, 123.47, 164.81, 207.65],
        ],
        melody: [
          [0.0, 659.25, 0.08], [1.3, 523.25, 0.085],
          [2.6 + 0.65, 587.33, 0.08], [2.6 + 1.95, 523.25, 0.08],
          [5.2 + 0.0, 783.99, 0.09], [5.2 + 1.3, 659.25, 0.08],
          [7.8 + 0.65, 493.88, 0.085], [7.8 + 1.95, 440.0, 0.075],
        ],
        harm2: 0.34,
        decay: 0.45,
        subGain: 0.16,
      };
    case "wind":
      return {
        bar: 2.32,
        chords: [
          [164.81, 246.94, 329.63, 415.3],
          [146.83, 220.0, 293.66, 369.99],
          [130.81, 196.0, 261.63, 329.63],
          [146.83, 220.0, 293.66, 369.99],
        ],
        melody: [
          [0.0, 987.77, 0.095], [0.58, 1174.66, 0.09], [1.16, 1318.51, 0.1], [1.74, 1174.66, 0.08],
          [2.32, 880.0, 0.09], [2.9, 1108.73, 0.085], [3.48, 1318.51, 0.095],
          [4.64, 783.99, 0.095], [5.22, 987.77, 0.09], [5.8, 1174.66, 0.1], [6.38, 1318.51, 0.09],
          [6.96, 1108.73, 0.09], [7.54, 987.77, 0.085], [8.12, 880.0, 0.08],
        ],
        harm2: 0.2,
        decay: 0.48,
        subGain: 0.1,
      };
    default:
      return {
        bar: 2.56,
        chords: [
          [146.83, 220.0, 293.66, 369.99],
          [123.47, 185.0, 246.94, 293.66],
          [98.0, 146.83, 196.0, 246.94],
          [110.0, 164.81, 220.0, 277.18],
        ],
        melody: [
          [0.0, 880.0, 0.11], [0.64, 739.99, 0.1], [1.28, 587.33, 0.1], [1.92, 659.25, 0.09],
          [2.56 + 0.32, 739.99, 0.1], [2.56 + 0.96, 987.77, 0.11], [2.56 + 1.6, 880.0, 0.09],
          [5.12, 783.99, 0.1], [5.12 + 0.64, 987.77, 0.1], [5.12 + 1.28, 1174.66, 0.105], [5.12 + 1.92, 987.77, 0.09],
          [7.68 + 0.32, 880.0, 0.1], [7.68 + 0.96, 659.25, 0.09], [7.68 + 1.6, 587.33, 0.09],
        ],
        harm2: 0.26,
        decay: 0.42,
        subGain: 0.11,
      };
  }
}

function getMusicBuffer(ac: AudioContext, theme: MusicTheme): AudioBuffer {
  const existing = musicCache.get(theme);
  if (existing) return existing;
  const spec = themeSpec(theme);
  const rate = 11025;
  const bars = spec.chords.length;
  const period = spec.bar * bars;
  const len = Math.floor(period * rate);
  const buf = ac.createBuffer(2, len, rate);

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buf.getChannelData(ch);
    const detune = ch === 0 ? 0.9985 : 1.0015;
    const myPan = ch === 0 ? 0.85 : 0.3;
    for (let i = 0; i < len; i += 1) {
      const t = i / rate;
      const local = t % period;
      const bi = Math.min(bars - 1, Math.floor(local / spec.bar));
      const bt = local - bi * spec.bar;
      let env = 1;
      if (bt < 0.55) env = bt / 0.55;
      else if (bt > spec.bar - 0.7) env = (spec.bar - bt) / 0.7;
      env = env * env * (3 - 2 * env);
      const chord = spec.chords[bi];
      let v = 0;
      for (let n = 0; n < chord.length; n += 1) {
        const f = chord[n] * detune;
        v += (Math.sin(TAU * f * t) + spec.harm2 * Math.sin(TAU * f * 2 * t + 0.7)) * (n === 0 ? 0.2 : 0.145);
      }
      v *= env * 0.5;
      v += Math.sin(TAU * chord[0] * 0.5 * t) * spec.subGain * env;
      for (let m = 0; m < spec.melody.length; m += 1) {
        const [at, freq, gain] = spec.melody[m];
        const dt = local - at;
        if (dt >= 0 && dt < 1.5) {
          const pan = m % 2 === 0 ? myPan : 1 - myPan;
          const e = dt < STEP ? dt / STEP : Math.exp(-(dt - STEP) / spec.decay);
          v += (Math.sin(TAU * freq * dt) + 0.38 * Math.sin(TAU * freq * 2 * dt)) * e * gain * pan * 1.5;
        }
      }
      data[i] = clampUnit(v * 0.85);
    }
  }
  musicCache.set(theme, buf);
  return buf;
}

export function themeForCourse(courseId: string): MusicTheme {
  switch (courseId) {
    case "cloudbreak": return "twilight";
    case "frostpeak": return "frost";
    case "lantern": return "night";
    case "stormfront": return "storm";
    case "windworks": return "wind";
    default: return "day";
  }
}

export function setMusicTheme(theme: MusicTheme): void {
  if (theme === activeTheme) return;
  activeTheme = theme;
  if (!ctx || !musicGain || !masterGain) return;
  const ac = ctx;
  const oldSrc = musicSrc;
  const nextBuf = getMusicBuffer(ac, theme);
  const nextSrc = ac.createBufferSource();
  nextSrc.buffer = nextBuf;
  nextSrc.loop = true;
  nextSrc.connect(musicGain);
  nextSrc.start();
  musicSrc = nextSrc;
  try {
    oldSrc?.stop();
  } catch {
    /* ignore */
  }
}

export function unlockAudio(): void {
  if (!initialized) {
    initialized = true;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.85;
    masterGain.connect(ctx.destination);
    const r = ctx.sampleRate;

    clips.set("click", makeBuf(ctx, 0.06, r, (t) => note(t, 0, 1180, 0.018, 0, 0.4)));
    clips.set("beep", makeBuf(ctx, 0.24, r, (t) => note(t, 0, 523.25, 0.075, 3, 0.42)));
    clips.set("go", makeBuf(ctx, 0.85, r, (t) => note(t, 0, 783.99, 0.34, 3, 0.38) + note(t, 0, 1046.5, 0.3, 0, 0.26) + note(t, 0.04, 1567.98, 0.28, 3, 0.2)));
    clips.set("jump", makeBuf(ctx, 0.28, r, (t) => sweep(t, 0, 0.19, 300, 820, 0.46, 1) + sweep(t, 0, 0.19, 600, 1640, 0.13, 0)));
    clips.set("landSoft", makeBuf(ctx, 0.24, r, (t) => sweep(t, 0, 0.15, 150, 52, 0.47, 0) + noise(t, 0, 0.06, 0.18, 3)));
    clips.set("landHard", makeBuf(ctx, 0.24, r, (t) => sweep(t, 0, 0.15, 150, 52, 0.7, 0) + noise(t, 0, 0.06, 0.3, 3)));
    clips.set("respawn", makeBuf(ctx, 0.3, r, (t) => sweep(t, 0, 0.16, 280, 760, 0.36, 0) + note(t, 0.12, 1046.5, 0.07, 3, 0.16)));
    clips.set("checkpoint", makeBuf(ctx, 0.85, r, (t) => note(t, 0, 880, 0.24, 3, 0.3) + note(t, 0.09, 1318.51, 0.28, 3, 0.28) + note(t, 0.18, 1760, 0.3, 3, 0.22)));
    clips.set("boost", makeBuf(ctx, 0.5, r, (t) => sweep(t, 0, 0.34, 170, 940, 0.34, 2) + sweep(t, 0, 0.36, 85, 420, 0.34, 0) + noise(t, 0, 0.32, 0.2, 3)));
    clips.set("fall", makeBuf(ctx, 0.75, r, (t) => sweep(t, 0, 0.55, 760, 130, 0.4, 1) + sweep(t, 0, 0.55, 770, 128, 0.22, 0)));
    clips.set("bumper", makeBuf(ctx, 0.24, r, (t) => note(t, 0, 680, 0.09, 3, 0.38) + note(t, 0.015, 1020, 0.11, 0, 0.28) + sweep(t, 0, 0.08, 220, 95, 0.32, 0)));
    clips.set("spring", makeBuf(ctx, 0.38, r, (t) => sweep(t, 0, 0.26, 220, 860, 0.42, 1) + sweep(t, 0.04, 0.22, 440, 1320, 0.16, 0)));
    clips.set("bonk", makeBuf(ctx, 0.2, r, (t) => sweep(t, 0, 0.11, 260, 88, 0.48, 0) + noise(t, 0, 0.05, 0.28, 3)));
    clips.set("ring", makeBuf(ctx, 0.55, r, (t) => sweep(t, 0, 0.36, 520, 1560, 0.3, 0) + note(t, 0.02, 1046.5, 0.28, 3, 0.26) + note(t, 0.07, 1318.51, 0.32, 3, 0.22) + note(t, 0.12, 1567.98, 0.36, 0, 0.18)));
    clips.set("morph_glass", makeBuf(ctx, 0.2, r, (t) => note(t, 0, 987.77, 0.09, 3, 0.28) + note(t, 0.03, 1318.51, 0.11, 0, 0.22)));
    clips.set("morph_lead", makeBuf(ctx, 0.24, r, (t) => sweep(t, 0, 0.16, 210, 68, 0.52, 0) + note(t, 0.01, 320, 0.08, 2, 0.16)));
    clips.set("morph_bubble", makeBuf(ctx, 0.24, r, (t) => sweep(t, 0, 0.18, 340, 1180, 0.34, 0) + note(t, 0.04, 1480, 0.1, 0, 0.2)));
    clips.set("smash", makeBuf(ctx, 0.42, r, (t) => sweep(t, 0, 0.14, 240, 52, 0.65, 0) + noise(t, 0, 0.22, 0.52, 2) + note(t, 0.01, 1420, 0.1, 3, 0.24) + note(t, 0.04, 1960, 0.14, 0, 0.22) + note(t, 0.08, 2480, 0.12, 0, 0.16)));
    clips.set("slam", makeBuf(ctx, 0.34, r, (t) => sweep(t, 0, 0.16, 190, 44, 0.72, 0) + noise(t, 0, 0.1, 0.34, 3) + note(t, 0.015, 420, 0.12, 2, 0.18)));
    clips.set("flow", makeBuf(ctx, 0.26, r, (t) => note(t, 0, 1046.5, 0.085, 3, 0.24) + note(t, 0.045, 1396.91, 0.11, 0, 0.2)));
    clips.set("achievement", makeBuf(ctx, 0.9, r, (t) => note(t, 0, 783.99, 0.24, 3, 0.26) + note(t, 0.08, 987.77, 0.24, 3, 0.26) + note(t, 0.16, 1174.66, 0.28, 3, 0.28) + note(t, 0.26, 1567.98, 0.45, 0, 0.24)));

    const ladder = [0, 2, 4, 7, 9];
    for (let i = 0; i < ladder.length; i += 1) {
      const base = 880 * Math.pow(2, ladder[i] / 12);
      clips.set(`star${i}`, makeBuf(ctx, 0.56, r, (t) => note(t, 0, base, 0.16, 3, 0.3) + note(t, 0.055, base * 1.26, 0.16, 3, 0.24) + note(t, 0.11, base * 1.5, 0.2, 3, 0.28)));
    }
    for (const medal of ["platinum", "gold", "silver", "bronze", "none"] as MedalKind[]) {
      clips.set(
        `fanfare_${medal}`,
        makeBuf(ctx, 1.7, r, (t) => {
          let v =
            note(t, 0.0, 587.33, 0.18, 3, 0.24) +
            note(t, 0.11, 739.99, 0.18, 3, 0.24) +
            note(t, 0.22, 880.0, 0.2, 3, 0.26) +
            note(t, 0.33, 1174.66, 0.3, 3, 0.3) +
            note(t, 0.46, 587.33, 0.55, 0, 0.15) +
            note(t, 0.46, 880.0, 0.55, 0, 0.12) +
            note(t, 0.46, 1479.98, 0.45, 3, 0.22);
          if (medal === "gold" || medal === "platinum") {
            v += note(t, 0.62, 1760.0, 0.45, 3, 0.2) + note(t, 0.74, 2349.32, 0.5, 3, 0.15);
          }
          if (medal === "platinum") v += note(t, 0.86, 2959.96, 0.55, 3, 0.18);
          return v;
        }),
      );
    }

    const rumbleBuf = makeBuf(ctx, 0.8, 8000, (t) => {
      let v = 0;
      for (let k = 0; k < 28; k += 1) {
        const f = Math.round((18 + k * 8.5) * 0.8) / 0.8;
        v += Math.sin(TAU * f * t + k * 1.37) / (1 + k * 0.09);
      }
      return v * 0.32;
    });
    rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    rumbleGain.connect(masterGain);
    rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = rumbleBuf;
    rumbleSrc.loop = true;
    rumbleSrc.connect(rumbleGain);
    rumbleSrc.start();

    // Shared soft white-noise loop driving wind rush + ice scrape foley.
    const noiseLen = Math.floor(r * 1.5);
    const noiseBuf = ctx.createBuffer(1, noiseLen, r);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i += 1) nd[i] = Math.random() * 2 - 1;

    windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 420;
    windFilter.Q.value = 1.2;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(masterGain);
    windSrc.start();

    const iceFilter = ctx.createBiquadFilter();
    iceFilter.type = "highpass";
    iceFilter.frequency.value = 2600;
    iceGain = ctx.createGain();
    iceGain.gain.value = 0;
    const iceSrc = ctx.createBufferSource();
    iceSrc.buffer = noiseBuf;
    iceSrc.loop = true;
    iceSrc.connect(iceFilter);
    iceFilter.connect(iceGain);
    iceGain.connect(masterGain);
    iceSrc.start();

    const musicBuf = getMusicBuffer(ctx, activeTheme);
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.36;
    musicGain.connect(masterGain);
    musicSrc = ctx.createBufferSource();
    musicSrc.buffer = musicBuf;
    musicSrc.loop = true;
    musicSrc.connect(musicGain);
    musicSrc.start();
  }
  if (ctx && ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
}

function play(name: string, volume: number, rate: number = 1): void {
  if (!ctx || !masterGain || muted) return;
  const buf = clips.get(name);
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = volume;
  src.connect(g);
  g.connect(masterGain);
  src.start();
}

export function isMuted(): boolean { return muted; }
export function toggleMute(): boolean {
  muted = !muted;
  if (masterGain) masterGain.gain.value = muted ? 0 : 0.85;
  return muted;
}
export function suspendAudio(): void {
  if (ctx && ctx.state === "running") {
    ctx.suspend().catch(() => {});
  }
}
export function resumeAudio(): void {
  if (ctx && !muted && ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
}

export const click = () => play("click", 0.55);
export const beep = (n: number) => play("beep", 0.5, 1 + (3 - n) * 0.06);
export const go = () => play("go", 0.55);
export const jump = () => play("jump", 0.42, 0.96 + Math.random() * 0.08);
export const land = (s: number) => play(s > 0.6 ? "landHard" : "landSoft", 0.45 + s * 0.2, 0.95 + Math.random() * 0.1);
export const star = (count: number) => play(`star${Math.max(0, Math.min(4, count - 1))}`, 0.58);
export const checkpoint = () => play("checkpoint", 0.52);
export const boost = () => play("boost", 0.46);
export const fall = () => play("fall", 0.48);
export const respawn = () => play("respawn", 0.42);
export const bumper = () => play("bumper", 0.58, 0.94 + Math.random() * 0.12);
export const spring = () => play("spring", 0.54, 0.96 + Math.random() * 0.08);
export const bonk = () => play("bonk", 0.56, 0.92 + Math.random() * 0.14);
export const ring = () => play("ring", 0.6);
export const smash = () => play("smash", 0.72, 0.95 + Math.random() * 0.1);
export const slam = () => play("slam", 0.68, 0.95 + Math.random() * 0.08);
export const flowChime = (combo: number) => play("flow", 0.44, 0.92 + Math.min(5, Math.max(1, combo)) * 0.11);
export const morph = (form: "glass" | "lead" | "bubble") => play(`morph_${form}`, 0.56);
export const achievement = () => play("achievement", 0.62);
export const finish = (m: MedalKind) => play(`fanfare_${m}`, 0.65);

let rv = 0;
let wv = 0;
let iv = 0;
let mv = 0.36;
export function setRoll(speed: number, grounded: boolean, low: number, onIce: boolean = false, updraft: number = 0): void {
  if (!rumbleGain || !rumbleSrc || !musicGain || !windGain || !windFilter || !iceGain) return;
  const k = Math.min(1, speed / 11);
  rv += ((grounded && !onIce ? 0.03 + k * 0.34 : k * 0.1) - rv) * 0.16;
  rumbleGain.gain.value = rv;
  rumbleSrc.playbackRate.value = 0.72 + k * 0.55 + low * 0.08;

  const windTarget = Math.max(0, (speed - 5.0) / 10.0) * (grounded ? 0.08 : 0.16) + updraft * 0.19;
  wv += (windTarget - wv) * 0.14;
  windGain.gain.value = wv;
  windFilter.frequency.value = 340 + Math.min(1, speed / 14) * 1100 + updraft * 850;

  const iceTarget = grounded && onIce && speed > 1.2 ? Math.min(0.14, speed / 90) : 0;
  iv += (iceTarget - iv) * 0.18;
  iceGain.gain.value = iv;

  mv += (0.34 - k * 0.07 - mv) * 0.02;
  musicGain.gain.value = mv;
}
