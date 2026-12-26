declare module "three" {
    interface UserData {
        ownedGeometry?: boolean;
    }
}

import {
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshPhysicalMaterial,
    MeshStandardMaterial,
    Object3D,
    PlaneGeometry,
    Vector2,
    Vector3,
} from "three";
import { assets, scene } from "clay";
import { Collider, ColliderDesc, TriMeshFlags, world } from "clay/physics";
import { CenterSample, COURSE_STEP, sampleAt, trackPoint } from "../track/course";
import { ceramic } from "../world/materials/ceramic";
import { tiled } from "../world/materials/tiling";
import { getDailyThemeId, hashSeed, mulberry32 } from "./daily";
import { burstBumperAt, burstCheckpointAt, burstRingAt, burstSmashAt, burstStarAt } from "./features";

const PALETTE: number[] = [0xf7ecd4, 0xf2683f, 0x2bb3c4, 0xffd152, 0x56d4a4, 0xa88ef0];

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

const trackMats: MeshStandardMaterial[] = PALETTE.map((color) =>
    ceramic({ color, roughness: 0.36, metalness: 0.02 }, 1, 1),
);

const ceramicNorm = tiled(assets.texture("assets/textures/materials/ceramic/normal.jpg"), 1, 1);
const metalNorm = tiled(assets.texture("assets/textures/materials/metal/normal.jpg"), 1, 1);
const metalMr = tiled(assets.texture("assets/textures/materials/metal/metallic_roughness.png"), 1, 1);

const goldMat = new MeshStandardMaterial({ color: 0xffc538, metalness: 0.25, roughness: 0.24, emissive: 0xffa000, emissiveIntensity: 2.2 });
const chevronMat = new MeshStandardMaterial({ color: 0x0c3140, metalness: 0.2, roughness: 0.3, emissive: 0x35e6ff, emissiveIntensity: 1.8 });
const brassMat = new MeshStandardMaterial({
    color: 0xe0a94b,
    metalness: 0.52,
    roughness: 0.36,
    emissive: 0x3a2508,
    emissiveIntensity: 0.2,
    normalMap: metalNorm,
    normalScale: new Vector2(0.55, 0.55),
    roughnessMap: metalMr,
    metalnessMap: metalMr,
});
const coralMat = new MeshStandardMaterial({
    color: 0xf2683f,
    metalness: 0.05,
    roughness: 0.32,
    emissive: 0x9c2a0c,
    emissiveIntensity: 0.2,
    normalMap: ceramicNorm,
    normalScale: new Vector2(0.28, 0.28),
});
const postMat = new MeshPhysicalMaterial({
    color: 0xfff1d6,
    roughness: 0.28,
    metalness: 0.0,
    emissive: 0xffe2b0,
    emissiveIntensity: 0.12,
    normalMap: ceramicNorm,
    normalScale: new Vector2(0.22, 0.22),
});
const iceMat = new MeshPhysicalMaterial({
    color: 0xbaf6ff,
    roughness: 0.08,
    metalness: 0.05,
    emissive: 0x45d4ff,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    normalMap: ceramicNorm,
    normalScale: new Vector2(0.42, 0.42),
});
const iceGeo = new PlaneGeometry(0.62, 1.36);
const tealMat = new MeshStandardMaterial({
    color: 0x2bb3c4,
    metalness: 0.05,
    roughness: 0.32,
    emissive: 0x0a4a55,
    emissiveIntensity: 0.28,
    normalMap: ceramicNorm,
    normalScale: new Vector2(0.28, 0.28),
});
const charcoalMat = new MeshStandardMaterial({ color: 0x27303c, metalness: 0.1, roughness: 0.45 });
const whiteMat = new MeshStandardMaterial({ color: 0xfffaf0, metalness: 0.0, roughness: 0.4 });
const crystalMat = new MeshPhysicalMaterial({
    color: 0xb8f3ff,
    roughness: 0.08,
    metalness: 0.1,
    emissive: 0x38c9e0,
    emissiveIntensity: 0.65,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
    normalMap: ceramicNorm,
    normalScale: new Vector2(0.55, 0.55),
});
const updraftMat = new MeshBasicMaterial({ color: 0x9ef8ff, transparent: true, opacity: 0.42, depthWrite: false });
const windStreakMat = new MeshBasicMaterial({ color: 0xdffbff, transparent: true, opacity: 0.36, depthWrite: false });
const windStreakGeo = new BoxGeometry(0.055, 0.045, 0.62);

