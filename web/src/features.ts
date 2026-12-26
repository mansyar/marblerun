import RAPIER from "@dimforge/rapier3d-compat";
import { AdditiveBlending, BoxGeometry, CanvasTexture, Group, Material, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, Sprite, SpriteMaterial, Vector2, Vector3 } from "three";
import { currentCourse, sampleAt, trackPoint } from "../../src/track/course";
import { MARBLE_RADIUS } from "../../src/settings";
import { scene } from "./environment";
import { loadSharedTexture, loadTiledTexture, propsScene } from "./world";
import { burst } from "./particles";
import { marbleMesh } from "./marble";

// Reuse already-cached track PBR maps so props gain micro-detail with 0 KB extra download.
const ceramicNorm = loadTiledTexture("/assets/textures/materials/ceramic/normal.jpg", 1, 1, false);
const metalNorm = loadTiledTexture("/assets/textures/materials/metal/normal.jpg", 1, 1, false);
const metalMr = loadTiledTexture("/assets/textures/materials/metal/metallic_roughness.png", 1, 1, false);

const goldMat = new MeshStandardMaterial({ color: 0xffc538, metalness: 0.25, roughness: 0.24, emissive: 0xffa000, emissiveIntensity: 1.5 });
const chevronMat = new MeshStandardMaterial({ color: 0x0c3140, metalness: 0.2, roughness: 0.3, emissive: 0x35e6ff, emissiveIntensity: 1.25 });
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
const postMat = new MeshPhysicalMaterial({
  color: 0xfff1d6,
  roughness: 0.28,
  metalness: 0.0,
  emissive: 0xffe2b0,
  emissiveIntensity: 0.12,
  normalMap: ceramicNorm,
  normalScale: new Vector2(0.22, 0.22),
});
const springMat = new MeshStandardMaterial({ color: 0x2ee6b8, metalness: 0.1, roughness: 0.24, emissive: 0x16c99b, emissiveIntensity: 1.05 });
const iceStripMat = new MeshPhysicalMaterial({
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
const iceTileGeo = new PlaneGeometry(0.62, 1.36);
const platDeckMat = new MeshStandardMaterial({
  color: 0x40546f,
  roughness: 0.38,
  metalness: 0.5,
  emissive: 0x162436,
  emissiveIntensity: 0.35,
  normalMap: metalNorm,
  normalScale: new Vector2(0.65, 0.65),
  roughnessMap: metalMr,
  metalnessMap: metalMr,
});
const platRailMat = new MeshStandardMaterial({ color: 0x7ef2ff, roughness: 0.22, metalness: 0.1, emissive: 0x38d8ff, emissiveIntensity: 1.25 });
const crystalMat = new MeshPhysicalMaterial({
  color: 0xb8f3ff,
  roughness: 0.08,
  metalness: 0.1,
  emissive: 0x38c9e0,
  emissiveIntensity: 0.55,
  transparent: true,
  opacity: 0.74,
  depthWrite: false,
  normalMap: ceramicNorm,
  normalScale: new Vector2(0.55, 0.55),
});
const updraftMat = new MeshBasicMaterial({ color: 0x9ef8ff, transparent: true, opacity: 0.42, depthWrite: false });
const windStreakMat = new MeshBasicMaterial({ color: 0xdffbff, transparent: true, opacity: 0.36, depthWrite: false });
const windStreakGeo = new BoxGeometry(0.055, 0.045, 0.62);

// Additive billboard glow halos reusing soft.png for a bloom-like pop with zero post-processing cost.
const glowTex = loadSharedTexture("/assets/textures/particles/soft.png", false);
const starGlowMat = new SpriteMaterial({ map: glowTex, color: 0xffd764, transparent: true, opacity: 0.58, blending: AdditiveBlending, depthWrite: false, fog: false });
const ringGlowMat = new SpriteMaterial({ map: glowTex, color: 0x5beaff, transparent: true, opacity: 0.52, blending: AdditiveBlending, depthWrite: false, fog: false });
const cpGlowBaseMat = new SpriteMaterial({ map: glowTex, color: 0xffc040, transparent: true, opacity: 0.72, blending: AdditiveBlending, depthWrite: false, fog: false });
const updraftGlowMat = new SpriteMaterial({ map: glowTex, color: 0x7ef8ff, transparent: true, opacity: 0.36, blending: AdditiveBlending, depthWrite: false, fog: false });

function makeGlow(mat: SpriteMaterial, scale: number, yOffset: number = 0): Sprite {
  const sp = new Sprite(mat);
  sp.scale.set(scale, scale, 1);
  sp.position.y = yOffset;
  return sp;
}

// Soft dynamic contact shadow hugging the track directly below the marble.
function makeShadowTexture(): CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = 64;
  const ctx = cv.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, "rgba(6, 20, 48, 0.72)");
    g.addColorStop(0.5, "rgba(6, 20, 48, 0.32)");
    g.addColorStop(1, "rgba(6, 20, 48, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(cv);
}

const shadowMat = new MeshBasicMaterial({
  map: makeShadowTexture(),
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
});
const shadowMesh = new Mesh(new PlaneGeometry(MARBLE_RADIUS * 2.9, MARBLE_RADIUS * 2.9), shadowMat);
shadowMesh.name = "marbleContactShadow";
shadowMesh.visible = false;
scene.add(shadowMesh);

const SHADOW_PLANE_NORMAL = new Vector3(0, 0, 1);
const SHADOW_HIT_NORMAL = new Vector3(0, 1, 0);

export function updateContactShadow(
  x: number,
  y: number,
  z: number,
  hitDist: number | null,
  visible: boolean,
  nx: number = 0,
  ny: number = 1,
  nz: number = 0,
): void {
  if (!visible || hitDist === null || hitDist < 0) {
    shadowMesh.visible = false;
    return;
  }
  const h = Math.max(0, hitDist - MARBLE_RADIUS);
  const fade = Math.max(0, 1 - h / 5.5);
  if (fade <= 0.02) {
    shadowMesh.visible = false;
    return;
  }
  SHADOW_HIT_NORMAL.set(nx, ny, nz);
  if (SHADOW_HIT_NORMAL.lengthSq() < 0.001) {
    SHADOW_HIT_NORMAL.set(0, 1, 0);
  } else {
    SHADOW_HIT_NORMAL.normalize();
    if (SHADOW_HIT_NORMAL.y < 0) SHADOW_HIT_NORMAL.negate();
  }
  shadowMesh.visible = true;
  shadowMesh.position.set(
    x + SHADOW_HIT_NORMAL.x * 0.018,
    y - hitDist + SHADOW_HIT_NORMAL.y * 0.018,
    z + SHADOW_HIT_NORMAL.z * 0.018,
  );
  shadowMesh.quaternion.setFromUnitVectors(SHADOW_PLANE_NORMAL, SHADOW_HIT_NORMAL);
  const scale = 1.0 + h * 0.16;
  shadowMesh.scale.set(scale, scale, 1);
  shadowMat.opacity = 0.54 * fade;
}

function findNode(name: string): Object3D {
  const found = propsScene.getObjectByName(name);
  if (!found) throw new Error(`props.glb missing node ${name}`);
  return found;
}

function baseMaterialFor(name: string): Material | undefined {
  if (name.startsWith("star") || name.startsWith("sgCap") || name.startsWith("finCap") || name.startsWith("bmRing") || name.startsWith("swTrim") || name.startsWith("brOuter")) return goldMat;
  if (name.startsWith("brInner")) return chevronMat;
  if (name.startsWith("sgPost") || name.startsWith("cpPost") || name.startsWith("finPost") || name.startsWith("swPost") || name.startsWith("bmKnob")) return postMat;
  if (name.startsWith("sgBase") || name.startsWith("sgBeam") || name.startsWith("cpBase") || name.startsWith("cpBeam") || name.startsWith("bmCap") || name.startsWith("swBase") || name.startsWith("swBeam") || name.startsWith("swPaddle")) return coralMat;
  if (name.startsWith("sgLamp") || name.startsWith("finBase") || name.startsWith("jpRing")) return tealMat;
  if (name.startsWith("finBeam") || name.startsWith("bmBase") || name.startsWith("jpBase") || name.startsWith("swHub") || name.startsWith("swRod") || name.startsWith("smBase") || name.startsWith("smCap") || name.startsWith("smPost")) return brassMat;
  if (name.startsWith("smPane")) return crystalMat;
  if (name.startsWith("upRing")) return updraftMat;
  if (name.startsWith("jpDisc")) return springMat;
  if (name.startsWith("finTileDark")) return charcoalMat;
  if (name.startsWith("finTileLight")) return whiteMat;
  return undefined;
}

function dressClone(node: Object3D, lampMat?: MeshStandardMaterial): void {
  node.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const mat = o.name.startsWith("cpLamp") && lampMat ? lampMat : baseMaterialFor(o.name);
    if (!mat) return;
    o.material = mat;
    const glow = mat === goldMat || mat === chevronMat || mat === tealMat || mat === lampMat || mat === crystalMat || mat === updraftMat;
    o.castShadow = !glow;
    o.receiveShadow = !glow;
  });
}

