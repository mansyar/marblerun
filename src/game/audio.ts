import { Audio, AudioListener } from "three";
import { AudioBuffer, audio, scene, task } from "clay";
import type { MedalKind } from "./state";

// ---------------------------------------------------------------------------
// Procedural audio. Every sound is synthesised at startup in small async
// chunks so the setup time budget is never exceeded. All entry points are
// safe to call before synthesis finishes (they simply stay silent).
// ---------------------------------------------------------------------------

const listener = new AudioListener();
scene.add(listener);
const RATE = listener.context.sampleRate;
const TAU = Math.PI * 2;
const STEP = 0.008;

function clampUnit(v: number): number {
    return v > 1 ? 1 : v < -1 ? -1 : v;
}

function makeBuffer(seconds: number, rate: number, channels: number, sample: (t: number, ch: number) => number): AudioBuffer {
    const length = Math.max(1, Math.floor(seconds * rate));
    const buffer = new AudioBuffer({ length, numberOfChannels: channels, sampleRate: rate });
    for (let ch = 0; ch < channels; ch += 1) {
        const data = buffer.getChannelData(ch);
        for (let i = 0; i < length; i += 1) {
            data[i] = clampUnit(sample(i / rate, ch));
        }
    }
    return buffer;
}

// Waveforms: 0 sine, 1 triangle, 2 saw, 3 bell (fundamental + octave partial).
function waveAt(phase: number, type: number): number {
    if (type === 0) {
        return Math.sin(phase * TAU);
    }
    if (type === 1) {
        const frac = phase - Math.floor(phase);
        return 4 * Math.abs(frac - 0.5) - 1;
    }
    if (type === 2) {
        const frac = phase - Math.floor(phase);
        return 2 * frac - 1;
    }
    return Math.sin(phase * TAU) + 0.34 * Math.sin(phase * TAU * 2);
}

function note(t: number, start: number, freq: number, decay: number, type: number, gain: number): number {
    const tt = t - start;
    if (tt < 0) {
        return 0;
    }
    const e = tt < STEP ? tt / STEP : Math.exp(-(tt - STEP) / decay);
    return waveAt(freq * tt, type) * e * gain;
}

function sweep(t: number, start: number, dur: number, f0: number, f1: number, gain: number, type: number): number {
    const tt = t - start;
    if (tt < 0 || tt > dur) {
        return 0;
    }
    const k = tt / dur;
    const r = f1 / f0;
    const phase = (f0 * dur * (Math.pow(r, k) - 1)) / Math.log(r);
    const e = Math.pow(Math.sin(Math.PI * k), 0.8);
    return waveAt(phase, type) * e * gain;
}

// Cheap coloured noise burst: average a few random samples.
function noise(t: number, start: number, dur: number, gain: number, smoothing: number): number {
    const tt = t - start;
    if (tt < 0 || tt > dur) {
        return 0;
    }
    let sum = 0;
    for (let i = 0; i < smoothing; i += 1) {
        sum += Math.random() * 2 - 1;
    }
    return (sum / smoothing) * Math.pow(Math.sin((Math.PI * tt) / dur), 1.4) * gain;
}

// --- Clip storage filled asynchronously -------------------------------------

let clickClip: AudioBuffer | undefined = undefined;
let beepClip: AudioBuffer | undefined = undefined;
let goClip: AudioBuffer | undefined = undefined;
let jumpClip: AudioBuffer | undefined = undefined;
let landSoft: AudioBuffer | undefined = undefined;
let landHard: AudioBuffer | undefined = undefined;
let checkpointClip: AudioBuffer | undefined = undefined;
let boostClip: AudioBuffer | undefined = undefined;
let fallClip: AudioBuffer | undefined = undefined;
let respawnClip: AudioBuffer | undefined = undefined;
let bumperClip: AudioBuffer | undefined = undefined;
let springClip: AudioBuffer | undefined = undefined;
let bonkClip: AudioBuffer | undefined = undefined;
let ringClip: AudioBuffer | undefined = undefined;
let smashClip: AudioBuffer | undefined = undefined;
let slamClip: AudioBuffer | undefined = undefined;
let flowClip: AudioBuffer | undefined = undefined;
let achievementClip: AudioBuffer | undefined = undefined;
let morphGlassClip: AudioBuffer | undefined = undefined;
let morphLeadClip: AudioBuffer | undefined = undefined;
let morphBubbleClip: AudioBuffer | undefined = undefined;
const starClips: AudioBuffer[] = [];
const fanfareClips: AudioBuffer[] = [];
const MEDAL_ORDER: MedalKind[] = ["platinum", "gold", "silver", "bronze", "none"];

