import RAPIER from "@dimforge/rapier3d-compat";
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
} from "three";
import { CenterSample, COURSE_STEP, sampleAt, trackPoint } from "../../src/track/course";
import { scene } from "./environment";
import { propsScene } from "./world";
import { burst } from "./particles";

const PALETTE = [0xf7ecd4, 0xf2683f, 0x2bb3c4, 0xffd152, 0x56d4a4, 0xa88ef0];

// Closed U-flume cross-section (right u, up v) — top surface + solid sides + flat bottom.
const PROFILE: Array<[number, number]> = [
  [-0.92, 0.48],
  [-0.72, 0.16],
  [-0.36, 0.0],
  [0.0, 0.0],
  [0.36, 0.0],
  [0.72, 0.16],
  [0.92, 0.48],
  [1.06, 0.48],
  [0.94, -0.22],
  [-0.94, -0.22],
  [-1.06, 0.48],
];

const texLoader = new TextureLoader();
function loadTex(url: string, srgb: boolean) {
  const t = texLoader.load(url);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  if (srgb) t.colorSpace = SRGBColorSpace;
  return t;
}

const baseMap = loadTex("/assets/textures/materials/ceramic/base_color.jpg", true);
const normMap = loadTex("/assets/textures/materials/ceramic/normal.jpg", false);
const roughMap = loadTex("/assets/textures/materials/ceramic/roughness.jpg", false);

const trackMats = PALETTE.map(
  (color) =>
    new MeshStandardMaterial({
      color,
      map: baseMap,
      normalMap: normMap,
      roughnessMap: roughMap,
      roughness: 0.36,
      metalness: 0.02,
    }),
);

const goldMat = new MeshStandardMaterial({ color: 0xffc538, metalness: 0.15, roughness: 0.28, emissive: 0xffa000, emissiveIntensity: 1.5 });
const chevronMat = new MeshStandardMaterial({ color: 0x0c3140, metalness: 0.2, roughness: 0.3, emissive: 0x35e6ff, emissiveIntensity: 1.25 });
const brassMat = new MeshStandardMaterial({ color: 0xe0a94b, metalness: 0.45, roughness: 0.3, emissive: 0x3a2508, emissiveIntensity: 0.2 });
const coralMat = new MeshStandardMaterial({ color: 0xf2683f, metalness: 0.05, roughness: 0.34, emissive: 0x9c2a0c, emissiveIntensity: 0.2 });
const postMat = new MeshPhysicalMaterial({ color: 0xfff1d6, roughness: 0.3, metalness: 0.0, emissive: 0xffe2b0, emissiveIntensity: 0.12 });
const iceMat = new MeshPhysicalMaterial({ color: 0xbaf6ff, roughness: 0.08, metalness: 0.05, emissive: 0x45d4ff, emissiveIntensity: 0.35, transparent: true, opacity: 0.46, depthWrite: false });
const iceGeo = new PlaneGeometry(0.62, 1.36);

type EndlessStar = { s: number; x: number; y: number; z: number; taken: boolean; obj: Group };
type EndlessBumper = { x: number; y: number; z: number; radius: number; cd: number; pop: number; obj: Group };
type EndlessRing = { s: number; x: number; y: number; z: number; radius: number; used: boolean; pop: number; obj: Group; spinner: Group };
type EndlessSpan = { s0: number; s1: number };

type Chunk = {
  s0: number;
  s1: number;
  group: Group;
  collider: RAPIER.Collider | null;
  stars: EndlessStar[];
  bumpers: EndlessBumper[];
  rings: EndlessRing[];
  boosts: EndlessSpan[];
  iceZones: EndlessSpan[];
  sampleStart: number;
  sampleCount: number;
};

const endlessRoot = new Group();
endlessRoot.name = "endlessWorld";
endlessRoot.visible = false;
scene.add(endlessRoot);

export const endlessCourse = {
  samples: [] as CenterSample[],
  length: 0,
};

let physicsWorld: RAPIER.World | null = null;
const chunks: Chunk[] = [];
let headPos = new Vector3(0, 15, 0);
let headTheta = 0;
let headS = 0;
let chunkIdx = 0;
let colorIdx = 0;
let active = false;
let animTime = 0;

