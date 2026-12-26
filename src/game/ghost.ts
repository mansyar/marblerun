import { Color, Group, Mesh, Object3D, Quaternion, ShaderMaterial, Vector3 } from "three";
import { scene, storage } from "clay";
import * as s from "clay/modeling";
import { MARBLE_RADIUS } from "../settings";
import type { CenterSample } from "../track/course";
import { GameMode, ghostKey } from "./modes";
import { buildGhostProgressCurve, GHOST_SAMPLE_DT, GHOST_STRIDE, PaceKind, PacePreference } from "../shared/pace";
import { SUN_DIRECTION } from "../world/environment";
import marbleVert from "./marble.vert.glsl";
import ghostFrag from "./ghost.frag.glsl";

const SAMPLE_DT = GHOST_SAMPLE_DT; // 10 Hz recording
const STRIDE = GHOST_STRIDE; // [x, y, z, qx, qy, qz, qw]
const MAX_SAMPLES = 900; // cap at 90 s

export type ActiveGhostKind = "none" | "pb" | "gold" | "platinum";

export type GhostRecord = {
    frames: number[];
    splits: number[];
};

function ghostKeyFor(courseId: string, mode: GameMode = "classic"): string {
    return ghostKey(courseId, mode);
}

function round3(n: number): number {
    return Math.round(n * 1000) / 1000;
}

// Translucent swirled ghost sphere wrapped in a pivot Group (same -R centering rule as marble.ts)
// so its recorded quaternion roll is clearly visible with zero UV seams.
s.units("m");
s.detail(24);
const ghostPart = s.sphere("ghostBall", MARBLE_RADIUS * 2);
s.at(ghostPart, { z: -MARBLE_RADIUS });

const ghostMat = new ShaderMaterial({
    uniforms: {
        uRadius: { value: MARBLE_RADIUS },
        uOpacity: { value: 0.62 },
        uSunDir: { value: SUN_DIRECTION.clone() },
        uBaseCol: { value: new Color(0.02, 0.44, 0.86) },
        uSwirlCol: { value: new Color(0.28, 0.9, 1.0) },
    },
    vertexShader: marbleVert,
    fragmentShader: ghostFrag,
    transparent: true,
    depthWrite: false,
});

export function syncGhostSun(): void {
    ghostMat.uniforms.uSunDir.value.copy(SUN_DIRECTION);
}

function applyGhostTint(kind: ActiveGhostKind | "replay"): void {
    if (kind === "gold") {
        ghostMat.uniforms.uBaseCol.value.setRGB(0.72, 0.44, 0.04);
        ghostMat.uniforms.uSwirlCol.value.setRGB(1.0, 0.86, 0.34);
        ghostMat.uniforms.uOpacity.value = 0.56;
    } else if (kind === "platinum") {
        ghostMat.uniforms.uBaseCol.value.setRGB(0.32, 0.72, 0.96);
        ghostMat.uniforms.uSwirlCol.value.setRGB(0.92, 0.99, 1.0);
        ghostMat.uniforms.uOpacity.value = 0.58;
    } else if (kind === "replay") {
        ghostMat.uniforms.uBaseCol.value.setRGB(0.05, 0.34, 0.88);
        ghostMat.uniforms.uSwirlCol.value.setRGB(0.36, 0.94, 1.0);
        ghostMat.uniforms.uOpacity.value = 0.92;
    } else {
        ghostMat.uniforms.uBaseCol.value.setRGB(0.02, 0.44, 0.86);
        ghostMat.uniforms.uSwirlCol.value.setRGB(0.28, 0.9, 1.0);
        ghostMat.uniforms.uOpacity.value = 0.62;
    }
}

const ghostRoot = new Group();
ghostRoot.name = "ghostMarble";
ghostPart.mesh.traverse((o: Object3D): void => {
    if (o instanceof Mesh) {
        o.material = ghostMat;
        o.castShadow = false;
        o.receiveShadow = false;
    }
});
ghostRoot.add(ghostPart.mesh);
ghostRoot.visible = false;
scene.add(ghostRoot);

let pbFrames: number[] = [];
let pbSplits: number[] = [];
let pbProgress: number[] = [];
let goldFrames: number[] = [];
let goldProgress: number[] = [];
let platFrames: number[] = [];
let platProgress: number[] = [];
let pacePref: PacePreference = "auto";
let recFrames: number[] = [];
let recSplits: number[] = [];
let lastRunFrames: number[] = [];
let nextSampleTime = 0;

const pA = new Vector3();
const pB = new Vector3();
const qA = new Quaternion();
const qB = new Quaternion();
const pOut = new Vector3();
const qOut = new Quaternion();