export type MusicTheme = "day" | "twilight" | "frost" | "night" | "storm" | "wind";

let rumbleClip: AudioBuffer | undefined = undefined;
let airClip: AudioBuffer | undefined = undefined;
let musicClip: AudioBuffer | undefined = undefined;
let activeTheme: MusicTheme = "day";
let themeGen = 0;
const musicCache = new Map<MusicTheme, AudioBuffer>();

let rumbleAudio: Audio | undefined = undefined;
let airAudio: Audio | undefined = undefined;
let musicAudio: Audio | undefined = undefined;

// --- One-shot builders ------------------------------------------------------

function makeLand(strength: number): AudioBuffer {
    return makeBuffer(0.24, RATE, 1, (t: number) => {
        const thump = sweep(t, 0, 0.15, 150, 52, 0.7 * (0.5 + strength * 0.5), 0);
        const knock = noise(t, 0, 0.06, 0.3 * (0.4 + strength * 0.6), 3);
        return thump + knock;
    });
}

function makeStar(step: number): AudioBuffer {
    const base = 880 * Math.pow(2, step / 12);
    return makeBuffer(0.56, RATE, 1, (t: number) =>
        note(t, 0, base, 0.16, 3, 0.3) + note(t, 0.055, base * 1.26, 0.16, 3, 0.24) + note(t, 0.11, base * 1.5, 0.2, 3, 0.28),
    );
}

function makeFanfare(medal: MedalKind): AudioBuffer {
    return makeBuffer(1.7, RATE, 1, (t: number) => {
        let v = 0;
        v += note(t, 0.0, 587.33, 0.18, 3, 0.24);
        v += note(t, 0.11, 739.99, 0.18, 3, 0.24);
        v += note(t, 0.22, 880.0, 0.2, 3, 0.26);
        v += note(t, 0.33, 1174.66, 0.3, 3, 0.3);
        v += note(t, 0.46, 587.33, 0.55, 0, 0.15);
        v += note(t, 0.46, 880.0, 0.55, 0, 0.12);
        v += note(t, 0.46, 1479.98, 0.45, 3, 0.22);
        if (medal === "gold" || medal === "platinum") {
            v += note(t, 0.62, 1760.0, 0.45, 3, 0.2);
            v += note(t, 0.74, 2349.32, 0.5, 3, 0.15);
        }
        if (medal === "platinum") {
            v += note(t, 0.86, 2959.96, 0.55, 3, 0.18);
        }
        return v;
    });
}

// --- Looping beds -----------------------------------------------------------

/** Builds a seamless loop from periodic partials (frequencies snapped to the loop period). */
async function makeHarmonicLoop(
    period: number,
    rate: number,
    partials: number,
    f0: number,
    df: number,
    gain: number,
    swell: number,
    pieces: number,
): Promise<AudioBuffer> {
    const count = Math.floor(period * rate);
    const buffer = new AudioBuffer({ length: count, numberOfChannels: 1, sampleRate: rate });
    const data = buffer.getChannelData(0);
    const freqs: number[] = [];
    const amps: number[] = [];
    const phases: number[] = [];
    for (let k = 0; k < partials; k += 1) {
        const f = f0 + k * df;
        freqs.push(Math.round(f * period) / period);
        amps.push((0.45 + Math.random() * 0.55) / (1 + k * 0.07));
        phases.push(Math.random() * TAU);
    }
    let norm = 0;
    for (const a of amps) {
        norm += a;
    }
    const scale = 1.7 / norm;
    for (let p = 0; p < pieces; p += 1) {
        const i0 = Math.floor((count * p) / pieces);
        const i1 = Math.floor((count * (p + 1)) / pieces);
        for (let i = i0; i < i1; i += 1) {
            const t = i / rate;
            let v = 0;
            for (let k = 0; k < partials; k += 1) {
                v += Math.sin(TAU * (freqs[k] ?? 0) * t + (phases[k] ?? 0)) * (amps[k] ?? 0);
            }
            const sw = swell > 0 ? 1 - swell + swell * (0.5 + 0.5 * Math.sin((TAU * t) / period)) : 1;
            data[i] = clampUnit(v * scale * sw);
        }
        await task.wait(0.02);
    }
    return buffer;
}