function placeOnTrack(obj: Object3D, arc: number, right: number, lift: number): void {
  const c = currentCourse();
  const sm = sampleAt(c, arc);
  obj.position.copy(trackPoint(c, arc, right, lift));
  obj.rotation.set(0, Math.atan2(-sm.tz, sm.tx), 0);
}

const propsRoot = new Group();
propsRoot.name = "courseProps";
scene.add(propsRoot);

const stars: Array<{ root: Group; spinner: Group; taken: boolean }> = [];
const checkpoints: Array<{ lanternMat: MeshStandardMaterial; glow: Sprite; passed: boolean; flash: number }> = [];
const bumpers: Array<{ root: Group; pop: number }> = [];
const jumpPads: Array<{ disc: Object3D | undefined; pop: number }> = [];
const boostRings: Array<{ root: Group; spinner: Group; glow: Sprite; pop: number; used: boolean }> = [];
const smashWalls: Array<{ root: Group; broken: boolean }> = [];
const updrafts: Array<{ rings: Object3D[]; height: number; phase: number }> = [];
const windRibbons: Array<{ mesh: Mesh; baseX: number; baseY: number; baseZ: number; rx: number; rz: number; dir: 1 | -1; phase: number; speed: number }> = [];
const sweepers: Array<{ pivot: Object3D | undefined; paddle: Object3D | undefined; speed: number; phase: number; maxAngleRad: number; angVel: number }> = [];
const platforms: Array<{
  root: Group;
  body: RAPIER.RigidBody;
  baseX: number;
  baseY: number;
  baseZ: number;
  rx: number;
  rz: number;
  amp: number;
  speed: number;
  phase: number;
  axis: "lateral" | "vertical";
}> = [];
let platWorldRef: RAPIER.World | null = null;