type EndlessStar = { s: number; x: number; y: number; z: number; taken: boolean; obj: Group };
type EndlessBumper = { x: number; y: number; z: number; radius: number; cd: number; pop: number; obj: Group };
type EndlessRing = { s: number; x: number; y: number; z: number; radius: number; used: boolean; pop: number; obj: Group; spinner: Group };
type EndlessSmash = { s: number; x: number; y: number; z: number; width: number; height: number; broken: boolean; obj: Group };
type EndlessUpdraft = { s: number; x: number; y: number; z: number; radius: number; height: number; liftForce: number; rings: Object3D[]; phase: number };
type EndlessCrosswind = { s0: number; s1: number; dir: 1 | -1; strength: number };
type EndlessWindRibbon = { mesh: Mesh; baseX: number; baseY: number; baseZ: number; rx: number; rz: number; dir: 1 | -1; phase: number; speed: number };
export type EndlessCheckpoint = { index: number; s: number; lanternMat: MeshStandardMaterial; passed: boolean; flash: number };
type EndlessSpan = { s0: number; s1: number };

type Chunk = {
    s0: number;
    s1: number;
    group: Group;
    collider: Collider | undefined;
    extraCollider: Collider | undefined;
    stars: EndlessStar[];
    bumpers: EndlessBumper[];
    rings: EndlessRing[];
    smashWalls: EndlessSmash[];
    updrafts: EndlessUpdraft[];
    crosswinds: EndlessCrosswind[];
    windRibbons: EndlessWindRibbon[];
    boosts: EndlessSpan[];
    iceZones: EndlessSpan[];
};

const propsRoot = assets.gltf("assets/models/props.glb").scene;
propsRoot.updateMatrixWorld(true);

const endlessRoot = new Group();
endlessRoot.name = "endlessWorld";
endlessRoot.visible = false;
scene.add(endlessRoot);

export const endlessCourse: { samples: CenterSample[]; length: number } = {
    samples: [],
    length: 0,
};

const chunks: Chunk[] = [];
const headPos = new Vector3(0, 15, 0);
let headTheta = 0;
let headS = 0;
let chunkIdx = 0;
let colorIdx = 0;
let active = false;
let isDailyMode = false;
const defaultRng = (): number => Math.random();
let rng: () => number = defaultRng;
let animTime = 0;
export let dailyFinishS = 0;
export let dailyCheckpoints: EndlessCheckpoint[] = [];

const DAILY_TOTAL_CHUNKS = 11;
const DAILY_STAR_CHUNKS = new Set<number>([2, 4, 6, 8, 9]);
const DAILY_CP_CHUNKS = new Set<number>([4, 7]);
const CHUNK_AHEAD = 105;
const CHUNK_BEHIND = 28;
const STAR_RADIUS = 0.78;

function findProp(name: string): Object3D {
    const holder: { node: Object3D | undefined } = { node: undefined };
    propsRoot.traverse((o: Object3D): void => {
        if (holder.node === undefined && o.name === name) {
            holder.node = o;
        }
    });
    const node = holder.node;
    if (node === undefined) {
        throw new Error(`props.glb missing ${name}`);
    }
    return node;
}

function dressProp(node: Object3D, cpLampMat?: MeshStandardMaterial): void {
    node.traverse((o: Object3D): void => {
        if (!(o instanceof Mesh)) {
            return;
        }
        const n = o.name;
        if (n.startsWith("cpLamp") && cpLampMat !== undefined) {
            o.material = cpLampMat;
        } else if (n.startsWith("star") || n.startsWith("bmRing") || n.startsWith("brOuter") || n.startsWith("sgCap") || n.startsWith("finCap")) {
            o.material = goldMat;
        } else if (n.startsWith("brInner") || n.startsWith("chevron") || n.startsWith("sgLamp")) {
            o.material = chevronMat;
        } else if (n.startsWith("bmBase") || n.startsWith("finBeam") || n.startsWith("smBase") || n.startsWith("smCap") || n.startsWith("smPost")) {
            o.material = brassMat;
        } else if (n.startsWith("bmCap") || n.startsWith("sgBase") || n.startsWith("sgBeam") || n.startsWith("cpBase") || n.startsWith("cpBeam")) {
            o.material = coralMat;
        } else if (n.startsWith("bmKnob") || n.startsWith("sgPost") || n.startsWith("cpPost") || n.startsWith("finPost")) {
            o.material = postMat;
        } else if (n.startsWith("finBase")) {
            o.material = tealMat;
        } else if (n.startsWith("finTileDark")) {
            o.material = charcoalMat;
        } else if (n.startsWith("finTileLight")) {
            o.material = whiteMat;
        } else if (n.startsWith("smPane")) {
            o.material = crystalMat;
        } else if (n.startsWith("upRing")) {
            o.material = updraftMat;
        }
    });
}