type MusicNote = { at: number; freq: number; gain: number };

type ThemeSpec = {
    bar: number;
    chords: number[][];
    melody: MusicNote[];
    harm2: number;
    decay: number;
    subGain: number;
};

function getThemeSpec(theme: MusicTheme): ThemeSpec {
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
                    { at: 0.0, freq: 659.25, gain: 0.09 },
                    { at: 1.4, freq: 739.99, gain: 0.09 },
                    { at: 2.8 + 0.7, freq: 587.33, gain: 0.095 },
                    { at: 2.8 + 2.1, freq: 659.25, gain: 0.08 },
                    { at: 5.6 + 0.0, freq: 880.0, gain: 0.085 },
                    { at: 5.6 + 1.4, freq: 739.99, gain: 0.085 },
                    { at: 8.4 + 0.7, freq: 554.37, gain: 0.09 },
                    { at: 8.4 + 2.1, freq: 493.88, gain: 0.08 },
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
                    { at: 0.0, freq: 1108.73, gain: 0.085 },
                    { at: 0.6, freq: 1318.51, gain: 0.08 },
                    { at: 1.2, freq: 1479.98, gain: 0.09 },
                    { at: 1.8, freq: 1318.51, gain: 0.07 },
                    { at: 2.4, freq: 1174.66, gain: 0.085 },
                    { at: 3.0, freq: 987.77, gain: 0.08 },
                    { at: 3.6, freq: 1108.73, gain: 0.085 },
                    { at: 4.8, freq: 1318.51, gain: 0.09 },
                    { at: 5.4, freq: 1479.98, gain: 0.08 },
                    { at: 6.0, freq: 1661.22, gain: 0.085 },
                    { at: 7.2, freq: 1318.51, gain: 0.085 },
                    { at: 7.8, freq: 1108.73, gain: 0.075 },
                    { at: 8.4, freq: 987.77, gain: 0.07 },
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
                    { at: 0.0, freq: 523.25, gain: 0.095 },
                    { at: 1.55, freq: 659.25, gain: 0.09 },
                    { at: 3.1 + 0.5, freq: 587.33, gain: 0.09 },
                    { at: 3.1 + 2.0, freq: 783.99, gain: 0.085 },
                    { at: 6.2 + 0.2, freq: 698.46, gain: 0.09 },
                    { at: 6.2 + 1.8, freq: 659.25, gain: 0.085 },
                    { at: 9.3 + 0.6, freq: 523.25, gain: 0.095 },
                    { at: 9.3 + 2.1, freq: 392.0, gain: 0.08 },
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
                    { at: 0.0, freq: 659.25, gain: 0.08 },
                    { at: 1.3, freq: 523.25, gain: 0.085 },
                    { at: 2.6 + 0.65, freq: 587.33, gain: 0.08 },
                    { at: 2.6 + 1.95, freq: 523.25, gain: 0.08 },
                    { at: 5.2 + 0.0, freq: 783.99, gain: 0.09 },
                    { at: 5.2 + 1.3, freq: 659.25, gain: 0.08 },
                    { at: 7.8 + 0.65, freq: 493.88, gain: 0.085 },
                    { at: 7.8 + 1.95, freq: 440.0, gain: 0.075 },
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
                    { at: 0.0, freq: 987.77, gain: 0.095 },
                    { at: 0.58, freq: 1174.66, gain: 0.09 },
                    { at: 1.16, freq: 1318.51, gain: 0.1 },
                    { at: 1.74, freq: 1174.66, gain: 0.08 },
                    { at: 2.32, freq: 880.0, gain: 0.09 },
                    { at: 2.9, freq: 1108.73, gain: 0.085 },
                    { at: 3.48, freq: 1318.51, gain: 0.095 },
                    { at: 4.64, freq: 783.99, gain: 0.095 },
                    { at: 5.22, freq: 987.77, gain: 0.09 },
                    { at: 5.8, freq: 1174.66, gain: 0.1 },
                    { at: 6.38, freq: 1318.51, gain: 0.09 },
                    { at: 6.96, freq: 1108.73, gain: 0.09 },
                    { at: 7.54, freq: 987.77, gain: 0.085 },
                    { at: 8.12, freq: 880.0, gain: 0.08 },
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
                    { at: 0.0, freq: 880.0, gain: 0.11 },
                    { at: 0.64, freq: 739.99, gain: 0.1 },
                    { at: 1.28, freq: 587.33, gain: 0.1 },
                    { at: 1.92, freq: 659.25, gain: 0.09 },
                    { at: 2.56 + 0.32, freq: 739.99, gain: 0.1 },
                    { at: 2.56 + 0.96, freq: 987.77, gain: 0.11 },
                    { at: 2.56 + 1.6, freq: 880.0, gain: 0.09 },
                    { at: 5.12, freq: 783.99, gain: 0.1 },
                    { at: 5.12 + 0.64, freq: 987.77, gain: 0.1 },
                    { at: 5.12 + 1.28, freq: 1174.66, gain: 0.105 },
                    { at: 5.12 + 1.92, freq: 987.77, gain: 0.09 },
                    { at: 7.68 + 0.32, freq: 880.0, gain: 0.1 },
                    { at: 7.68 + 0.96, freq: 659.25, gain: 0.09 },
                    { at: 7.68 + 1.6, freq: 587.33, gain: 0.09 },
                ],
                harm2: 0.26,
                decay: 0.42,
                subGain: 0.11,
            };
    }
}