const CHUNK_AHEAD = 105;
const CHUNK_BEHIND = 28;
const STAR_RADIUS = 0.78;

function findProp(name: string) {
  const n = propsScene.getObjectByName(name);
  if (!n) throw new Error(`props.glb missing ${name}`);
  return n;
}

function dressProp(node: Group | ReturnType<typeof findProp>): void {
  node.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const n = o.name;
    if (n.startsWith("star") || n.startsWith("bmRing") || n.startsWith("brOuter") || n.startsWith("sgCap")) o.material = goldMat;
    else if (n.startsWith("brInner") || n.startsWith("chevron") || n.startsWith("sgLamp")) o.material = chevronMat;
    else if (n.startsWith("bmBase")) o.material = brassMat;
    else if (n.startsWith("bmCap") || n.startsWith("sgBase") || n.startsWith("sgBeam")) o.material = coralMat;
    else if (n.startsWith("bmKnob") || n.startsWith("sgPost")) o.material = postMat;
  });
}

function sampleSegmentPoints(pts: Vector3[], startS: number): { samples: CenterSample[]; endS: number } {
  const segLen: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const d = pts[i].distanceTo(pts[i - 1]);
    segLen.push(d);
    total += d;
  }
  const out: CenterSample[] = [];
  const count = Math.max(1, Math.floor(total / COURSE_STEP));
  let seg = 0;
  let segStart = 0;
  for (let k = 1; k <= count; k += 1) {
    const target = k === count ? total : k * COURSE_STEP;
    while (seg < segLen.length - 1 && segStart + segLen[seg] < target) {
      segStart += segLen[seg];
      seg += 1;
    }
    const a = pts[seg];
    const b = pts[seg + 1];
    const d = Math.max(1e-6, segLen[seg]);
    const t = Math.max(0, Math.min(1, (target - segStart) / d));
    const tx = (b.x - a.x) / d;
    const ty = (b.y - a.y) / d;
    const tz = (b.z - a.z) / d;
    const tl = Math.max(1e-6, Math.hypot(tx, ty, tz));
    out.push({
      s: startS + target,
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      tx: tx / tl,
      ty: ty / tl,
      tz: tz / tl,
    });
  }
  return { samples: out, endS: startS + total };
}

