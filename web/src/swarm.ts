import { Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from "three";
import { MARBLE_RADIUS } from "../../src/settings";
import { scene } from "./environment";
import { fetchSwarm, SwarmGhost } from "./online";
import type { GameMode } from "./modes";

const SAMPLE_DT = 0.1;
const STRIDE = 7;
const SWARM_KEY = "skyrail.swarm.v1";

const SKIN_HEX: Record<string, number> = {
  cobalt: 0x3ec8ff,
  ember: 0xff7742,
  jade: 0x48f2ba,
  opal: 0xeb84e0,
  obsidian: 0xa6bede,
  solar: 0xffc63d,
  aurora: 0x7effdf,
};

function readEnabled(): boolean {
  try {
    const v = localStorage.getItem(SWARM_KEY);
    return v === null ? true : v === "1";
  } catch {
    return true;
  }
}

let enabled = readEnabled();

const swarmRoot = new Group();
swarmRoot.name = "ghostSwarm";
scene.add(swarmRoot);

const sharedGeo = new SphereGeometry(MARBLE_RADIUS * 0.86, 12, 10);

type SwarmEntry = {
  mesh: Mesh;
  mat: MeshBasicMaterial;
  frames: number[];
  count: number;
};

let entries: SwarmEntry[] = [];
let loadSeq = 0;

export function isSwarmEnabled(): boolean {
  return enabled;
}

export function toggleSwarm(): boolean {
  enabled = !enabled;
  try {
    localStorage.setItem(SWARM_KEY, enabled ? "1" : "0");
  } catch {
    /* ignore */
  }
  swarmRoot.visible = enabled;
  return enabled;
}

export function clearSwarm(): void {
  loadSeq += 1;
  while (swarmRoot.children.length > 0) {
    const c = swarmRoot.children[swarmRoot.children.length - 1];
    swarmRoot.remove(c);
  }
  for (const e of entries) e.mat.dispose();
  entries = [];
}

export function hideSwarm(): void {
  for (const e of entries) e.mesh.visible = false;
}

export function getSwarmCount(): number {
  return entries.length;
}

export async function loadSwarm(courseId: string, mode: GameMode): Promise<number> {
  clearSwarm();
  if (!enabled || mode === "endless") return 0;
  const seq = ++loadSeq;
  const data: SwarmGhost[] = await fetchSwarm(courseId, mode);
  if (seq !== loadSeq) return 0;

  for (const g of data) {
    if (!Array.isArray(g.frames) || g.frames.length < STRIDE * 2) continue;
    const mat = new MeshBasicMaterial({
      color: SKIN_HEX[g.skin] ?? 0x6ce2ff,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const mesh = new Mesh(sharedGeo, mat);
    mesh.visible = false;
    swarmRoot.add(mesh);
    entries.push({ mesh, mat, frames: g.frames, count: Math.floor(g.frames.length / STRIDE) });
  }
  swarmRoot.visible = enabled;
  return entries.length;
}

const pA = new Vector3();
const pB = new Vector3();

export function stepSwarm(time: number, playerPos?: Vector3): void {
  if (!enabled || entries.length === 0) return;
  const fIdx = Math.max(0, time / SAMPLE_DT);
  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];
    if (e.count < 2) {
      e.mesh.visible = false;
      continue;
    }
    const i0 = Math.min(e.count - 1, Math.floor(fIdx));
    const i1 = Math.min(e.count - 1, i0 + 1);
    const alpha = Math.max(0, Math.min(1, fIdx - i0));
    const o0 = i0 * STRIDE;
    const o1 = i1 * STRIDE;
    pA.set(e.frames[o0], e.frames[o0 + 1], e.frames[o0 + 2]);
    pB.set(e.frames[o1], e.frames[o1 + 1], e.frames[o1 + 2]);
    e.mesh.position.copy(pA).lerp(pB, alpha);
    if (playerPos) {
      const dist = e.mesh.position.distanceTo(playerPos);
      // Smoothly fade overlapping swarm ghosts right beside the player marble so your ball stays crisp.
      const k = Math.max(0, Math.min(1, (dist - 0.35) / 1.0));
      e.mat.opacity = 0.05 + k * 0.31;
    } else {
      e.mat.opacity = 0.36;
    }
    e.mesh.visible = true;
  }
}