export function themeForCourse(courseId: string): MusicTheme {
    switch (courseId) {
        case "cloudbreak":
            return "twilight";
        case "frostpeak":
            return "frost";
        case "lantern":
            return "night";
        case "stormfront":
            return "storm";
        case "windworks":
            return "wind";
        default:
            return "day";
    }
}

/** Synthesises a 4-bar sky pad + bell melody for a course theme in async chunks. */
async function makeMusic(pieces: number, theme: MusicTheme): Promise<AudioBuffer> {
    const spec = getThemeSpec(theme);
    const rate = 8000;
    const bar = spec.bar;
    const chords = spec.chords;
    const melody = spec.melody;
    const bars = chords.length;
    const period = bar * bars;
    const length = Math.floor(period * rate);
    const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: rate });
    for (let ch = 0; ch < 2; ch += 1) {
        const data = buffer.getChannelData(ch);
        const detune = ch === 0 ? 0.9985 : 1.0015;
        const myPan = ch === 0 ? 0.85 : 0.3;
        for (let p = 0; p < pieces; p += 1) {
            const i0 = Math.floor((length * p) / pieces);
            const i1 = Math.floor((length * (p + 1)) / pieces);
            for (let i = i0; i < i1; i += 1) {
                const t = i / rate;
                const local = t % period;
                const barIndex = Math.min(bars - 1, Math.floor(local / bar));
                const bt = local - barIndex * bar;
                let padEnv = 1;
                if (bt < 0.55) {
                    padEnv = bt / 0.55;
                } else if (bt > bar - 0.7) {
                    padEnv = (bar - bt) / 0.7;
                }
                padEnv = padEnv * padEnv * (3 - 2 * padEnv);
                const chord = chords[barIndex] ?? chords[0] ?? [];
                let v = 0;
                for (let n = 0; n < chord.length; n += 1) {
                    const f = (chord[n] ?? 220) * detune;
                    const w = Math.sin(TAU * f * t) + spec.harm2 * Math.sin(TAU * f * 2 * t + 0.7);
                    v += w * (n === 0 ? 0.2 : 0.145);
                }
                v *= padEnv * 0.5;
                const root = chord[0] ?? 146.83;
                v += Math.sin(TAU * root * 0.5 * t) * spec.subGain * padEnv;
                for (let m = 0; m < melody.length; m += 1) {
                    const nt = melody[m];
                    if (nt === undefined) {
                        continue;
                    }
                    const dt = local - nt.at;
                    if (dt >= 0 && dt < 1.5) {
                        const pan = m % 2 === 0 ? myPan : 1 - myPan;
                        const e = dt < STEP ? dt / STEP : Math.exp(-(dt - STEP) / spec.decay);
                        const bell = Math.sin(TAU * nt.freq * dt) + 0.38 * Math.sin(TAU * nt.freq * 2 * dt);
                        v += bell * e * nt.gain * pan * 1.5;
                    }
                }
                data[i] = clampUnit(v * 0.85);
            }
            await task.wait(0.02);
        }
    }
    return buffer;
}