function readRecord(courseId: string, mode: GameMode = "classic"): GhostRecord {
    const stored = storage.get<GhostRecord>(ghostKeyFor(courseId, mode), { frames: [], splits: [] });
    return {
        frames: Array.isArray(stored.frames) ? stored.frames : [],
        splits: Array.isArray(stored.splits) ? stored.splits : [],
    };
}

export function setPaceGhosts(
    gold: { frames: number[]; progress: number[] },
    platinum: { frames: number[]; progress: number[] },
): void {
    goldFrames = gold.frames;
    goldProgress = gold.progress;
    platFrames = platinum.frames;
    platProgress = platinum.progress;
}

export function clearPaceGhosts(): void {
    goldFrames = [];
    goldProgress = [];
    platFrames = [];
    platProgress = [];
}

export function setPacePreference(pref: PacePreference): void {
    pacePref = pref;
}

export function getPacePreference(): PacePreference {
    return pacePref;
}

export function getActiveGhostKind(): ActiveGhostKind {
    if (pacePref === "off") {
        return "none";
    }
    if (pacePref === "gold" && goldFrames.length >= STRIDE * 2) {
        return "gold";
    }
    if (pacePref === "platinum" && platFrames.length >= STRIDE * 2) {
        return "platinum";
    }
    if (pbFrames.length >= STRIDE * 2) {
        return "pb";
    }
    if (goldFrames.length >= STRIDE * 2) {
        return "gold";
    }
    if (platFrames.length >= STRIDE * 2) {
        return "platinum";
    }
    return "none";
}

function activeFramesForKind(kind: ActiveGhostKind): number[] {
    if (kind === "pb") {
        return pbFrames;
    }
    if (kind === "gold") {
        return goldFrames;
    }
    if (kind === "platinum") {
        return platFrames;
    }
    return [];
}

function activeProgressForKind(kind: ActiveGhostKind): number[] {
    if (kind === "pb") {
        return pbProgress;
    }
    if (kind === "gold") {
        return goldProgress;
    }
    if (kind === "platinum") {
        return platProgress;
    }
    return [];
}

/** Loads the personal-best ghost & checkpoint splits for a course. */
export function loadGhost(
    courseId: string,
    mode: GameMode = "classic",
    samples?: CenterSample[],
    finishS?: number,
): void {
    const rec = readRecord(courseId, mode);
    pbFrames = rec.frames;
    pbSplits = rec.splits;
    if (samples !== undefined && finishS !== undefined && finishS > 0 && pbFrames.length >= STRIDE * 2) {
        pbProgress = buildGhostProgressCurve(pbFrames, samples, finishS);
    } else {
        pbProgress = [];
    }
    hideGhost();
}

export function hasPbGhost(): boolean {
    return pbFrames.length >= STRIDE * 2;
}

export function hasGhost(): boolean {
    return getActiveGhostKind() !== "none";
}

export function hideGhost(): void {
    ghostRoot.visible = false;
}

/** Clears live recording buffers for a fresh run. */
export function startGhostRun(): void {
    recFrames = [];
    recSplits = [];
    nextSampleTime = 0;
    const kind = getActiveGhostKind();
    if (kind !== "none") {
        applyGhostTint(kind);
        ghostRoot.visible = true;
    } else {
        ghostRoot.visible = false;
    }
}

function sampleFramesAt(frames: number[], time: number, outPos: Vector3, outRot: Quaternion): boolean {
    const count = Math.floor(frames.length / STRIDE);
    if (count < 2) {
        return false;
    }
    const fIdx = Math.max(0, time / SAMPLE_DT);
    const i0 = Math.min(count - 1, Math.floor(fIdx));
    const i1 = Math.min(count - 1, i0 + 1);
    const alpha = Math.max(0, Math.min(1, fIdx - i0));
    const o0 = i0 * STRIDE;
    const o1 = i1 * STRIDE;
    pA.set(frames[o0]!, frames[o0 + 1]!, frames[o0 + 2]!);
    pB.set(frames[o1]!, frames[o1 + 1]!, frames[o1 + 2]!);
    qA.set(frames[o0 + 3]!, frames[o0 + 4]!, frames[o0 + 5]!, frames[o0 + 6]!);
    qB.set(frames[o1 + 3]!, frames[o1 + 4]!, frames[o1 + 5]!, frames[o1 + 6]!);
    outPos.copy(pA).lerp(pB, alpha);
    outRot.copy(qA).slerp(qB, alpha);
    return true;
}