function buildFlumeMeshAndCollider(pts: Vector3[], matIndex: number): { mesh: Mesh; collider: RAPIER.Collider | null } {
  const pCount = PROFILE.length;
  const rCount = pts.length;
  const positions = new Float32Array(rCount * pCount * 3);
  const uvs = new Float32Array(rCount * pCount * 2);
  const indices: number[] = [];

  const tangent = new Vector3();
  const right = new Vector3();
  let arc = 0;
  for (let i = 0; i < rCount; i += 1) {
    const cur = pts[i];
    if (i > 0) arc += cur.distanceTo(pts[i - 1]);
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(rCount - 1, i + 1)];
    tangent.subVectors(next, prev);
    const fl = Math.max(1e-6, Math.hypot(tangent.x, tangent.z));
    right.set(-tangent.z / fl, 0, tangent.x / fl);

    for (let j = 0; j < pCount; j += 1) {
      const [u, v] = PROFILE[j];
      const idx = i * pCount + j;
      positions[idx * 3] = cur.x + right.x * u;
      positions[idx * 3 + 1] = cur.y + v;
      positions[idx * 3 + 2] = cur.z + right.z * u;
      uvs[idx * 2] = arc * 0.55;
      uvs[idx * 2 + 1] = j * 0.25;
    }
  }

  for (let i = 0; i < rCount - 1; i += 1) {
    for (let j = 0; j < pCount; j += 1) {
      const jn = (j + 1) % pCount;
      const a = i * pCount + j;
      const b = i * pCount + jn;
      const c = (i + 1) * pCount + jn;
      const d = (i + 1) * pCount + j;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(positions, 3));
  geo.setAttribute("uv", new BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new Mesh(geo, trackMats[matIndex % trackMats.length]);
  mesh.receiveShadow = true;
  mesh.castShadow = true;

  let collider: RAPIER.Collider | null = null;
  if (physicsWorld) {
    collider = physicsWorld.createCollider(
      RAPIER.ColliderDesc.trimesh(positions, new Uint32Array(indices)).setFriction(0.65).setRestitution(0.02),
    );
  }
  return { mesh, collider };
}

function makeStraightPts(start: Vector3, theta: number, len: number, dy: number, ease: "linear" | "smooth" | "late" | "early"): Vector3[] {
  const steps = Math.max(2, Math.ceil(len / 0.75));
  const fx = Math.cos(theta);
  const fz = -Math.sin(theta);
  const pts: Vector3[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const e = ease === "smooth" ? t * t * (3 - 2 * t) : ease === "late" ? t * t : ease === "early" ? 1 - (1 - t) * (1 - t) : t;
    pts.push(new Vector3(start.x + fx * len * t, start.y + dy * e, start.z + fz * len * t));
  }
  return pts;
}

function makeArcPts(start: Vector3, theta: number, sweepDeg: number, radius: number, dy: number): { pts: Vector3[]; endTheta: number } {
  const sweep = (sweepDeg * Math.PI) / 180;
  const steps = Math.max(6, Math.ceil(Math.abs(sweepDeg) / 7));
  const lx = -Math.sin(theta);
  const lz = -Math.cos(theta);
  const side = sweep >= 0 ? 1 : -1;
  const cx = start.x + lx * radius * side;
  const cz = start.z + lz * radius * side;
  const r0x = start.x - cx;
  const r0z = start.z - cz;
  const pts: Vector3[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const e = t * t * (3 - 2 * t);
    const a = sweep * t;
    const rx = r0x * Math.cos(a) + r0z * Math.sin(a);
    const rz = -r0x * Math.sin(a) + r0z * Math.cos(a);
    pts.push(new Vector3(cx + rx, start.y + dy * e, cz + rz));
  }
  return { pts, endTheta: theta + sweep };
}

function attachChunkProps(chunk: Chunk, isOpening: boolean, kind: "straight" | "turn" | "drop" | "gap"): void {
  const starT = findProp("star");
  const chevT = findProp("chevron");
  const bmT = findProp("bumper");
  const brT = findProp("boostRing");

  const diff = Math.min(1, chunk.s0 / 450);

  if (isOpening) {
    const sg = findProp("startGate").clone(true);
    dressProp(sg);
    const sm = sampleAt(endlessCourse, 2.2);
    sg.position.copy(trackPoint(endlessCourse, 2.2, 0, 0));
    sg.rotation.set(0, Math.atan2(-sm.tz, sm.tx), 0);
    chunk.group.add(sg);
  }

  if (!isOpening && kind !== "gap") {
    // Boost pads on drops & occasionally straights.
    if (kind === "drop" || (kind === "straight" && Math.random() < 0.42)) {
      const b0 = chunk.s0 + 1.4;
      const b1 = Math.min(chunk.s1 - 1.2, b0 + 3.4);
      if (b1 > b0 + 1.2) {
        chunk.boosts.push({ s0: b0, s1: b1 });
        let arc = b0 + 0.25;
        while (arc < b1 - 0.1) {
          const row = new Group();
          const l = chevT.clone(true);
          const r = chevT.clone(true);
          dressProp(l); dressProp(r);
          l.position.set(0, 0, -0.21); r.position.set(0, 0, 0.21);
          row.add(l, r);
          const sm = sampleAt(endlessCourse, arc);
          row.position.copy(trackPoint(endlessCourse, arc, 0, 0.035));
          row.rotation.set(0, Math.atan2(-sm.tz, sm.tx), 0);
          chunk.group.add(row);
          arc += 0.55;
        }
      }
    }

    // Ice zones on later chunks.
    if ((kind === "turn" || kind === "straight") && chunk.s0 > 24 && Math.random() < 0.25 + diff * 0.18) {
      const i0 = chunk.s0 + 1.0;
      const i1 = chunk.s1 - 1.0;
      if (i1 > i0 + 2.5) {
        chunk.iceZones.push({ s0: i0, s1: i1 });
        let arc = i0 + 0.25;
        while (arc < i1 - 0.1) {
          const sm = sampleAt(endlessCourse, arc);
          const tile = new Mesh(iceGeo, iceMat);
          tile.position.copy(trackPoint(endlessCourse, arc, 0, 0.018));
          const fl = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
          tile.rotation.order = "YXZ";
          tile.rotation.set(-Math.PI / 2, Math.atan2(-sm.tz, sm.tx), 0);
          tile.rotateOnWorldAxis(new Vector3(-sm.tz / fl, 0, sm.tx / fl), Math.atan2(sm.ty, fl));
          chunk.group.add(tile);
          arc += 0.62;
        }
      }
    }

    // Curb-aligned bumpers (safe racing lane stays wide open!).
    if (chunk.s0 > 18 && Math.random() < 0.45 + diff * 0.28) {
      const count = diff > 0.35 && chunk.s1 - chunk.s0 > 9 ? 2 : 1;
      for (let b = 0; b < count; b += 1) {
        const bs = chunk.s0 + 3.0 + b * 4.5;
        if (bs >= chunk.s1 - 1.4) continue;
        const side = Math.random() < 0.5 ? -0.33 : 0.33;
        const p = trackPoint(endlessCourse, bs, side, 0);
        const obj = new Group();
        const model = bmT.clone(true);
        dressProp(model);
        obj.add(model);
        obj.position.copy(p);
        chunk.group.add(obj);
        chunk.bumpers.push({ x: p.x, y: p.y, z: p.z, radius: 0.16, cd: 0, pop: 0, obj });
      }
    }

    // Collectible stars.
    if (Math.random() < 0.65) {
      const ss = (chunk.s0 + chunk.s1) * 0.5;
      const lat = kind === "turn" ? (Math.random() < 0.5 ? -0.32 : 0.32) : 0;
      const p = trackPoint(endlessCourse, ss, lat, 0.78);
      const obj = new Group();
      const coin = starT.clone(true);
      dressProp(coin);
      coin.rotation.x = -Math.PI / 2;
      obj.add(coin);
      obj.position.copy(p);
      chunk.group.add(obj);
      chunk.stars.push({ s: ss, x: p.x, y: p.y, z: p.z, taken: false, obj });
    }
  }

  // Aerial boost ring right over gaps!
  if (kind === "gap") {
    const midS = (chunk.s0 + chunk.s1) * 0.5;
    const p = trackPoint(endlessCourse, midS, 0, 1.35);
    const obj = new Group();
    const spinner = new Group();
    const hoop = brT.clone(true);
    dressProp(hoop);
    spinner.add(hoop);
    obj.add(spinner);
    const sm = sampleAt(endlessCourse, midS);
    obj.position.copy(p);
    obj.rotation.set(0, Math.atan2(-sm.tz, sm.tx), 0);
    chunk.group.add(obj);
    chunk.rings.push({ s: midS, x: p.x, y: p.y, z: p.z, radius: 1.08, used: false, pop: 0, obj, spinner });
  }
}

function spawnNextChunk(): void {
  const isOpening = chunkIdx === 0;
  const diff = Math.min(1, headS / 450);
  let kind: "straight" | "turn" | "drop" | "gap" = "straight";
  if (!isOpening) {
    const r = Math.random();
    if (r < 0.24 + diff * 0.08) kind = "turn";
    else if (r < 0.52) kind = "drop";
    else if (r < 0.76 && chunkIdx >= 2) kind = "gap";
    else kind = "straight";
  }

  const s0 = headS;
  const sampleStart = endlessCourse.samples.length;
  const group = new Group();
  let collider: RAPIER.Collider | null = null;
  let endTheta = headTheta;
  let endPos = headPos.clone();

  if (kind === "straight" || kind === "drop") {
    const len = isOpening ? 11 : kind === "drop" ? 10 + Math.random() * 4 : 8 + Math.random() * 5;
    const dy = isOpening ? -0.4 : kind === "drop" ? -(2.2 + diff * 1.4) : -(0.5 + Math.random() * 0.8);
    const pts = makeStraightPts(headPos, headTheta, len, dy, kind === "drop" ? "smooth" : "linear");
    const built = buildFlumeMeshAndCollider(pts, colorIdx++);
    group.add(built.mesh);
    collider = built.collider;
    const seg = sampleSegmentPoints(pts, headS);
    endlessCourse.samples.push(...seg.samples);
    headS = seg.endS;
    endPos = pts[pts.length - 1].clone();
  } else if (kind === "turn") {
    const sign = Math.random() < 0.5 ? 1 : -1;
    const sweep = sign * (30 + Math.random() * (18 + diff * 18));
    const radius = 6.2 + Math.random() * 2.0;
    const dy = -(0.7 + Math.random() * 0.9);
    const arc = makeArcPts(headPos, headTheta, sweep, radius, dy);
    const built = buildFlumeMeshAndCollider(arc.pts, colorIdx++);
    group.add(built.mesh);
    collider = built.collider;
    const seg = sampleSegmentPoints(arc.pts, headS);
    endlessCourse.samples.push(...seg.samples);
    headS = seg.endS;
    endTheta = arc.endTheta;
    endPos = arc.pts[arc.pts.length - 1].clone();
  } else {
    // Boost kicker -> gap -> generous landing ramp
    const kicker = makeStraightPts(headPos, headTheta, 3.0, 0.55, "late");
    const gapLen = 2.6 + diff * 1.0;
    const gapEnd = new Vector3(
      kicker[kicker.length - 1].x + Math.cos(headTheta) * gapLen,
      kicker[kicker.length - 1].y - 0.55,
      kicker[kicker.length - 1].z - Math.sin(headTheta) * gapLen,
    );
    const landing = makeStraightPts(gapEnd, headTheta, 6.2, -1.0, "early");

    const builtK = buildFlumeMeshAndCollider(kicker, 3); // Sun yellow kicker
    const builtL = buildFlumeMeshAndCollider(landing, colorIdx++);
    group.add(builtK.mesh, builtL.mesh);
    // Track extra kicker collider on the group userData so cleanup disposes both.
    const extraCol = builtK.collider;
    if (extraCol) (group.userData as { extraCol?: RAPIER.Collider }).extraCol = extraCol;
    collider = builtL.collider;

    const gapPts = [kicker[kicker.length - 1], gapEnd];
    const allPts = [...kicker, ...gapPts.slice(1), ...landing.slice(1)];
    const seg = sampleSegmentPoints(allPts, headS);
    endlessCourse.samples.push(...seg.samples);
    headS = seg.endS;
    endPos = landing[landing.length - 1].clone();
  }

  headPos = endPos;
  headTheta = endTheta;
  endlessCourse.length = headS;

  const chunk: Chunk = {
    s0,
    s1: headS,
    group,
    collider,
    stars: [],
    bumpers: [],
    rings: [],
    boosts: [],
    iceZones: [],
    sampleStart,
    sampleCount: endlessCourse.samples.length - sampleStart,
  };
  attachChunkProps(chunk, isOpening, kind);
  endlessRoot.add(group);
  chunks.push(chunk);
  chunkIdx += 1;
}

function disposeChunk(ch: Chunk): void {
  endlessRoot.remove(ch.group);
  ch.group.traverse((o) => {
    if (o instanceof Mesh && o.geometry !== iceGeo) o.geometry.dispose();
  });
  if (physicsWorld) {
    if (ch.collider) physicsWorld.removeCollider(ch.collider, false);
    const extra = (ch.group.userData as { extraCol?: RAPIER.Collider }).extraCol;
    if (extra) physicsWorld.removeCollider(extra, false);
  }
}

export function clearEndless(): void {
  active = false;
  endlessRoot.visible = false;
  while (chunks.length > 0) disposeChunk(chunks.pop()!);
  endlessCourse.samples.length = 0;
  endlessCourse.length = 0;
}

export function initEndless(world: RAPIER.World): void {
  clearEndless();
  physicsWorld = world;
  active = true;
  endlessRoot.visible = true;
  headPos.set(0, 15, 0);
  headTheta = 0;
  headS = 0;
  chunkIdx = 0;
  colorIdx = 0;
  endlessCourse.samples.push({ s: 0, x: 0, y: 15, z: 0, tx: 1, ty: 0, tz: 0 });
  while (headS < CHUNK_AHEAD) spawnNextChunk();
}

export function updateEndless(progressS: number, dt: number): void {
  if (!active) return;
  animTime += dt;
  while (headS < progressS + CHUNK_AHEAD) spawnNextChunk();
  while (chunks.length > 2 && chunks[0].s1 < progressS - CHUNK_BEHIND) {
    const old = chunks.shift()!;
    disposeChunk(old);
  }
  for (const ch of chunks) {
    for (let i = 0; i < ch.stars.length; i += 1) {
      const st = ch.stars[i];
      if (!st.taken) st.obj.rotation.y = animTime * 2.1 + i * 0.6;
    }
    for (let i = 0; i < ch.bumpers.length; i += 1) {
      const bm = ch.bumpers[i];
      if (bm.cd > 0) bm.cd = Math.max(0, bm.cd - dt);
      if (bm.pop > 0) {
        bm.pop = Math.max(0, bm.pop - dt * 5);
        const k = Math.sin(bm.pop * Math.PI);
        bm.obj.scale.set(1 + k * 0.28, 1 - k * 0.14, 1 + k * 0.28);
      }
    }
    for (let i = 0; i < ch.rings.length; i += 1) {
      const rg = ch.rings[i];
      rg.spinner.rotation.x = animTime * 1.5 + i;
      if (rg.pop > 0) {
        rg.pop = Math.max(0, rg.pop - dt * 3.2);
        rg.obj.scale.setScalar(1 + Math.sin(rg.pop * Math.PI) * 0.32);
      }
    }
  }
}

export function queryEndlessSurface(s: number): { inBoost: boolean; onIce: boolean; boostId: number } {
  for (let i = 0; i < chunks.length; i += 1) {
    const ch = chunks[i];
    if (s < ch.s0 || s > ch.s1) continue;
    for (let j = 0; j < ch.iceZones.length; j += 1) {
      if (s >= ch.iceZones[j].s0 && s <= ch.iceZones[j].s1) {
        return { inBoost: false, onIce: true, boostId: -1 };
      }
    }
    for (let j = 0; j < ch.boosts.length; j += 1) {
      if (s >= ch.boosts[j].s0 && s <= ch.boosts[j].s1) {
        return { inBoost: true, onIce: false, boostId: Math.round(ch.s0 * 10) + j };
      }
    }
  }
  return { inBoost: false, onIce: false, boostId: -1 };
}

export function checkEndlessPickups(
  pos: Vector3,
  marbleRadius: number,
  onStar: () => void,
  onBumper: (nx: number, nz: number, push: number) => void,
  onRing: (rgS: number) => void,
): void {
  for (const ch of chunks) {
    for (const st of ch.stars) {
      if (st.taken) continue;
      if ((pos.x - st.x) ** 2 + (pos.y - st.y) ** 2 + (pos.z - st.z) ** 2 < STAR_RADIUS * STAR_RADIUS) {
        st.taken = true;
        st.obj.visible = false;
        burst(st.x, st.y, st.z, 20, 0xffe27a, 0xffffff, 2.0, 4.8, 0.32, 0.65, 0.28, 0, -2.4, 2.2);
        onStar();
      }
    }
    for (const bm of ch.bumpers) {
      const dx = pos.x - bm.x;
      const dz = pos.z - bm.z;
      const minD = marbleRadius + bm.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && pos.y - bm.y > -0.12 && pos.y - bm.y < 0.56 && bm.cd <= 0) {
        const dist = Math.max(1e-4, Math.sqrt(d2));
        bm.cd = 0.14;
        bm.pop = 1;
        burst(bm.x, bm.y + 0.2, bm.z, 14, 0xff9a54, 0xfff0b8, 2.2, 5.0, 0.22, 0.44, 0.24, 0, -2.0, 3.0);
        onBumper(dx / dist, dz / dist, minD - dist + 0.015);
      }
    }
    for (const rg of ch.rings) {
      if (rg.used) continue;
      const dx = pos.x - rg.x;
      const dy = pos.y - rg.y;
      const dz = pos.z - rg.z;
      if (dx * dx + dy * dy + dz * dz < rg.radius * rg.radius) {
        rg.used = true;
        rg.pop = 1;
        burst(rg.x, rg.y, rg.z, 22, 0x6ff2ff, 0x2f7dff, 2.6, 5.6, 0.28, 0.56, 0.28, 0, 0.4, 2.6);
        onRing(rg.s);
      }
    }
  }
}

export function isEndlessActive(): boolean {
  return active;
}
