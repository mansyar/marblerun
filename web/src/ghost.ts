import { Color, Mesh, Quaternion, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import { MARBLE_RADIUS } from "../../src/settings";
import type { CenterSample } from "../../src/track/course";
import { buildGhostProgressCurve, GHOST_SAMPLE_DT, GHOST_STRIDE, PacePreference } from "../../src/shared/pace";
import { scene, SUN_DIRECTION } from "./environment";
import { GameMode, ghostKey } from "./modes";
import marbleVert from "../../src/game/marble.vert.glsl?raw";
import ghostFrag from "../../src/game/ghost.frag.glsl?raw";

const SAMPLE_DT = GHOST_SAMPLE_DT;
const STRIDE = GHOST_STRIDE;
const MAX_SAMPLES = 900;

export type ActiveGhostKind = "none" | "pb" | "opponent" | "gold" | "platinum";

type GhostRecord = { frames: number[]; splits: number[] };

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

const ghostMat = new ShaderMaterial({
  uniforms: {
    uRadius: { value: 0 }, // centred Three.js SphereGeometry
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

const ghostMesh = new Mesh(new SphereGeometry(MARBLE_RADIUS, 24, 18), ghostMat);
ghostMesh.name = "ghostMarble";
ghostMesh.visible = false;
scene.add(ghostMesh);

let pbFrames: number[] = [];
let pbSplits: number[] = [];
let pbProgress: number[] = [];
let oppFrames: number[] = [];
let oppSplits: number[] = [];
let oppProgress: number[] = [];
let oppLabel = "";
let goldFrames: number[] = [];
let goldProgress: number[] = [];
let platFrames: number[] = [];
let platProgress: number[] = [];
let pacePref: PacePreference = "auto";
let recFrames: number[] = [];
let recSplits: number[] = [];
let lastRunFrames: number[] = [];
let nextSampleTime = 0;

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
  if (pacePref === "off") return "none";
  if (oppFrames.length >= STRIDE * 2) return "opponent";
  if (pacePref === "gold" && goldFrames.length >= STRIDE * 2) return "gold";
  if (pacePref === "platinum" && platFrames.length >= STRIDE * 2) return "platinum";
  if (pbFrames.length >= STRIDE * 2) return "pb";
  if (goldFrames.length >= STRIDE * 2) return "gold";
  if (platFrames.length >= STRIDE * 2) return "platinum";
  return "none";
}

function activeFramesForKind(kind: ActiveGhostKind): number[] {
  if (kind === "opponent") return oppFrames;
  if (kind === "pb") return pbFrames;
  if (kind === "gold") return goldFrames;
  if (kind === "platinum") return platFrames;
  return [];
}

function activeProgressForKind(kind: ActiveGhostKind): number[] {
  if (kind === "opponent") return oppProgress;
  if (kind === "pb") return pbProgress;
  if (kind === "gold") return goldProgress;
  if (kind === "platinum") return platProgress;
  return [];
}

function activeSplits(): number[] {
  return getActiveGhostKind() === "opponent" ? oppSplits : getActiveGhostKind() === "pb" ? pbSplits : [];
}

export function setOpponentGhost(
  frames: number[],
  splits: number[],
  label: string,
  samples?: CenterSample[],
  finishS?: number,
): void {
  oppFrames = frames.slice();
  oppSplits = splits.slice();
  oppLabel = label;
  oppProgress = samples && finishS && finishS > 0 && oppFrames.length >= STRIDE * 2
    ? buildGhostProgressCurve(oppFrames, samples, finishS)
    : [];
}

export function clearOpponentGhost(): void {
  oppFrames = [];
  oppSplits = [];
  oppProgress = [];
  oppLabel = "";
}

export function getOpponentLabel(): string {
  return oppLabel;
}

export function getRecordedGhost(finalPos: Vector3, finalRot: Quaternion): { frames: number[]; splits: number[] } {
  const frames = recFrames.slice();
  frames.push(round3(finalPos.x), round3(finalPos.y), round3(finalPos.z), round3(finalRot.x), round3(finalRot.y), round3(finalRot.z), round3(finalRot.w));
  return { frames, splits: recSplits.slice() };
}

const pA = new Vector3();
const pB = new Vector3();
const qA = new Quaternion();
const qB = new Quaternion();

export function loadGhost(
  courseId: string,
  mode: GameMode = "classic",
  samples?: CenterSample[],
  finishS?: number,
): void {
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
  pbProgress = samples && finishS && finishS > 0 && pbFrames.length >= STRIDE * 2
    ? buildGhostProgressCurve(pbFrames, samples, finishS)
    : [];
  hideGhost();
}

export function hasPbGhost(): boolean {
  return pbFrames.length >= STRIDE * 2;
}

export function hasGhost(): boolean {
  return getActiveGhostKind() !== "none";
}

export function hideGhost(): void {
  ghostMesh.visible = false;
}

export function startGhostRun(): void {
  recFrames = [];
  recSplits = [];
  nextSampleTime = 0;
  const kind = getActiveGhostKind();
  if (kind !== "none") {
    applyGhostTint(kind);
    ghostMesh.visible = true;
  } else {
    ghostMesh.visible = false;
  }
}

function sampleFramesAt(frames: number[], time: number, outPos: Vector3, outRot: Quaternion): boolean {
  const count = Math.floor(frames.length / STRIDE);
  if (count < 2) return false;
  const fIdx = Math.max(0, time / SAMPLE_DT);
  const i0 = Math.min(count - 1, Math.floor(fIdx));
  const i1 = Math.min(count - 1, i0 + 1);
  const alpha = Math.max(0, Math.min(1, fIdx - i0));
  const o0 = i0 * STRIDE;
  const o1 = i1 * STRIDE;
  pA.set(frames[o0], frames[o0 + 1], frames[o0 + 2]);
  pB.set(frames[o1], frames[o1 + 1], frames[o1 + 2]);
  qA.set(frames[o0 + 3], frames[o0 + 4], frames[o0 + 5], frames[o0 + 6]);
  qB.set(frames[o1 + 3], frames[o1 + 4], frames[o1 + 5], frames[o1 + 6]);
  outPos.copy(pA).lerp(pB, alpha);
  outRot.copy(qA).slerp(qB, alpha);
  return true;
}

export function stepGhost(time: number, pos: Vector3, rot: Quaternion): void {
  if (time >= nextSampleTime && recFrames.length < MAX_SAMPLES * STRIDE) {
    recFrames.push(round3(pos.x), round3(pos.y), round3(pos.z), round3(rot.x), round3(rot.y), round3(rot.z), round3(rot.w));
    nextSampleTime += SAMPLE_DT;
  }
  const kind = getActiveGhostKind();
  const frames = activeFramesForKind(kind);
  if (kind === "none" || !sampleFramesAt(frames, time, ghostMesh.position, ghostMesh.quaternion)) {
    ghostMesh.visible = false;
    return;
  }
  applyGhostTint(kind);
  ghostMesh.visible = true;
}

export function getGhostProgress(time: number): number {
  const kind = getActiveGhostKind();
  const curve = activeProgressForKind(kind);
  if (kind === "none" || curve.length < 2) return -1;
  const fIdx = Math.max(0, time / SAMPLE_DT);
  const i0 = Math.min(curve.length - 1, Math.floor(fIdx));
  const i1 = Math.min(curve.length - 1, i0 + 1);
  const alpha = Math.max(0, Math.min(1, fIdx - i0));
  return curve[i0] + (curve[i1] - curve[i0]) * alpha;
}

export function recordSplit(cpZeroIndex: number, splitTime: number): number | undefined {
  recSplits[cpZeroIndex] = round3(splitTime);
  const prev = activeSplits()[cpZeroIndex];
  if (prev === undefined || prev <= 0) return undefined;
  return splitTime - prev;
}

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

export function stepReplay(time: number, outPos: Vector3): boolean {
  const dur = getReplayDuration();
  if (!hasReplay() || time >= dur + 0.35) {
    ghostMesh.visible = false;
    return false;
  }
  const clamped = Math.min(dur, Math.max(0, time));
  applyGhostTint("replay");
  sampleFramesAt(lastRunFrames, clamped, ghostMesh.position, ghostMesh.quaternion);
  ghostMesh.visible = true;
  outPos.copy(ghostMesh.position);
  return true;
}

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
  if (samples && finishS && finishS > 0) {
    pbProgress = buildGhostProgressCurve(pbFrames, samples, finishS);
  }
  try {
    localStorage.setItem(ghostKey(courseId, mode), JSON.stringify({ frames: pbFrames, splits: pbSplits }));
  } catch { /* ignore quota */ }
}