export function setMusicTheme(theme: MusicTheme): void {
    if (theme === activeTheme) {
        return;
    }
    activeTheme = theme;
    themeGen += 1;
    const gen = themeGen;
    const cached = musicCache.get(theme);
    if (cached !== undefined) {
        musicClip = cached;
        if (musicAudio !== undefined) {
            musicAudio.stop();
            musicAudio.setBuffer(cached).setLoop(true).setVolume(muted ? 0 : musicVolume).play();
        }
        return;
    }
    task.spawn(async (): Promise<void> => {
        const built = await makeMusic(6, theme);
        musicCache.set(theme, built);
        if (gen !== themeGen) {
            return;
        }
        musicClip = built;
        if (musicAudio !== undefined) {
            musicAudio.stop();
            musicAudio.setBuffer(built).setLoop(true).setVolume(muted ? 0 : musicVolume).play();
        }
    });
}

// --- Async initialisation ---------------------------------------------------

function ensureLoops(): void {
    if (rumbleAudio === undefined && rumbleClip !== undefined) {
        rumbleAudio = new Audio(listener);
        rumbleAudio.setBuffer(rumbleClip).setLoop(true).setVolume(0).play();
    }
    if (airAudio === undefined && airClip !== undefined) {
        airAudio = new Audio(listener);
        airAudio.setBuffer(airClip).setLoop(true).setVolume(0.022).setPlaybackRate(0.9).play();
    }
    if (musicAudio === undefined && musicClip !== undefined) {
        musicAudio = new Audio(listener);
        musicAudio.setBuffer(musicClip).setLoop(true).setVolume(musicVolume).play();
    }
}

