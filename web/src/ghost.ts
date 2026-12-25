import { Mesh, Quaternion, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import { MARBLE_RADIUS } from "../../src/settings";
import { scene } from "./environment";
import { GameMode, ghostKey } from "./modes";
import marbleVert from "../../src/game/marble.vert.glsl?raw";
import ghostFrag from "../../src/game/ghost.frag.glsl?raw";

const SAMPLE_DT = 0.1;
const STRIDE = 7;
const MAX_SAMPLES = 900;

type GhostRecord = { frames: number[]; splits: number[] };

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

const ghostMat = new ShaderMaterial({
  uniforms: {
    uRadius: { value: 0 }, // centred Three.js SphereGeometry
    uOpacity: { value: 0.62 },
  },
  vertexShader: marbleVert,
  fragmentShader: ghostFrag,
  transparent: true,
  depthWrite: false,
});

const ghostMesh = new Mesh(new SphereGeometry(MARBLE_RADIUS, 24, 18), ghostMat);
ghostMesh.name = "ghostMarble";
ghostMesh.visible = false;
scene.add(ghostMesh);

let pbFrames: number[] = [];
let pbSplits: number[] = [];
let recFrames: number[] = [];
let recSplits: number[] = [];
let nextSampleTime = 0;

const pA = new Vector3();
const pB = new Vector3();
const qA = new Quaternion();
const qB = new Quaternion();

export function loadGhost(courseId: string, mode: GameMode = "classic"): void {
  try {
    const raw = localStorage.getItem(ghostKey(courseId, mode));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GhostRecord>;
      pbFrames = Array.isArray(parsed.frames) ? parsed.frames : [];
      pbSplits = Array.isArray(parsed.splits) ? parsed.splits : [];
    } else {
      pbFrames = [];
      pbSplits = [];
    }
  } catch {
    pbFrames = [];
    pbSplits = [];
  }
  hideGhost();
}

export function hasGhost(): boolean {
  return pbFrames.length >= STRIDE * 2;
}

export function hideGhost(): void {
  ghostMesh.visible = false;
}

export function startGhostRun(): void {
  recFrames = [];
  recSplits = [];
  nextSampleTime = 0;
  ghostMesh.visible = hasGhost();
}

export function stepGhost(time: number, pos: Vector3, rot: Quaternion): void {
  if (time >= nextSampleTime && recFrames.length < MAX_SAMPLES * STRIDE) {
    recFrames.push(round3(pos.x), round3(pos.y), round3(pos.z), round3(rot.x), round3(rot.y), round3(rot.z), round3(rot.w));
    nextSampleTime += SAMPLE_DT;
  }
  const count = Math.floor(pbFrames.length / STRIDE);
  if (count < 2) {
    ghostMesh.visible = false;
    return;
  }
  const fIdx = Math.max(0, time / SAMPLE_DT);
  const i0 = Math.min(count - 1, Math.floor(fIdx));
  const i1 = Math.min(count - 1, i0 + 1);
  const alpha = Math.max(0, Math.min(1, fIdx - i0));
  const o0 = i0 * STRIDE;
  const o1 = i1 * STRIDE;
  pA.set(pbFrames[o0], pbFrames[o0 + 1], pbFrames[o0 + 2]);
  pB.set(pbFrames[o1], pbFrames[o1 + 1], pbFrames[o1 + 2]);
  qA.set(pbFrames[o0 + 3], pbFrames[o0 + 4], pbFrames[o0 + 5], pbFrames[o0 + 6]);
  qB.set(pbFrames[o1 + 3], pbFrames[o1 + 4], pbFrames[o1 + 5], pbFrames[o1 + 6]);
  ghostMesh.position.copy(pA).lerp(pB, alpha);
  ghostMesh.quaternion.copy(qA).slerp(qB, alpha);
  ghostMesh.visible = true;
}

export function recordSplit(cpZeroIndex: number, splitTime: number): number | undefined {
  recSplits[cpZeroIndex] = round3(splitTime);
  const prev = pbSplits[cpZeroIndex];
  if (prev === undefined || prev <= 0) return undefined;
  return splitTime - prev;
}

export function saveGhostBest(courseId: string, finalPos: Vector3, finalRot: Quaternion, mode: GameMode = "classic"): void {
  recFrames.push(round3(finalPos.x), round3(finalPos.y), round3(finalPos.z), round3(finalRot.x), round3(finalRot.y), round3(finalRot.z), round3(finalRot.w));
  pbFrames = recFrames.slice();
  pbSplits = recSplits.slice();
  try {
    localStorage.setItem(ghostKey(courseId, mode), JSON.stringify({ frames: pbFrames, splits: pbSplits }));
  } catch { /* ignore quota */ }
}