export function clearCourseFeatures(): void {
  if (platWorldRef) {
    for (const pl of platforms) {
      platWorldRef.removeRigidBody(pl.body);
    }
  }
  platforms.length = 0;
  while (propsRoot.children.length > 0) propsRoot.remove(propsRoot.children[propsRoot.children.length - 1]);
  stars.length = 0;
  checkpoints.length = 0;
  bumpers.length = 0;
  jumpPads.length = 0;
  boostRings.length = 0;
  smashWalls.length = 0;
  updrafts.length = 0;
  windRibbons.length = 0;
  sweepers.length = 0;
}

export function rebuildCourseFeatures(physicsWorld?: RAPIER.World): void {
  if (physicsWorld) platWorldRef = physicsWorld;
  clearCourseFeatures();

  const c = currentCourse();
  const starT = findNode("star");
  const chevT = findNode("chevron");
  const startT = findNode("startGate");
  const cpT = findNode("checkpointGate");
  const finT = findNode("finishArch");
  const bmT = findNode("bumper");
  const jpT = findNode("jumpPad");
  const brT = findNode("boostRing");
  const swT = findNode("sweeper");
  const smT = findNode("smashWall");
  const upT = findNode("updraft");

  for (const st of c.stars) {
    const root = new Group();
    const spinner = new Group();
    const coin = starT.clone(true);
    dressClone(coin);
    coin.rotation.x = -Math.PI / 2;
    spinner.add(coin);
    root.add(spinner);
    root.add(makeGlow(starGlowMat, 1.35, 0.05));
    root.position.set(st.x, st.y, st.z);
    propsRoot.add(root);
    stars.push({ root, spinner, taken: false });
  }

  for (const pad of c.boosts) {
    let arc = pad.s0 + 0.22;
    while (arc < pad.s1 - 0.05) {
      const row = new Group();
      const l = chevT.clone(true);
      const r = chevT.clone(true);
      dressClone(l);
      dressClone(r);
      l.position.set(0, 0, -0.21);
      r.position.set(0, 0, 0.21);
      row.add(l, r);
      placeOnTrack(row, arc, 0, 0.035);
      propsRoot.add(row);
      arc += 0.5;
    }
  }

  const sg = startT.clone(true);
  dressClone(sg);
  placeOnTrack(sg, c.startS + 1.0, 0, 0);
  propsRoot.add(sg);

  for (const cp of c.checkpoints) {
    const lm = new MeshStandardMaterial({ color: 0x37485c, metalness: 0.2, roughness: 0.35, emissive: 0x000000, emissiveIntensity: 0 });
    const arch = cpT.clone(true);
    dressClone(arch, lm);
    const glow = makeGlow(cpGlowBaseMat, 1.9, 1.75);
    glow.visible = false;
    arch.add(glow);
    placeOnTrack(arch, cp.s, 0, 0);
    propsRoot.add(arch);
    checkpoints.push({ lanternMat: lm, glow, passed: false, flash: 0 });
  }

  const fin = finT.clone(true);
  dressClone(fin);
  placeOnTrack(fin, c.finishS, 0, 0);
  propsRoot.add(fin);

  for (const bm of c.bumpers) {
    const root = new Group();
    const body = bmT.clone(true);
    dressClone(body);
    root.add(body);
    placeOnTrack(root, bm.s, bm.lateral, 0);
    propsRoot.add(root);
    bumpers.push({ root, pop: 0 });
  }

  for (const jp of c.jumpPads) {
    const root = new Group();
    const pad = jpT.clone(true);
    dressClone(pad);
    const disc = pad.getObjectByName("jpDiscGroup");
    root.add(pad);
    placeOnTrack(root, jp.s, 0, 0.005);
    propsRoot.add(root);
    jumpPads.push({ disc, pop: 0 });
  }

  for (const rg of c.boostRings) {
    const root = new Group();
    const spinner = new Group();
    const hoop = brT.clone(true);
    dressClone(hoop);
    spinner.add(hoop);
    root.add(spinner);
    const glow = makeGlow(ringGlowMat, 2.55, 0);
    root.add(glow);
    placeOnTrack(root, rg.s, 0, rg.lift);
    propsRoot.add(root);
    boostRings.push({ root, spinner, glow, pop: 0, used: false });
  }

  for (const iz of c.iceZones) {
    let arc = iz.s0 + 0.25;
    while (arc < iz.s1 - 0.1) {
      const sm = sampleAt(c, arc);
      const tile = new Mesh(iceTileGeo, iceStripMat);
      tile.position.copy(trackPoint(c, arc, 0, 0.018));
      const flatLen = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
      tile.rotation.order = "YXZ";
      tile.rotation.set(-Math.PI / 2, Math.atan2(-sm.tz, sm.tx), 0);
      tile.rotateOnWorldAxis(new Vector3(-sm.tz / flatLen, 0, sm.tx / flatLen), Math.atan2(sm.ty, flatLen));
      tile.receiveShadow = true;
      propsRoot.add(tile);
      arc += 0.56;
    }
  }

  for (const sw of c.sweepers) {
    const root = new Group();
    const gate = swT.clone(true);
    dressClone(gate);
    const pivot = gate.getObjectByName("swPivot");
    const paddle = gate.getObjectByName("swPaddle");
    root.add(gate);
    placeOnTrack(root, sw.s, 0, 0);
    propsRoot.add(root);
    sweepers.push({ pivot, paddle, speed: sw.speed, phase: sw.phase, maxAngleRad: (sw.maxAngleDeg * Math.PI) / 180, angVel: 0 });
  }

  for (const wall of c.smashWalls) {
    const root = new Group();
    const body = smT.clone(true);
    dressClone(body);
    root.add(body);
    placeOnTrack(root, wall.s, wall.lateral, 0);
    root.scale.set(1, wall.height / 1.15, wall.width);
    propsRoot.add(root);
    smashWalls.push({ root, broken: false });
  }

  for (const up of c.updrafts) {
    const root = new Group();
    const col = upT.clone(true);
    dressClone(col);
    const rings: Object3D[] = [];
    for (let k = 0; k < 3; k += 1) {
      const r = col.getObjectByName(`upRing${k}`);
      if (r) rings.push(r);
    }
    root.add(col);
    root.add(makeGlow(updraftGlowMat, 2.4, 0.75));
    placeOnTrack(root, up.s, up.lateral, -0.35);
    root.scale.set(up.radius * 0.92, 1, up.radius * 0.92);
    propsRoot.add(root);
    updrafts.push({ rings, height: up.height, phase: up.index * 1.1 });
  }

  for (const cw of c.crosswinds) {
    const span = Math.max(1, cw.s1 - cw.s0);
    const count = Math.max(3, Math.min(10, Math.round(span * 0.7)));
    for (let k = 0; k < count; k += 1) {
      const s = cw.s0 + ((k + 0.5) / count) * span;
      const sm = sampleAt(c, s);
      const fl = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
      const rx = -sm.tz / fl;
      const rz = sm.tx / fl;
      const baseY = sm.y + 0.45;
      const mesh = new Mesh(windStreakGeo, windStreakMat);
      placeOnTrack(mesh, s, 0, 0.35 + (k % 3) * 0.24);
      propsRoot.add(mesh);
      windRibbons.push({ mesh, baseX: sm.x, baseY, baseZ: sm.z, rx, rz, dir: cw.dir, phase: k * 0.63 + cw.index * 1.7, speed: 1.45 + (k % 3) * 0.22 });
    }
  }

  for (const pl of c.platforms) {
    const sm = sampleAt(c, pl.s);
    const flatLen = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
    const yaw = Math.atan2(-sm.tz, sm.tx);
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
    const rx = -sm.tz / flatLen;
    const rz = sm.tx / flatLen;

    const root = new Group();
    const deck = new Mesh(new BoxGeometry(pl.len, 0.16, pl.width), platDeckMat);
    deck.receiveShadow = true;
    deck.castShadow = true;
    const railL = new Mesh(new BoxGeometry(pl.len, 0.12, 0.08), platRailMat);
    railL.position.set(0, 0.12, pl.width * 0.5 - 0.04);
    const railR = railL.clone();
    railR.position.z = -(pl.width * 0.5 - 0.04);
    root.add(deck, railL, railR);
    root.position.set(pl.x, pl.y, pl.z);
    root.quaternion.copy(q);
    propsRoot.add(root);

    if (platWorldRef) {
      const body = platWorldRef.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(pl.x, pl.y, pl.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      );
      platWorldRef.createCollider(
        RAPIER.ColliderDesc.cuboid(pl.len * 0.5, 0.08, pl.width * 0.5)
          .setFriction(0.75)
          .setRestitution(0.02),
        body,
      );
      platforms.push({ root, body, baseX: pl.x, baseY: pl.y, baseZ: pl.z, rx, rz, amp: pl.amp, speed: pl.speed, phase: pl.phase, axis: pl.axis });
    }
  }
}