async function buildAudio(): Promise<void> {
    clickClip = makeBuffer(0.06, RATE, 1, (t: number) => note(t, 0, 1180, 0.018, 0, 0.4));
    await task.wait(0.01);
    beepClip = makeBuffer(0.24, RATE, 1, (t: number) => note(t, 0, 523.25, 0.075, 3, 0.42));
    jumpClip = makeBuffer(0.28, RATE, 1, (t: number) => sweep(t, 0, 0.19, 300, 820, 0.46, 1) + sweep(t, 0, 0.19, 600, 1640, 0.13, 0));
    await task.wait(0.01);
    goClip = makeBuffer(0.85, RATE, 1, (t: number) => note(t, 0, 783.99, 0.34, 3, 0.38) + note(t, 0, 1046.5, 0.3, 0, 0.26) + note(t, 0.04, 1567.98, 0.28, 3, 0.2));
    await task.wait(0.01);
    landSoft = makeLand(0.35);
    landHard = makeLand(1);
    respawnClip = makeBuffer(0.3, RATE, 1, (t: number) => sweep(t, 0, 0.16, 280, 760, 0.36, 0) + note(t, 0.12, 1046.5, 0.07, 3, 0.16));
    await task.wait(0.01);
    const ladder = [0, 2, 4, 7, 9];
    for (let i = 0; i < ladder.length; i += 1) {
        starClips.push(makeStar(ladder[i] ?? 0));
        await task.wait(0.01);
    }
    checkpointClip = makeBuffer(0.85, RATE, 1, (t: number) =>
        note(t, 0, 880, 0.24, 3, 0.3) + note(t, 0.09, 1318.51, 0.28, 3, 0.28) + note(t, 0.18, 1760, 0.3, 3, 0.22),
    );
    await task.wait(0.01);
    boostClip = makeBuffer(0.5, RATE, 1, (t: number) => sweep(t, 0, 0.34, 170, 940, 0.34, 2) + sweep(t, 0, 0.36, 85, 420, 0.34, 0) + noise(t, 0, 0.32, 0.2, 3));
    await task.wait(0.01);
    fallClip = makeBuffer(0.75, RATE, 1, (t: number) => sweep(t, 0, 0.55, 760, 130, 0.4, 1) + sweep(t, 0, 0.55, 770, 128, 0.22, 0));
    await task.wait(0.01);
    bumperClip = makeBuffer(0.24, RATE, 1, (t: number) =>
        note(t, 0, 680, 0.09, 3, 0.38) + note(t, 0.015, 1020, 0.11, 0, 0.28) + sweep(t, 0, 0.08, 220, 95, 0.32, 0),
    );
    springClip = makeBuffer(0.38, RATE, 1, (t: number) =>
        sweep(t, 0, 0.26, 220, 860, 0.42, 1) + sweep(t, 0.04, 0.22, 440, 1320, 0.16, 0),
    );
    bonkClip = makeBuffer(0.2, RATE, 1, (t: number) =>
        sweep(t, 0, 0.11, 260, 88, 0.48, 0) + noise(t, 0, 0.05, 0.28, 3),
    );
    ringClip = makeBuffer(0.55, RATE, 1, (t: number) =>
        sweep(t, 0, 0.36, 520, 1560, 0.3, 0) +
        note(t, 0.02, 1046.5, 0.28, 3, 0.26) +
        note(t, 0.07, 1318.51, 0.32, 3, 0.22) +
        note(t, 0.12, 1567.98, 0.36, 0, 0.18),
    );
    smashClip = makeBuffer(0.42, RATE, 1, (t: number) =>
        sweep(t, 0, 0.14, 240, 52, 0.65, 0) +
        noise(t, 0, 0.22, 0.52, 2) +
        note(t, 0.01, 1420, 0.1, 3, 0.24) +
        note(t, 0.04, 1960, 0.14, 0, 0.22) +
        note(t, 0.08, 2480, 0.12, 0, 0.16),
    );
    slamClip = makeBuffer(0.34, RATE, 1, (t: number) =>
        sweep(t, 0, 0.16, 190, 44, 0.72, 0) + noise(t, 0, 0.1, 0.34, 3) + note(t, 0.015, 420, 0.12, 2, 0.18),
    );
    flowClip = makeBuffer(0.26, RATE, 1, (t: number) =>
        note(t, 0, 1046.5, 0.085, 3, 0.24) + note(t, 0.045, 1396.91, 0.11, 0, 0.2),
    );
    achievementClip = makeBuffer(0.9, RATE, 1, (t: number) =>
        note(t, 0, 783.99, 0.24, 3, 0.26) +
        note(t, 0.08, 987.77, 0.24, 3, 0.26) +
        note(t, 0.16, 1174.66, 0.28, 3, 0.28) +
        note(t, 0.26, 1567.98, 0.45, 0, 0.24),
    );
    morphGlassClip = makeBuffer(0.2, RATE, 1, (t: number) =>
        note(t, 0, 987.77, 0.09, 3, 0.28) + note(t, 0.03, 1318.51, 0.11, 0, 0.22),
    );
    morphLeadClip = makeBuffer(0.24, RATE, 1, (t: number) =>
        sweep(t, 0, 0.16, 210, 68, 0.52, 0) + note(t, 0.01, 320, 0.08, 2, 0.16),
    );
    morphBubbleClip = makeBuffer(0.24, RATE, 1, (t: number) =>
        sweep(t, 0, 0.18, 340, 1180, 0.34, 0) + note(t, 0.04, 1480, 0.1, 0, 0.2),
    );
    await task.wait(0.01);
    for (let i = 0; i < MEDAL_ORDER.length; i += 1) {
        const medal = MEDAL_ORDER[i] ?? "none";
        fanfareClips.push(makeFanfare(medal));
        await task.wait(0.01);
    }
    rumbleClip = await makeHarmonicLoop(0.8, 8000, 44, 18, 7.5, 1, 0, 3);
    airClip = await makeHarmonicLoop(1.6, 8000, 34, 110, 38, 1, 0.3, 3);
    ensureLoops();
    const initialTheme = activeTheme;
    const initialMusic = await makeMusic(6, initialTheme);
    musicCache.set(initialTheme, initialMusic);
    if (activeTheme === initialTheme) {
        musicClip = initialMusic;
        ensureLoops();
    }
    console.log("audio: synthesis complete");
}

let muted = false;

export function isMuted(): boolean {
    return muted;
}

export function setMuted(next: boolean): boolean {
    muted = next;
    if (muted) {
        if (rumbleAudio !== undefined) rumbleAudio.setVolume(0);
        if (airAudio !== undefined) airAudio.setVolume(0);
        if (musicAudio !== undefined) musicAudio.setVolume(0);
    } else if (airAudio !== undefined) {
        airAudio.setVolume(0.022);
    }
    return muted;
}

