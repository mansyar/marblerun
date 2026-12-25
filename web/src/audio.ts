import type { MedalKind } from "../../src/game/state";

const TAU = Math.PI * 2;
const STEP = 0.008;

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let rumbleGain: GainNode | null = null;
let rumbleSrc: AudioBufferSourceNode | null = null;
let musicGain: GainNode | null = null;
let musicSrc: AudioBufferSourceNode | null = null;
let muted = false;
let initialized = false;

const clips = new Map<string, AudioBuffer>();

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

function makeMusic(ac: AudioContext): AudioBuffer {
  const rate = 11025;
  const bar = 2.56;
  const bars = 4;
  const period = bar * bars;
  const len = Math.floor(period * rate);
  const buf = ac.createBuffer(2, len, rate);
  const chords = [
    [146.83, 220.0, 293.66, 369.99],
    [123.47, 185.0, 246.94, 293.66],
    [98.0, 146.83, 196.0, 246.94],
    [110.0, 164.81, 220.0, 277.18],
  ];
  const melody = [
    [0.0, 880.0, 0.11], [0.64, 739.99, 0.1], [1.28, 587.33, 0.1], [1.92, 659.25, 0.09],
    [bar + 0.32, 739.99, 0.1], [bar + 0.96, 987.77, 0.11], [bar + 1.6, 880.0, 0.09],
    [bar * 2, 783.99, 0.1], [bar * 2 + 0.64, 987.77, 0.1], [bar * 2 + 1.28, 1174.66, 0.105], [bar * 2 + 1.92, 987.77, 0.09],
    [bar * 3 + 0.32, 880.0, 0.1], [bar * 3 + 0.96, 659.25, 0.09], [bar * 3 + 1.6, 587.33, 0.09],
  ];
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buf.getChannelData(ch);
    const detune = ch === 0 ? 0.9985 : 1.0015;
    const myPan = ch === 0 ? 0.85 : 0.3;
    for (let i = 0; i < len; i += 1) {
      const t = i / rate;
      const local = t % period;
      const bi = Math.min(bars - 1, Math.floor(local / bar));
      const bt = local - bi * bar;
      let env = 1;
      if (bt < 0.55) env = bt / 0.55;
      else if (bt > bar - 0.7) env = (bar - bt) / 0.7;
      env = env * env * (3 - 2 * env);
      const chord = chords[bi];
      let v = 0;
      for (let n = 0; n < chord.length; n += 1) {
        const f = chord[n] * detune;
        v += (Math.sin(TAU * f * t) + 0.26 * Math.sin(TAU * f * 2 * t + 0.7)) * (n === 0 ? 0.2 : 0.145);
      }
      v *= env * 0.5;
      v += Math.sin(TAU * chord[0] * 0.5 * t) * 0.11 * env;
      for (let m = 0; m < melody.length; m += 1) {
        const [at, freq, gain] = melody[m];
        const dt = local - at;
        if (dt >= 0 && dt < 1.5) {
          const pan = m % 2 === 0 ? myPan : 1 - myPan;
          const e = dt < STEP ? dt / STEP : Math.exp(-(dt - STEP) / 0.42);
          v += (Math.sin(TAU * freq * dt) + 0.38 * Math.sin(TAU * freq * 2 * dt)) * e * gain * pan * 1.5;
        }
      }
      data[i] = clampUnit(v * 0.85);
    }
  }
  return buf;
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

    const musicBuf = makeMusic(ctx);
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
export const finish = (m: MedalKind) => play(`fanfare_${m}`, 0.65);

let rv = 0;
let mv = 0.36;
export function setRoll(speed: number, grounded: boolean, low: number): void {
  if (!rumbleGain || !rumbleSrc || !musicGain) return;
  const k = Math.min(1, speed / 11);
  rv += ((grounded ? 0.03 + k * 0.34 : k * 0.12) - rv) * 0.16;
  rumbleGain.gain.value = rv;
  rumbleSrc.playbackRate.value = 0.72 + k * 0.55 + low * 0.08;
  mv += (0.34 - k * 0.07 - mv) * 0.02;
  musicGain.gain.value = mv;
}