export const isStarTaken = (i: number) => stars[i]?.taken ?? true;
export function collectStar(i: number): void {
  const v = stars[i];
  if (!v) return;
  v.taken = true;
  v.root.visible = false;
  burst(v.root.position.x, v.root.position.y, v.root.position.z, 22, 0xffe27a, 0xffffff, 2.0, 5.0, 0.35, 0.72, 0.32, 0, -2.5, 2.2);
}
export function jumpFx(x: number, y: number, z: number): void {
  burst(x, y - 0.18, z, 8, 0xffffff, 0xd9ecff, 0.8, 2.2, 0.25, 0.5, 0.24, 0.04, 0.6, 2.4);
}
export function landFx(x: number, y: number, z: number, strength: number): void {
  burst(x, y + 0.04, z, Math.round(6 + strength * 10), 0xffffff, 0xd9ecff, 0.9, 2.4, 0.28, 0.52, 0.26, 0.05, 0.6, 2.4);
}
export function boostFx(): void {
  const p = marbleMesh.position;
  burst(p.x, p.y - 0.05, p.z, 18, 0x6ff2ff, 0x2f7dff, 2.8, 6.0, 0.25, 0.48, 0.26, 0, 0.5, 3.0);
}
export function respawnFx(arc: number): void {
  const p = trackPoint(currentCourse(), arc, 0, 0.5);
  burst(p.x, p.y, p.z, 18, 0xbfe8ff, 0xffffff, 1.5, 3.8, 0.35, 0.75, 0.32, 0, 1.0, 2.6);
}
export function hitBumperFx(i: number): void {
  const v = bumpers[i];
  if (!v) return;
  v.pop = 1;
  burst(v.root.position.x, v.root.position.y + 0.2, v.root.position.z, 14, 0xff9a54, 0xfff0b8, 2.2, 5.0, 0.22, 0.44, 0.24, 0, -2.0, 3.0);
}
export function triggerJumpPadFx(i: number): void {
  const v = jumpPads[i];
  const jp = currentCourse().jumpPads[i];
  if (!v || !jp) return;
  v.pop = 1;
  burst(jp.x, jp.y + 0.08, jp.z, 16, 0x52ffca, 0xffffff, 2.0, 4.5, 0.28, 0.52, 0.26, 0, 1.5, 2.2, 1.5);
}
export function triggerBoostRingFx(i: number): void {
  const v = boostRings[i];
  const rg = currentCourse().boostRings[i];
  if (!v || !rg) return;
  v.pop = 1;
  v.used = true;
  burst(rg.x, rg.y, rg.z, 24, 0x6ff2ff, 0x2f7dff, 2.6, 5.8, 0.28, 0.56, 0.28, 0, 0.4, 2.6);
  burst(rg.x, rg.y, rg.z, 14, 0xffe27a, 0xffffff, 2.0, 4.6, 0.34, 0.68, 0.26, 0, -2.0, 2.2);
}
export function resetBoostRings(): void {
  for (const rg of boostRings) rg.used = false;
}
export function triggerSmashWallFx(i: number): void {
  const v = smashWalls[i];
  const wall = currentCourse().smashWalls[i];
  if (!v || !wall) return;
  v.broken = true;
  v.root.visible = false;
  burst(wall.x, wall.y + 0.55, wall.z, 30, 0xb8f3ff, 0xffffff, 2.8, 7.2, 0.35, 0.78, 0.3, 0.04, -6.5, 1.4, 1.2);
  burst(wall.x, wall.y + 0.45, wall.z, 12, 0xffd268, 0xfff5d4, 2.0, 5.2, 0.28, 0.58, 0.24, 0, -4.5, 1.8, 0.8);
}
export function resetSmashWalls(): void {
  for (const w of smashWalls) {
    w.broken = false;
    w.root.visible = true;
  }
}
export function hitSweeperFx(x: number, y: number, z: number): void {
  burst(x, y, z, 12, 0xff9a54, 0xfff0b8, 2.2, 4.8, 0.22, 0.44, 0.24, 0, -2.0, 3.0);
}
export function checkpointFx(index: number): void {
  const v = checkpoints[index - 1];
  const cp = currentCourse().checkpoints[index - 1];
  if (!v || !cp) return;
  v.passed = true;
  v.flash = 1;
  v.lanternMat.color.setHex(0xffd76a);
  v.lanternMat.emissive.setHex(0xffb020);
  v.glow.visible = true;
  const p = trackPoint(currentCourse(), cp.s, 0, 1.2);
  burst(p.x, p.y, p.z, 14, 0xffe27a, 0xffffff, 2.0, 4.6, 0.32, 0.68, 0.28, 0, -2.0, 2.2);
}
export function finishFx(): void {
  const c = currentCourse();
  const p = trackPoint(c, c.finishS, 0, 2.3);
  burst(p.x, p.y, p.z, 34, 0xffd54f, 0xfff6c9, 3.8, 7.6, 1.1, 2.0, 0.26, 0.05, -5.5, 1.1, 2.4);
  burst(p.x - 0.5, p.y, p.z, 26, 0xff7a59, 0xffd0c2, 3.8, 7.2, 1.1, 2.0, 0.24, 0.05, -5.5, 1.1, 2.4);
  burst(p.x + 0.5, p.y, p.z, 26, 0x4fe3f5, 0xd5fbff, 3.8, 7.2, 1.1, 2.0, 0.24, 0.05, -5.5, 1.1, 2.4);
}
export function getSweeperPaddle(index: number, out: Vector3): number {
  const v = sweepers[index];
  if (!v || !v.paddle) { out.set(0, -999, 0); return 0; }
  v.paddle.getWorldPosition(out);
  out.y += 0.13;
  return v.angVel;
}
export function resetFeatures(): void {
  sweeperTime = 0;
  for (const s of stars) { s.taken = false; s.root.visible = true; s.spinner.scale.setScalar(1); }
  for (const cp of checkpoints) { cp.passed = false; cp.flash = 0; cp.lanternMat.color.setHex(0x37485c); cp.lanternMat.emissive.setHex(0x000000); cp.lanternMat.emissiveIntensity = 0; cp.glow.visible = false; }
  for (const b of bumpers) { b.pop = 0; b.root.scale.setScalar(1); }
  for (const j of jumpPads) { j.pop = 0; if (j.disc) j.disc.position.y = 0; }
  for (const rg of boostRings) { rg.pop = 0; rg.used = false; rg.root.scale.setScalar(1); }
  for (const w of smashWalls) { w.broken = false; w.root.visible = true; }
  for (const sw of sweepers) {
    const ang = Math.sin(sw.phase) * sw.maxAngleRad;
    sw.angVel = Math.cos(sw.phase) * sw.maxAngleRad * sw.speed;
    if (sw.pivot) {
      sw.pivot.rotation.x = ang;
      sw.pivot.updateMatrixWorld(true);
    }
  }
  for (const pl of platforms) {
    const off = Math.sin(pl.phase) * pl.amp;
    const px = pl.axis === "lateral" ? pl.baseX + pl.rx * off : pl.baseX;
    const py = pl.axis === "vertical" ? pl.baseY + off : pl.baseY;
    const pz = pl.axis === "lateral" ? pl.baseZ + pl.rz * off : pl.baseZ;
    pl.root.position.set(px, py, pz);
    pl.body.setTranslation({ x: px, y: py, z: pz }, true);
  }
}