export function toggleMute(): boolean {
    return setMuted(!muted);
}

function playClip(clip: AudioBuffer | undefined, volume: number, rate: number = 1): void {
    if (clip === undefined || muted) {
        return;
    }
    audio.playOneShot(clip, volume, undefined, rate, "sfx");
}

// --- Public controls --------------------------------------------------------

export function click(): void {
    playClip(clickClip, 0.6);
}

export function beep(n: number): void {
    playClip(beepClip, 0.55, 1 + (3 - n) * 0.06);
}

export function go(): void {
    playClip(goClip, 0.6);
}

export function jump(): void {
    playClip(jumpClip, 0.45, 0.96 + Math.random() * 0.08);
}

export function land(strength: number): void {
    playClip(strength > 0.6 ? landHard : landSoft, 0.5 + strength * 0.25, 0.95 + Math.random() * 0.1);
}

export function star(count: number): void {
    const idx = Math.max(0, Math.min(starClips.length - 1, count - 1));
    playClip(starClips[idx], 0.62);
}

export function checkpoint(): void {
    playClip(checkpointClip, 0.55);
}

export function boost(): void {
    playClip(boostClip, 0.5);
}

export function fall(): void {
    playClip(fallClip, 0.5);
}

export function respawn(): void {
    playClip(respawnClip, 0.45);
}

export function bumper(): void {
    playClip(bumperClip, 0.62, 0.94 + Math.random() * 0.12);
}

export function spring(): void {
    playClip(springClip, 0.58, 0.96 + Math.random() * 0.08);
}

export function bonk(): void {
    playClip(bonkClip, 0.6, 0.92 + Math.random() * 0.14);
}

export function ring(): void {
    playClip(ringClip, 0.62);
}

export function smash(): void {
    playClip(smashClip, 0.72, 0.95 + Math.random() * 0.1);
}

export function slam(): void {
    playClip(slamClip, 0.68, 0.95 + Math.random() * 0.08);
}

export function flowChime(combo: number): void {
    playClip(flowClip, 0.44, 0.92 + Math.min(5, Math.max(1, combo)) * 0.11);
}

export function achievement(): void {
    playClip(achievementClip, 0.62);
}

export function morph(form: "glass" | "lead" | "bubble"): void {
    if (form === "lead") {
        playClip(morphLeadClip, 0.56);
    } else if (form === "bubble") {
        playClip(morphBubbleClip, 0.56);
    } else {
        playClip(morphGlassClip, 0.56);
    }
}

export function finish(medal: MedalKind): void {
    const idx = MEDAL_ORDER.indexOf(medal);
    playClip(fanfareClips[idx < 0 ? fanfareClips.length - 1 : idx], 0.7);
}

let rumbleVolume = 0;
let musicVolume = 0.44;

/** Adjusts the rolling rumble, wind whoosh, and music level to the marble's current speed and updraft lift. */
export function setRoll(speed: number, grounded: boolean, low: number, updraft: number = 0): void {
    if (muted) {
        if (rumbleAudio !== undefined) rumbleAudio.setVolume(0);
        if (airAudio !== undefined) airAudio.setVolume(0);
        if (musicAudio !== undefined) musicAudio.setVolume(0);
        return;
    }
    const k = Math.min(1, speed / 11);
    const target = grounded ? 0.04 + k * 0.4 : k * 0.14;
    rumbleVolume += (target - rumbleVolume) * 0.16;
    if (rumbleAudio !== undefined) {
        rumbleAudio.setVolume(rumbleVolume);
        rumbleAudio.setPlaybackRate(0.72 + k * 0.55 + low * 0.08);
    }
    if (airAudio !== undefined) {
        const airTarget = 0.022 + k * 0.028 + updraft * 0.11;
        airAudio.setVolume(airTarget);
        airAudio.setPlaybackRate(0.88 + k * 0.25 + updraft * 0.55);
    }
    const targetMusic = 0.4 - k * 0.08;
    musicVolume += (targetMusic - musicVolume) * 0.02;
    if (musicAudio !== undefined) {
        musicAudio.setVolume(musicVolume);
    }
}

task.spawn(buildAudio);