/** Records one sample if due and advances playback of the active ghost marble. */
export function stepGhost(time: number, pos: Vector3, rot: Quaternion): void {
    // 1) Record current player marble at 10 Hz.
    if (time >= nextSampleTime && recFrames.length < MAX_SAMPLES * STRIDE) {
        recFrames.push(round3(pos.x), round3(pos.y), round3(pos.z), round3(rot.x), round3(rot.y), round3(rot.z), round3(rot.w));
        nextSampleTime += SAMPLE_DT;
    }

    // 2) Playback active ghost smoothly via lerp/slerp.
    const kind = getActiveGhostKind();
    const frames = activeFramesForKind(kind);
    if (kind === "none" || !sampleFramesAt(frames, time, pOut, qOut)) {
        ghostRoot.visible = false;
        return;
    }
    ghostRoot.position.copy(pOut);
    ghostRoot.quaternion.copy(qOut);
    applyGhostTint(kind);
    ghostRoot.visible = true;
}

/** Returns 0..1 progress of the active ghost at `time`, or -1 when unavailable. */
export function getGhostProgress(time: number): number {
    const kind = getActiveGhostKind();
    const curve = activeProgressForKind(kind);
    if (kind === "none" || curve.length < 2) {
        return -1;
    }
    const fIdx = Math.max(0, time / SAMPLE_DT);
    const i0 = Math.min(curve.length - 1, Math.floor(fIdx));
    const i1 = Math.min(curve.length - 1, i0 + 1);
    const alpha = Math.max(0, Math.min(1, fIdx - i0));
    return curve[i0]! + (curve[i1]! - curve[i0]!) * alpha;
}

/** Records a checkpoint split time and returns delta vs PB (negative = ahead), or undefined if no PB split exists. */
export function recordSplit(cpZeroIndex: number, splitTime: number): number | undefined {
    recSplits[cpZeroIndex] = round3(splitTime);
    if (getActiveGhostKind() !== "pb") {
        return undefined;
    }
    const prev = pbSplits[cpZeroIndex];
    if (prev === undefined || prev <= 0) {
        return undefined;
    }
    return splitTime - prev;
}

/** Saves the just-completed run into memory so Watch Replay always works even without a PB. */
export function saveLastRun(finalPos: Vector3, finalRot: Quaternion): void {
    const frames = recFrames.slice();
    frames.push(round3(finalPos.x), round3(finalPos.y), round3(finalPos.z), round3(finalRot.x), round3(finalRot.y), round3(finalRot.z), round3(finalRot.w));
    lastRunFrames = frames;
}

export function hasReplay(): boolean {
    return lastRunFrames.length >= STRIDE * 2;
}

export function getReplayDuration(): number {
    return Math.max(0, (Math.floor(lastRunFrames.length / STRIDE) - 1) * SAMPLE_DT);
}

/** Advances the ghost marble along the saved replay; returns false when finished. */
export function stepReplay(time: number, outPos: Vector3): boolean {
    const dur = getReplayDuration();
    if (!hasReplay() || time >= dur + 0.35) {
        ghostRoot.visible = false;
        return false;
    }
    const clamped = Math.min(dur, Math.max(0, time));
    applyGhostTint("replay");
    sampleFramesAt(lastRunFrames, clamped, pOut, qOut);
    ghostRoot.position.copy(pOut);
    ghostRoot.quaternion.copy(qOut);
    ghostRoot.visible = true;
    outPos.copy(pOut);
    return true;
}

/** Saves the finished run as the new PB ghost & split table for the active course. */
export function saveGhostBest(
    courseId: string,
    finalPos: Vector3,
    finalRot: Quaternion,
    mode: GameMode = "classic",
    samples?: CenterSample[],
    finishS?: number,
): void {
    const frames = recFrames.slice();
    frames.push(round3(finalPos.x), round3(finalPos.y), round3(finalPos.z), round3(finalRot.x), round3(finalRot.y), round3(finalRot.z), round3(finalRot.w));
    pbFrames = frames;
    pbSplits = recSplits.slice();
    lastRunFrames = frames.slice();
    if (samples !== undefined && finishS !== undefined && finishS > 0) {
        pbProgress = buildGhostProgressCurve(pbFrames, samples, finishS);
    }
    storage.set<GhostRecord>(ghostKeyFor(courseId, mode), { frames: pbFrames, splits: pbSplits });
}

/** Debug/test helper returning current PB frame count. */
export function getGhostFrameCount(): number {
    return Math.floor(pbFrames.length / STRIDE);
}

/** Debug/test helper returning current ghost visibility. */
export function isGhostVisible(): boolean {
    return ghostRoot.visible;
}
