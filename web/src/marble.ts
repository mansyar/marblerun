import RAPIER from "@dimforge/rapier3d-compat";
import { Color, Mesh, Quaternion, ShaderMaterial, SphereGeometry, Vector3, Vector4 } from "three";
import { MARBLE_FRICTION, MARBLE_MASS, MARBLE_RADIUS, MARBLE_RESTITUTION } from "../../src/settings";
import { CenterSample, currentCourse, sampleAt, trackPoint } from "../../src/track/course";
import { scene, SUN_DIRECTION } from "./environment";
import { MORPH_PROFILES, MorphForm } from "./morph";
import marbleVert from "../../src/game/marble.vert.glsl?raw";
import marbleFrag from "../../src/game/marble.frag.glsl?raw";

export type MarbleSkin = {
  id: string;
  name: string;
  swatch: string;
  deepA: number;
  deepB: number;
  swirl: number;
  stripe: number;
  accent: number;
};

export const MARBLE_SKINS: MarbleSkin[] = [
  { id: "cobalt", name: "Cobalt", swatch: "linear-gradient(135deg, #1038b8 0%, #24c7ff 58%, #fff4d2 100%)", deepA: 0x061f8f, deepB: 0x0f3dd1, swirl: 0x24c7ff, stripe: 0xfaf0d1, accent: 0xff8f29 },
  { id: "ember", name: "Ember", swatch: "linear-gradient(135deg, #4b0f1b 0%, #ff5a26 58%, #ffe7a8 100%)", deepA: 0x3b0b16, deepB: 0x7c1c1e, swirl: 0xff5a26, stripe: 0xfff0d0, accent: 0xffc83b },
  { id: "jade", name: "Jade", swatch: "linear-gradient(135deg, #064e3b 0%, #2ee6b0 58%, #f0fff4 100%)", deepA: 0x053d30, deepB: 0x0d7a5c, swirl: 0x2ee6b0, stripe: 0xf2fff5, accent: 0xffaa44 },
  { id: "opal", name: "Opal", swatch: "linear-gradient(135deg, #3c1f6e 0%, #e066c8 58%, #fdf2ff 100%)", deepA: 0x341963, deepB: 0x6231a8, swirl: 0xe66bd0, stripe: 0xfdf0ff, accent: 0xffcf4f },
  { id: "obsidian", name: "Obsidian", swatch: "linear-gradient(135deg, #1b2230 0%, #86a4cc 58%, #ffd15c 100%)", deepA: 0x161b26, deepB: 0x2f3b52, swirl: 0x8bb0de, stripe: 0xf5f8ff, accent: 0xffc83d },
  { id: "solar", name: "Solar Crown", swatch: "linear-gradient(135deg, #59160a 0%, #ff9914 55%, #fff5b8 100%)", deepA: 0x4f1208, deepB: 0x9c2810, swirl: 0xffb326, stripe: 0xfff8d6, accent: 0xffe45e },
  { id: "aurora", name: "Aurora", swatch: "linear-gradient(135deg, #0b3c5d 0%, #48ffc4 48%, #c084ff 100%)", deepA: 0x09314f, deepB: 0x2b1e6b, swirl: 0x48ffc4, stripe: 0xf2fbff, accent: 0xc880ff },
];

const SKIN_KEY = "skyrail.skin.v1";
const R = MARBLE_RADIUS;

function findSkin(id: string): MarbleSkin {
  return MARBLE_SKINS.find((sk) => sk.id === id) ?? MARBLE_SKINS[0];
}

function readSavedSkin(): string {
  try {
    return localStorage.getItem(SKIN_KEY) ?? "cobalt";
  } catch {
    return "cobalt";
  }
}

let activeSkin = findSkin(readSavedSkin());

const ballGeo = new SphereGeometry(R, 36, 28);
// Note: marble.vert.glsl shifts vertices by -uRadius assuming base-at-y=0; pass 0 for centred SphereGeometry!
const ballMat = new ShaderMaterial({
  uniforms: {
    uRadius: { value: 0 },
    uSunDir: { value: SUN_DIRECTION.clone() },
    uDeepA: { value: new Color(activeSkin.deepA) },
    uDeepB: { value: new Color(activeSkin.deepB) },
    uSwirl: { value: new Color(activeSkin.swirl) },
    uStripe: { value: new Color(activeSkin.stripe) },
    uAccent: { value: new Color(activeSkin.accent) },
    uFormParams: { value: new Vector4(140.0, 1.45, 0.34, 0.0) },
  },
  vertexShader: marbleVert,
  fragmentShader: marbleFrag,
});

export const marbleMesh = new Mesh(ballGeo, ballMat);
marbleMesh.name = "marble";
marbleMesh.castShadow = true;
marbleMesh.receiveShadow = true;
scene.add(marbleMesh);

export let marbleBody: RAPIER.RigidBody;
export let marbleCollider: RAPIER.Collider;