function sampleSegmentPoints(pts: Vector3[], startS: number): { samples: CenterSample[]; endS: number } {
    const segLen: number[] = [];
    let total = 0;
    for (let i = 1; i < pts.length; i += 1) {
        const d = pts[i]!.distanceTo(pts[i - 1]!);
        segLen.push(d);
        total += d;
    }
    const out: CenterSample[] = [];
    const count = Math.max(1, Math.floor(total / COURSE_STEP));
    let seg = 0;
    let segStart = 0;
    for (let k = 1; k <= count; k += 1) {
        const target = k === count ? total : k * COURSE_STEP;
        while (seg < segLen.length - 1 && segStart + (segLen[seg] ?? 0) < target) {
            segStart += segLen[seg] ?? 0;
            seg += 1;
        }
        const a = pts[seg]!;
        const b = pts[seg + 1]!;
        const d = Math.max(1e-6, segLen[seg] ?? 1);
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

const START_CAP_TRIS: number[] = [
    10, 1, 0,
    10, 9, 1,
    9, 2, 1,
    9, 3, 2,
    9, 8, 3,
    8, 4, 3,
    8, 5, 4,
    8, 7, 5,
    7, 6, 5,
];

function buildFlumeMeshAndCollider(pts: Vector3[], matIndex: number, capStart: boolean = false): { mesh: Mesh; collider: Collider } {
    const pCount = PROFILE.length;
    const rCount = pts.length;
    const extraVerts = capStart ? pCount : 0;
    const positions = new Float32Array((rCount * pCount + extraVerts) * 3);
    const uvs = new Float32Array((rCount * pCount + extraVerts) * 2);
    const indices: number[] = [];

    const tangent = new Vector3();
    const right = new Vector3();
    let arc = 0;
    for (let i = 0; i < rCount; i += 1) {
        const cur = pts[i]!;
        if (i > 0) {
            arc += cur.distanceTo(pts[i - 1]!);
        }
        const prev = pts[Math.max(0, i - 1)]!;
        const next = pts[Math.min(rCount - 1, i + 1)]!;
        tangent.subVectors(next, prev);
        const fl = Math.max(1e-6, Math.hypot(tangent.x, tangent.z));
        right.set(-tangent.z / fl, 0, tangent.x / fl);

        for (let j = 0; j < pCount; j += 1) {
            const prof = PROFILE[j]!;
            const idx = i * pCount + j;
            positions[idx * 3] = cur.x + right.x * prof[0];
            positions[idx * 3 + 1] = cur.y + prof[1];
            positions[idx * 3 + 2] = cur.z + right.z * prof[0];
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

    if (capStart) {
        const capBase = rCount * pCount;
        for (let j = 0; j < pCount; j += 1) {
            const prof = PROFILE[j]!;
            const dst = capBase + j;
            positions[dst * 3] = positions[j * 3]!;
            positions[dst * 3 + 1] = positions[j * 3 + 1]!;
            positions[dst * 3 + 2] = positions[j * 3 + 2]!;
            uvs[dst * 2] = prof[0] * 0.55;
            uvs[dst * 2 + 1] = prof[1] * 0.55;
        }
        for (let k = 0; k < START_CAP_TRIS.length; k += 1) {
            indices.push(capBase + START_CAP_TRIS[k]!);
        }
    }

    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(positions, 3));
    geo.setAttribute("uv", new BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = trackMats[matIndex % trackMats.length]!;
    const mesh = new Mesh(geo, mat);
    mesh.userData.ownedGeometry = true;
    mesh.receiveShadow = true;
    mesh.castShadow = true;

    const collider = world.createCollider(
        ColliderDesc.trimesh(positions, new Uint32Array(indices), TriMeshFlags.FIX_INTERNAL_EDGES)
            .setFriction(0.65)
            .setRestitution(0.02),
    );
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

function attachChunkProps(chunk: Chunk, isOpening: boolean, kind: "straight" | "turn" | "drop" | "gap", idx: number, isFinish: boolean): void {
    const starT = findProp("star");
    const chevT = findProp("chevron");
    const bmT = findProp("bumper");
    const brT = findProp("boostRing");
    const smT = findProp("smashWall");
    const upT = findProp("updraft");

    const diff = Math.min(1, chunk.s0 / 450);

    if (isOpening) {
        const sg = findProp("startGate").clone(true);
        dressProp(sg);
        const sm = sampleAt(endlessCourse, 2.2);
        sg.position.copy(trackPoint(endlessCourse, 2.2, 0, 0));
        sg.rotation.set(0, Math.atan2(-sm.tz, sm.tx), 0);
        sg.scale.set(1, 1, 1.3);
        chunk.group.add(sg);
    }

    if (isFinish) {
        const fs = Math.max(chunk.s0 + 1.5, chunk.s1 - 3.0);
        dailyFinishS = fs;
        const fin = findProp("finishArch").clone(true);
        dressProp(fin);
        const sm = sampleAt(endlessCourse, fs);
        fin.position.copy(trackPoint(endlessCourse, fs, 0, 0));
        fin.rotation.set(0, Math.atan2(-sm.tz, sm.tx), 0);
        fin.scale.set(1, 1, 1.12);
        chunk.group.add(fin);
        return;
    }

    if (isDailyMode && DAILY_CP_CHUNKS.has(idx)) {
        const cs = chunk.s0 + 1.8;
        const lm = new MeshStandardMaterial({ color: 0x37485c, metalness: 0.2, roughness: 0.35, emissive: 0x000000, emissiveIntensity: 0 });
        const cp = findProp("checkpointGate").clone(true);
        dressProp(cp, lm);
        const sm = sampleAt(endlessCourse, cs);
        cp.position.copy(trackPoint(endlessCourse, cs, 0, 0));
        cp.rotation.set(0, Math.atan2(-sm.tz, sm.tx), 0);
        cp.scale.set(1, 1, 1.3);
        chunk.group.add(cp);
        dailyCheckpoints.push({ index: dailyCheckpoints.length + 1, s: cs, lanternMat: lm, passed: false, flash: 0 });
    }

    if (!isOpening && kind !== "gap") {
        if (kind === "drop" || (kind === "straight" && rng() < 0.42)) {
            const b0 = chunk.s0 + 1.4;
            const b1 = Math.min(chunk.s1 - 1.2, b0 + 3.4);
            if (b1 > b0 + 1.2) {
                chunk.boosts.push({ s0: b0, s1: b1 });
                let arc = b0 + 0.25;
                while (arc < b1 - 0.1) {
                    const row = new Group();
                    const l = chevT.clone(true);
                    const r = chevT.clone(true);
                    dressProp(l);
                    dressProp(r);
                    l.position.set(0, 0, -0.21);
                    r.position.set(0, 0, 0.21);
                    row.add(l);
                    row.add(r);
                    const sm = sampleAt(endlessCourse, arc);
                    row.position.copy(trackPoint(endlessCourse, arc, 0, 0.035));
                    row.rotation.set(0, Math.atan2(-sm.tz, sm.tx), 0);
                    chunk.group.add(row);
                    arc += 0.55;
                }
            }
        }

        if ((kind === "turn" || kind === "straight") && chunk.s0 > 24 && rng() < 0.25 + diff * 0.18) {
            const i0 = chunk.s0 + 1.0;
            const i1 = chunk.s1 - 1.0;
            if (i1 > i0 + 2.5) {
                chunk.iceZones.push({ s0: i0, s1: i1 });
                let arc = i0 + 0.25;
                while (arc < i1 - 0.15) {
                    const sm = sampleAt(endlessCourse, arc);
                    const tile = new Mesh(iceGeo, iceMat);
                    tile.position.copy(trackPoint(endlessCourse, arc, 0, 0.018));
                    const flatLen = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
                    tile.rotation.order = "YXZ";
                    tile.rotation.set(-Math.PI / 2, Math.atan2(-sm.tz, sm.tx), 0);
                    tile.rotateOnWorldAxis(new Vector3(-sm.tz / flatLen, 0, sm.tx / flatLen), Math.atan2(sm.ty, flatLen));
                    tile.receiveShadow = true;
                    chunk.group.add(tile);
                    arc += 0.62;
                }
            }
        }

        if (chunk.s0 > 18 && rng() < 0.45 + diff * 0.28) {
            const count = diff > 0.35 && chunk.s1 - chunk.s0 > 9 ? 2 : 1;
            for (let b = 0; b < count; b += 1) {
                const bs = chunk.s0 + 3.0 + b * 4.5;
                if (bs >= chunk.s1 - 1.4) {
                    continue;
                }
                const side = rng() < 0.5 ? -0.33 : 0.33;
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

        if ((kind === "straight" || kind === "drop") && chunk.s0 > 12 && (isDailyMode ? idx === 3 || idx === 8 : rng() < 0.22 + diff * 0.12)) {
            const ws = (chunk.s0 + chunk.s1) * 0.5 + 1.4;
            if (ws < chunk.s1 - 1.5) {
                const lat = isDailyMode ? 0 : (rng() - 0.5) * 0.2;
                const width = 0.82;
                const height = 1.05;
                const wp = trackPoint(endlessCourse, ws, lat, 0);
                const sm = sampleAt(endlessCourse, ws);
                const obj = new Group();
                const body = smT.clone(true);
                dressProp(body);
                obj.add(body);
                obj.position.copy(wp);
                obj.rotation.set(0, Math.atan2(-sm.tz, sm.tx), 0);
                obj.scale.set(1, height / 1.15, width);
                chunk.group.add(obj);
                chunk.smashWalls.push({ s: ws, x: wp.x, y: wp.y, z: wp.z, width, height, broken: false, obj });
            }
        }

        if ((kind === "straight" || kind === "turn") && chunk.s0 > 14 && (isDailyMode ? idx === 5 || idx === 7 : rng() < 0.2)) {
            const s0 = chunk.s0 + 1.2;
            const s1 = chunk.s1 - 1.2;
            if (s1 > s0 + 2.5) {
                const dir: 1 | -1 = rng() < 0.5 ? 1 : -1;
                const strength = 5.4 + diff * 2.0;
                chunk.crosswinds.push({ s0, s1, dir, strength });
                const count = Math.max(3, Math.min(7, Math.round((s1 - s0) * 0.6)));
                for (let k = 0; k < count; k += 1) {
                    const rs = s0 + ((k + 0.5) / count) * (s1 - s0);
                    const sm = sampleAt(endlessCourse, rs);
                    const fl = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
                    const rx = -sm.tz / fl;
                    const rz = sm.tx / fl;
                    const mesh = new Mesh(windStreakGeo, windStreakMat);
                    mesh.rotation.set(0, Math.atan2(-sm.tz, sm.tx), 0);
                    chunk.group.add(mesh);
                    chunk.windRibbons.push({ mesh, baseX: sm.x, baseY: sm.y + 0.45, baseZ: sm.z, rx, rz, dir, phase: k * 0.63 + idx * 1.4, speed: 1.45 + (k % 3) * 0.22 });
                }
            }
        }

        const wantStar = isDailyMode ? DAILY_STAR_CHUNKS.has(idx) : rng() < 0.65;
        if (wantStar) {
            const ss = (chunk.s0 + chunk.s1) * 0.5;
            const lat = kind === "turn" ? (rng() < 0.5 ? -0.32 : 0.32) : 0;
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

        if (isDailyMode && DAILY_STAR_CHUNKS.has(idx)) {
            const sObj = new Group();
            const coin = starT.clone(true);
            dressProp(coin);
            coin.rotation.x = -Math.PI / 2;
            sObj.add(coin);
            sObj.position.copy(p);
            chunk.group.add(sObj);
            chunk.stars.push({ s: midS, x: p.x, y: p.y, z: p.z, taken: false, obj: sObj });
        }

        if (isDailyMode || rng() < 0.55) {
            const upPos = trackPoint(endlessCourse, midS, 0, -0.35);
            const col = upT.clone(true);
            dressProp(col);
            const rings: Object3D[] = [];
            for (let k = 0; k < 3; k += 1) {
                const r = col.getObjectByName(`upRing${k}`);
                if (r !== undefined) {
                    rings.push(r);
                }
            }
            const upObj = new Group();
            upObj.add(col);
            upObj.position.copy(upPos);
            upObj.scale.set(1.15, 1, 1.15);
            chunk.group.add(upObj);
            chunk.updrafts.push({ s: midS, x: upPos.x, y: upPos.y, z: upPos.z, radius: 1.25, height: 3.6, liftForce: 19.5, rings, phase: idx * 0.9 });
        }
    }
}

function spawnNextChunk(): void {
    const isOpening = chunkIdx === 0;
    const isFinish = isDailyMode && chunkIdx === DAILY_TOTAL_CHUNKS - 1;
    const diff = Math.min(1, headS / 450);
    let kind: "straight" | "turn" | "drop" | "gap" = "straight";
    if (!isOpening && !isFinish) {
        if (isDailyMode && chunkIdx === 3) {
            kind = "straight";
        } else if (isDailyMode && chunkIdx === 6) {
            kind = "gap";
        } else {
            const r = rng();
            if (r < 0.24 + diff * 0.08) {
                kind = "turn";
            } else if (r < 0.52) {
                kind = "drop";
            } else if (r < 0.76 && chunkIdx >= 2) {
                kind = "gap";
            } else {
                kind = "straight";
            }
        }
    }

    const s0 = headS;
    const group = new Group();
    let collider: Collider | undefined = undefined;
    let extraCollider: Collider | undefined = undefined;
    let endTheta = headTheta;
    let endPos = headPos.clone();

    if (kind === "straight" || kind === "drop") {
        const len = isOpening ? 11 : isFinish ? 10 : kind === "drop" ? 10 + rng() * 4 : 8 + rng() * 5;
        const dy = isOpening ? -0.4 : isFinish ? -0.25 : kind === "drop" ? -(2.2 + diff * 1.4) : -(0.5 + rng() * 0.8);
        const pts = makeStraightPts(headPos, headTheta, len, dy, kind === "drop" ? "smooth" : "linear");
        const built = buildFlumeMeshAndCollider(pts, colorIdx, isOpening);
        colorIdx += 1;
        group.add(built.mesh);
        collider = built.collider;
        const seg = sampleSegmentPoints(pts, headS);
        for (const sm of seg.samples) {
            endlessCourse.samples.push(sm);
        }
        headS = seg.endS;
        endPos = pts[pts.length - 1]!.clone();
    } else if (kind === "turn") {
        const sign = rng() < 0.5 ? 1 : -1;
        const sweep = sign * (30 + rng() * (18 + diff * 18));
        const radius = 6.2 + rng() * 2.0;
        const dy = -(0.7 + rng() * 0.9);
        const arc = makeArcPts(headPos, headTheta, sweep, radius, dy);
        const built = buildFlumeMeshAndCollider(arc.pts, colorIdx);
        colorIdx += 1;
        group.add(built.mesh);
        collider = built.collider;
        const seg = sampleSegmentPoints(arc.pts, headS);
        for (const sm of seg.samples) {
            endlessCourse.samples.push(sm);
        }
        headS = seg.endS;
        endTheta = arc.endTheta;
        endPos = arc.pts[arc.pts.length - 1]!.clone();
    } else {
        const kicker = makeStraightPts(headPos, headTheta, 3.0, 0.55, "late");
        const gapLen = 2.6 + diff * 1.0;
        const lastK = kicker[kicker.length - 1]!;
        const gapEnd = new Vector3(
            lastK.x + Math.cos(headTheta) * gapLen,
            lastK.y - 0.55,
            lastK.z - Math.sin(headTheta) * gapLen,
        );
        const landing = makeStraightPts(gapEnd, headTheta, 6.2, -1.0, "early");

        const builtK = buildFlumeMeshAndCollider(kicker, 3);
        const builtL = buildFlumeMeshAndCollider(landing, colorIdx);
        colorIdx += 1;
        group.add(builtK.mesh);
        group.add(builtL.mesh);
        extraCollider = builtK.collider;
        collider = builtL.collider;

        const allPts: Vector3[] = [];
        for (const p of kicker) {
            allPts.push(p);
        }
        allPts.push(gapEnd);
        for (let i = 1; i < landing.length; i += 1) {
            allPts.push(landing[i]!);
        }
        const seg = sampleSegmentPoints(allPts, headS);
        for (const sm of seg.samples) {
            endlessCourse.samples.push(sm);
        }
        headS = seg.endS;
        endPos = landing[landing.length - 1]!.clone();
    }

    headPos.copy(endPos);
    headTheta = endTheta;
    endlessCourse.length = headS;

    const chunk: Chunk = {
        s0,
        s1: headS,
        group,
        collider,
        extraCollider,
        stars: [],
        bumpers: [],
        rings: [],
        smashWalls: [],
        updrafts: [],
        crosswinds: [],
        windRibbons: [],
        boosts: [],
        iceZones: [],
    };
    attachChunkProps(chunk, isOpening, kind, chunkIdx, isFinish);
    endlessRoot.add(group);
    chunks.push(chunk);
    chunkIdx += 1;
}

function disposeChunk(ch: Chunk): void {
    endlessRoot.remove(ch.group);
    ch.group.traverse((o: Object3D): void => {
        if (o instanceof Mesh && o.userData.ownedGeometry === true) {
            o.geometry.dispose();
        }
    });
    if (ch.collider !== undefined) {
        world.removeCollider(ch.collider, false);
    }
    if (ch.extraCollider !== undefined) {
        world.removeCollider(ch.extraCollider, false);
    }
}

export function clearEndless(): void {
    active = false;
    isDailyMode = false;
    rng = defaultRng;
    dailyFinishS = 0;
    for (const cp of dailyCheckpoints) {
        cp.lanternMat.dispose();
    }
    dailyCheckpoints = [];
    endlessRoot.visible = false;
    while (chunks.length > 0) {
        const popped = chunks.pop();
        if (popped !== undefined) {
            disposeChunk(popped);
        }
    }
    endlessCourse.samples.length = 0;
    endlessCourse.length = 0;
}

export function initEndless(): void {
    clearEndless();
    active = true;
    isDailyMode = false;
    rng = defaultRng;
    endlessRoot.visible = true;
    headPos.set(0, 15, 0);
    headTheta = 0;
    headS = 0;
    chunkIdx = 0;
    colorIdx = 0;
    endlessCourse.samples.push({ s: 0, x: 0, y: 15, z: 0, tx: 1, ty: 0, tz: 0 });
    while (headS < CHUNK_AHEAD) {
        spawnNextChunk();
    }
}

export function initDaily(dateKey: string): { finishS: number; themeId: string; starsTotal: number } {
    clearEndless();
    active = true;
    isDailyMode = true;
    rng = mulberry32(hashSeed(`skyrail-daily:${dateKey}`));
    endlessRoot.visible = true;
    headPos.set(0, 15, 0);
    headTheta = 0;
    headS = 0;
    chunkIdx = 0;
    colorIdx = 0;
    endlessCourse.samples.push({ s: 0, x: 0, y: 15, z: 0, tx: 1, ty: 0, tz: 0 });
    for (let i = 0; i < DAILY_TOTAL_CHUNKS; i += 1) {
        spawnNextChunk();
    }
    return {
        finishS: dailyFinishS > 0 ? dailyFinishS : headS - 3,
        themeId: getDailyThemeId(dateKey),
        starsTotal: DAILY_STAR_CHUNKS.size,
    };
}

export function resetDailyFeatures(): void {
    for (const ch of chunks) {
        for (const st of ch.stars) {
            st.taken = false;
            st.obj.visible = true;
        }
        for (const bm of ch.bumpers) {
            bm.cd = 0;
            bm.pop = 0;
            bm.obj.scale.setScalar(1);
        }
        for (const rg of ch.rings) {
            rg.used = false;
            rg.pop = 0;
            rg.obj.scale.setScalar(1);
        }
        for (const sm of ch.smashWalls) {
            sm.broken = false;
            sm.obj.visible = true;
        }
    }
    for (const cp of dailyCheckpoints) {
        cp.passed = false;
        cp.flash = 0;
        cp.lanternMat.color.setHex(0x37485c);
        cp.lanternMat.emissive.setHex(0x000000);
        cp.lanternMat.emissiveIntensity = 0;
    }
}

export function resetEndlessMorphProps(): void {
    for (const ch of chunks) {
        for (const rg of ch.rings) {
            rg.used = false;
        }
        for (const sm of ch.smashWalls) {
            sm.broken = false;
            sm.obj.visible = true;
        }
    }
}

export function markDailyCheckpoint(index: number): void {
    const cp = dailyCheckpoints[index - 1];
    if (cp === undefined) {
        return;
    }
    cp.passed = true;
    cp.flash = 1;
    cp.lanternMat.color.setHex(0xffd76a);
    cp.lanternMat.emissive.setHex(0xffb020);
    const p = trackPoint(endlessCourse, cp.s, 0, 1.2);
    burstCheckpointAt(p.x, p.y, p.z);
}

export function updateEndless(progressS: number, dt: number): void {
    if (!active) {
        return;
    }
    animTime += dt;
    if (!isDailyMode) {
        while (headS < progressS + CHUNK_AHEAD) {
            spawnNextChunk();
        }
        while (chunks.length > 2 && chunks[0]!.s1 < progressS - CHUNK_BEHIND) {
            const old = chunks.shift();
            if (old !== undefined) {
                disposeChunk(old);
            }
        }
    }
    for (const ch of chunks) {
        for (let i = 0; i < ch.stars.length; i += 1) {
            const st = ch.stars[i]!;
            if (!st.taken) {
                st.obj.rotation.y = animTime * 2.1 + i * 0.6;
            }
        }
        for (let i = 0; i < ch.bumpers.length; i += 1) {
            const bm = ch.bumpers[i]!;
            if (bm.cd > 0) {
                bm.cd = Math.max(0, bm.cd - dt);
            }
            if (bm.pop > 0) {
                bm.pop = Math.max(0, bm.pop - dt * 5);
                const k = Math.sin(bm.pop * Math.PI);
                bm.obj.scale.set(1 + k * 0.28, 1 - k * 0.14, 1 + k * 0.28);
            }
        }
        for (let i = 0; i < ch.rings.length; i += 1) {
            const rg = ch.rings[i]!;
            rg.spinner.rotation.x = animTime * 1.5 + i;
            if (rg.pop > 0) {
                rg.pop = Math.max(0, rg.pop - dt * 3.2);
                rg.obj.scale.setScalar(1 + Math.sin(rg.pop * Math.PI) * 0.32);
            }
        }
        for (const up of ch.updrafts) {
            for (let k = 0; k < up.rings.length; k += 1) {
                const r = up.rings[k]!;
                const cyc = (animTime * 0.85 + up.phase + k / up.rings.length) % 1;
                r.position.y = cyc * up.height;
                const sc = 0.72 + Math.sin(cyc * Math.PI) * 0.34;
                r.scale.set(sc, 1, sc);
            }
        }
        for (const wr of ch.windRibbons) {
            const cyc = (animTime * wr.speed + wr.phase) % 1;
            const lat = (cyc * 2 - 1) * 1.35 * wr.dir;
            const y = wr.baseY + Math.sin(animTime * 2.2 + wr.phase) * 0.14;
            wr.mesh.position.set(wr.baseX + wr.rx * lat, y, wr.baseZ + wr.rz * lat);
            const pulse = Math.sin(cyc * Math.PI);
            wr.mesh.scale.set(1, 1, 0.5 + pulse * 0.9);
        }
    }
    for (const cp of dailyCheckpoints) {
        if (cp.passed) {
            if (cp.flash > 0) {
                cp.flash = Math.max(0, cp.flash - dt * 1.8);
            }
            cp.lanternMat.emissiveIntensity = 1.2 + 0.35 * Math.sin(animTime * 5.0) + cp.flash * 2.0;
        }
    }
}

export function queryEndlessSurface(s: number): { inBoost: boolean; onIce: boolean; boostId: number } {
    for (let i = 0; i < chunks.length; i += 1) {
        const ch = chunks[i]!;
        if (s < ch.s0 || s > ch.s1) {
            continue;
        }
        for (let j = 0; j < ch.iceZones.length; j += 1) {
            const iz = ch.iceZones[j]!;
            if (s >= iz.s0 && s <= iz.s1) {
                return { inBoost: false, onIce: true, boostId: -1 };
            }
        }
        for (let j = 0; j < ch.boosts.length; j += 1) {
            const bp = ch.boosts[j]!;
            if (s >= bp.s0 && s <= bp.s1) {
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
            if (st.taken) {
                continue;
            }
            if ((pos.x - st.x) ** 2 + (pos.y - st.y) ** 2 + (pos.z - st.z) ** 2 < STAR_RADIUS * STAR_RADIUS) {
                st.taken = true;
                st.obj.visible = false;
                burstStarAt(st.x, st.y, st.z);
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
                burstBumperAt(bm.x, bm.y + 0.2, bm.z);
                onBumper(dx / dist, dz / dist, minD - dist + 0.015);
            }
        }
        for (const rg of ch.rings) {
            if (rg.used) {
                continue;
            }
            const dx = pos.x - rg.x;
            const dy = pos.y - rg.y;
            const dz = pos.z - rg.z;
            if (dx * dx + dy * dy + dz * dz < rg.radius * rg.radius) {
                rg.used = true;
                rg.pop = 1;
                burstRingAt(rg.x, rg.y, rg.z);
                onRing(rg.s);
            }
        }
    }
}

export function checkEndlessMorphProps(
    pos: Vector3,
    progressS: number,
    activeForm: "glass" | "lead" | "bubble",
    marbleRadius: number,
    onUpdraft: (liftForce: number) => void,
    onCrosswind: (dir: 1 | -1, strength: number) => void,
    onSmashBreak: (s: number, x: number, y: number, z: number) => void,
    onSmashBounce: (s: number, x: number, y: number, z: number, width: number, height: number) => void,
): void {
    for (const ch of chunks) {
        if (progressS < ch.s0 - 3 || progressS > ch.s1 + 3) {
            continue;
        }
        for (const up of ch.updrafts) {
            const dx = pos.x - up.x;
            const dz = pos.z - up.z;
            if (dx * dx + dz * dz < up.radius * up.radius && pos.y >= up.y - 0.5 && pos.y <= up.y + up.height) {
                onUpdraft(up.liftForce);
            }
        }
        for (const cw of ch.crosswinds) {
            if (progressS >= cw.s0 && progressS <= cw.s1) {
                onCrosswind(cw.dir, cw.strength);
            }
        }
        for (const wall of ch.smashWalls) {
            if (wall.broken) {
                continue;
            }
            const sm = sampleAt(endlessCourse, wall.s);
            const fl = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
            const fx = sm.tx / fl;
            const fz = sm.tz / fl;
            const rx = -fz;
            const rz = fx;
            const dx = pos.x - wall.x;
            const dy = pos.y - wall.y;
            const dz = pos.z - wall.z;
            const along = dx * fx + dz * fz;
            const across = dx * rx + dz * rz;
            if (Math.abs(along) < marbleRadius + 0.09 && Math.abs(across) < wall.width * 0.5 + marbleRadius * 0.6 && dy > -0.1 && dy < wall.height) {
                if (activeForm === "lead") {
                    wall.broken = true;
                    wall.obj.visible = false;
                    burstSmashAt(wall.x, wall.y + 0.5, wall.z);
                    onSmashBreak(wall.s, wall.x, wall.y, wall.z);
                } else {
                    onSmashBounce(wall.s, wall.x, wall.y, wall.z, wall.width, wall.height);
                }
            }
        }
    }
}