let spinTime = 0;
let sweeperTime = 0;

/** Advances sweeper pendulums & kinematic platforms on the fixed physics clock. */
export function stepSweepers(dt: number): void {
  sweeperTime += dt;
  for (const sw of sweepers) {
    const ang = Math.sin(sweeperTime * sw.speed + sw.phase) * sw.maxAngleRad;
    sw.angVel = Math.cos(sweeperTime * sw.speed + sw.phase) * sw.maxAngleRad * sw.speed;
    if (sw.pivot) {
      sw.pivot.rotation.x = ang;
      sw.pivot.updateMatrixWorld(true);
    }
  }
  for (const pl of platforms) {
    const off = Math.sin(sweeperTime * pl.speed + pl.phase) * pl.amp;
    const px = pl.axis === "lateral" ? pl.baseX + pl.rx * off : pl.baseX;
    const py = pl.axis === "vertical" ? pl.baseY + off : pl.baseY;
    const pz = pl.axis === "lateral" ? pl.baseZ + pl.rz * off : pl.baseZ;
    pl.root.position.set(px, py, pz);
    pl.body.setNextKinematicTranslation({ x: px, y: py, z: pz });
  }
}

export function updateFeatures(dt: number): void {
  spinTime += dt;
  for (let i = 0; i < stars.length; i += 1) {
    const v = stars[i];
    if (v.taken) continue;
    v.spinner.rotation.y = spinTime * 2.1 + i * 0.7;
    v.spinner.position.y = Math.sin(spinTime * 2.4 + i * 1.3) * 0.07;
  }
  chevronMat.emissiveIntensity = 1.15 + 0.5 * Math.sin(spinTime * 7.5);
  springMat.emissiveIntensity = 0.85 + 0.35 * Math.sin(spinTime * 5.2);
  for (const b of bumpers) {
    if (b.pop > 0) {
      b.pop = Math.max(0, b.pop - dt * 5.0);
      const k = Math.sin(b.pop * Math.PI);
      b.root.scale.set(1 + k * 0.28, 1 - k * 0.14, 1 + k * 0.28);
    }
  }
  for (const j of jumpPads) {
    if (j.pop > 0) {
      j.pop = Math.max(0, j.pop - dt * 3.8);
      if (j.disc) j.disc.position.y = Math.sin(j.pop * Math.PI) * 0.12;
    }
  }
  for (let i = 0; i < boostRings.length; i += 1) {
    const rg = boostRings[i];
    rg.spinner.rotation.x = spinTime * 1.4 + i * 0.9;
    const gPulse = 2.45 + 0.28 * Math.sin(spinTime * 3.8 + i * 0.8);
    if (rg.pop > 0) {
      rg.pop = Math.max(0, rg.pop - dt * 3.2);
      const bump = Math.sin(rg.pop * Math.PI);
      rg.root.scale.setScalar(1 + bump * 0.32);
      rg.glow.scale.set(gPulse + bump * 1.2, gPulse + bump * 1.2, 1);
    } else {
      rg.root.scale.setScalar(1);
      rg.glow.scale.set(gPulse, gPulse, 1);
    }
  }
  for (const cp of checkpoints) {
    if (cp.passed) {
      if (cp.flash > 0) cp.flash = Math.max(0, cp.flash - dt * 1.8);
      const pulse = 0.5 + 0.5 * Math.sin(spinTime * 5.0);
      cp.lanternMat.emissiveIntensity = 1.2 + 0.35 * (pulse * 2 - 1) + cp.flash * 2.0;
      const gs = 1.8 + 0.3 * pulse + cp.flash * 1.6;
      cp.glow.scale.set(gs, gs, 1);
    }
  }
  for (const up of updrafts) {
    for (let k = 0; k < up.rings.length; k += 1) {
      const r = up.rings[k];
      const cyc = (spinTime * 0.85 + up.phase + k / up.rings.length) % 1;
      r.position.y = cyc * up.height;
      const sc = 0.72 + Math.sin(cyc * Math.PI) * 0.34;
      r.scale.set(sc, 1, sc);
    }
  }
  for (const wr of windRibbons) {
    const cyc = (spinTime * wr.speed + wr.phase) % 1;
    const lat = (cyc * 2 - 1) * 1.35 * wr.dir;
    const y = wr.baseY + Math.sin(spinTime * 2.2 + wr.phase) * 0.14;
    wr.mesh.position.set(wr.baseX + wr.rx * lat, y, wr.baseZ + wr.rz * lat);
    const pulse = Math.sin(cyc * Math.PI);
    wr.mesh.scale.set(1, 1, 0.5 + pulse * 0.9);
  }
}