export function createMarblePhysics(world: RAPIER.World): void {
  const c = currentCourse();
  const spawn = trackPoint(c, c.startS, 0, R + 0.04);
  const density = MARBLE_MASS / ((4 / 3) * Math.PI * R * R * R);
  marbleBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, spawn.y, spawn.z)
      .setCcdEnabled(true)
      .setLinearDamping(0.03)
      .setAngularDamping(0.08)
      .setCanSleep(false),
  );
  marbleCollider = world.createCollider(
    RAPIER.ColliderDesc.ball(R).setDensity(density).setFriction(MARBLE_FRICTION).setRestitution(MARBLE_RESTITUTION),
    marbleBody,
  );
}

export function syncMarbleVisual(): void {
  const t = marbleBody.translation();
  const q = marbleBody.rotation();
  marbleMesh.position.set(t.x, t.y, t.z);
  marbleMesh.quaternion.set(q.x, q.y, q.z, q.w);
}

export function syncMarbleSun(): void {
  ballMat.uniforms.uSunDir.value.copy(SUN_DIRECTION);
}

export function getMarbleSkin(): string {
  return activeSkin.id;
}

export function setMarbleSkin(id: string): MarbleSkin {
  activeSkin = findSkin(id);
  try { localStorage.setItem(SKIN_KEY, activeSkin.id); } catch { /* ignore */ }
  applyMarbleAppearance(activeMorph);
  return activeSkin;
}

let activeMorph: MorphForm = "glass";
let morphScalePop = 0;

function applyMarbleAppearance(form: MorphForm): void {
  const prof = MORPH_PROFILES[form];
  const src = prof.colors ?? activeSkin;
  ballMat.uniforms.uDeepA.value.setHex(src.deepA);
  ballMat.uniforms.uDeepB.value.setHex(src.deepB);
  ballMat.uniforms.uSwirl.value.setHex(src.swirl);
  ballMat.uniforms.uStripe.value.setHex(src.stripe);
  ballMat.uniforms.uAccent.value.setHex(src.accent);
  if (form === "lead") {
    ballMat.uniforms.uFormParams.value.set(36.0, 0.9, 0.22, 0.0);
  } else if (form === "bubble") {
    ballMat.uniforms.uFormParams.value.set(190.0, 1.85, 0.62, 0.85);
  } else {
    ballMat.uniforms.uFormParams.value.set(140.0, 1.45, 0.34, 0.0);
  }
}

export function getMarbleMorph(): MorphForm {
  return activeMorph;
}

export function setMarbleMorph(form: MorphForm): MorphForm {
  if (activeMorph === form) return activeMorph;
  activeMorph = form;
  morphScalePop = 1.0;
  applyMarbleAppearance(form);
  const prof = MORPH_PROFILES[form];
  if (marbleBody) {
    marbleBody.setGravityScale(prof.gravityScale, true);
    marbleBody.setLinearDamping(prof.linearDamping);
  }
  return activeMorph;
}

export function tickMarbleScale(dt: number): void {
  if (morphScalePop > 0) {
    morphScalePop = Math.max(0, morphScalePop - dt * 5.2);
    const k = Math.sin(morphScalePop * Math.PI);
    const base = activeMorph === "lead" ? 0.96 : activeMorph === "bubble" ? 1.08 : 1.0;
    marbleMesh.scale.setScalar(base + k * 0.16);
  } else {
    const base = activeMorph === "lead" ? 0.96 : activeMorph === "bubble" ? 1.08 : 1.0;
    marbleMesh.scale.setScalar(base);
  }
}

const IDENTITY = new Quaternion();

export function placeMarble(s: number, forwardSpeed: number, lift: number = R + 0.05, courseOverride?: { samples: CenterSample[] }): void {
  const c = courseOverride ?? currentCourse();
  const p = trackPoint(c, s, 0, lift);
  const sm = sampleAt(c, s);
  const flat = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
  marbleBody.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
  marbleBody.setRotation({ x: IDENTITY.x, y: IDENTITY.y, z: IDENTITY.z, w: IDENTITY.w }, true);
  marbleBody.setLinvel({ x: (sm.tx / flat) * forwardSpeed, y: 0, z: (sm.tz / flat) * forwardSpeed }, true);
  marbleBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
  marbleBody.resetForces(true);
  syncMarbleVisual();
}

export function holdMarble(s: number, out: Vector3, courseOverride?: { samples: CenterSample[] }): Vector3 {
  const p = trackPoint(courseOverride ?? currentCourse(), s, 0, R + 0.05);
  marbleBody.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
  marbleBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
  marbleBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
  marbleBody.resetForces(true);
  syncMarbleVisual();
  return out.copy(p);
}

export function marblePosition(out: Vector3): Vector3 {
  const t = marbleBody.translation();
  return out.set(t.x, t.y, t.z);
}
