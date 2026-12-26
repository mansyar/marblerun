import { Group, Mesh, Object3D, Quaternion, ShaderMaterial, Vector3 } from "three";
import { scene, storage } from "clay";
import * as s from "clay/modeling";
import { MARBLE_RADIUS } from "../settings";
import { GameMode, ghostKey } from "./modes";
import { SUN_DIRECTION } from "../world/environment";
import marbleVert from "./marble.vert.glsl";
import ghostFrag from "./ghost.frag.glsl";

const SAMPLE_DT = 0.1; // 10 Hz recording
const STRIDE = 7; // [x, y, z, qx, qy, qz, qw]
const MAX_SAMPLES = 900; // cap at 90 s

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

// Translucent cyan swirled ghost sphere wrapped in a pivot Group (same -R centering rule as marble.ts)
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
    },
    vertexShader: marbleVert,
    fragmentShader: ghostFrag,
    transparent: true,
    depthWrite: false,
});

export function syncGhostSun(): void {
    ghostMat.uniforms.uSunDir.value.copy(SUN_DIRECTION);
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
let recFrames: number[] = [];
let recSplits: number[] = [];
let nextSampleTime = 0;

const pA = new Vector3();
const pB = new Vector3();
const qA = new Quaternion();
const qB = new Quaternion();

function readRecord(courseId: string, mode: GameMode = "classic"): GhostRecord {
    const stored = storage.get<GhostRecord>(ghostKeyFor(courseId, mode), { frames: [], splits: [] });
    return {
        frames: Array.isArray(stored.frames) ? stored.frames : [],
        splits: Array.isArray(stored.splits) ? stored.splits : [],
    };
}

/** Loads the personal-best ghost & checkpoint splits for a course. */
export function loadGhost(courseId: string, mode: GameMode = "classic"): void {
    const rec = readRecord(courseId, mode);
    pbFrames = rec.frames;
    pbSplits = rec.splits;
    hideGhost();
}

export function hasGhost(): boolean {
    return pbFrames.length >= STRIDE * 2;
}

export function hideGhost(): void {
    ghostRoot.visible = false;
}

/** Clears live recording buffers for a fresh run. */
export function startGhostRun(): void {
    recFrames = [];
    recSplits = [];
    nextSampleTime = 0;
    ghostRoot.visible = hasGhost();
}

/** Records one sample if due and advances playback of the PB ghost marble. */
export function stepGhost(time: number, pos: Vector3, rot: Quaternion): void {
    // 1) Record current player marble at 10 Hz.
    if (time >= nextSampleTime && recFrames.length < MAX_SAMPLES * STRIDE) {
        recFrames.push(round3(pos.x), round3(pos.y), round3(pos.z), round3(rot.x), round3(rot.y), round3(rot.z), round3(rot.w));
        nextSampleTime += SAMPLE_DT;
    }

    // 2) Playback PB ghost smoothly via lerp/slerp.
    const count = Math.floor(pbFrames.length / STRIDE);
    if (count < 2) {
        ghostRoot.visible = false;
        return;
    }
    const fIdx = Math.max(0, time / SAMPLE_DT);
    const i0 = Math.min(count - 1, Math.floor(fIdx));
    const i1 = Math.min(count - 1, i0 + 1);
    const alpha = Math.max(0, Math.min(1, fIdx - i0));
    const o0 = i0 * STRIDE;
    const o1 = i1 * STRIDE;
    pA.set(pbFrames[o0]!, pbFrames[o0 + 1]!, pbFrames[o0 + 2]!);
    pB.set(pbFrames[o1]!, pbFrames[o1 + 1]!, pbFrames[o1 + 2]!);
    qA.set(pbFrames[o0 + 3]!, pbFrames[o0 + 4]!, pbFrames[o0 + 5]!, pbFrames[o0 + 6]!);
    qB.set(pbFrames[o1 + 3]!, pbFrames[o1 + 4]!, pbFrames[o1 + 5]!, pbFrames[o1 + 6]!);
    ghostRoot.position.copy(pA).lerp(pB, alpha);
    ghostRoot.quaternion.copy(qA).slerp(qB, alpha);
    ghostRoot.visible = true;
}

/** Records a checkpoint split time and returns delta vs PB (negative = ahead), or undefined if no PB split exists. */
export function recordSplit(cpZeroIndex: number, splitTime: number): number | undefined {
    recSplits[cpZeroIndex] = round3(splitTime);
    const prev = pbSplits[cpZeroIndex];
    if (prev === undefined || prev <= 0) {
        return undefined;
    }
    return splitTime - prev;
}

/** Saves the finished run as the new PB ghost & split table for the active course. */
export function saveGhostBest(courseId: string, finalPos: Vector3, finalRot: Quaternion, mode: GameMode = "classic"): void {
    recFrames.push(round3(finalPos.x), round3(finalPos.y), round3(finalPos.z), round3(finalRot.x), round3(finalRot.y), round3(finalRot.z), round3(finalRot.w));
    pbFrames = recFrames.slice();
    pbSplits = recSplits.slice();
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
