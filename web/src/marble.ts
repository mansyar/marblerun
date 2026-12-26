import RAPIER from "@dimforge/rapier3d-compat";
import { Color, Mesh, Quaternion, ShaderMaterial, SphereGeometry, Vector3, Vector4 } from "three";
import { MARBLE_FRICTION, MARBLE_MASS, MARBLE_RADIUS, MARBLE_RESTITUTION } from "../../src/settings";
import { CenterSample, currentCourse, sampleAt, trackPoint } from "../../src/track/course";
import { scene, SKY_HORIZON, SKY_SUN_COLOR, SKY_ZENITH, SUN_DIRECTION } from "./environment";
import { MORPH_PROFILES, MorphForm } from "./morph";
import { findMarbleSkin, MARBLE_SKINS, MarbleSkin } from "../../src/shared/skins";
import marbleVert from "../../src/game/marble.vert.glsl?raw";
import marbleFrag from "../../src/game/marble.frag.glsl?raw";

export { MARBLE_SKINS };
export type { MarbleSkin };

const SKIN_KEY = "skyrail.skin.v1";
const R = MARBLE_RADIUS;

function readSavedSkin(): string {
  try {
    return localStorage.getItem(SKIN_KEY) ?? "cobalt";
  } catch {
    return "cobalt";
  }
}

let activeSkin = findMarbleSkin(readSavedSkin());

const ballGeo = new SphereGeometry(R, 36, 28);
// Note: marble.vert.glsl shifts vertices by -uRadius assuming base-at-y=0; pass 0 for centred SphereGeometry!
const ballMat = new ShaderMaterial({
  uniforms: {
    uRadius: { value: 0 },
    uSunDir: { value: SUN_DIRECTION.clone() },
    uSunColor: { value: SKY_SUN_COLOR.clone() },
    uSkyZenith: { value: SKY_ZENITH.clone() },
    uSkyHorizon: { value: SKY_HORIZON.clone() },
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
  ballMat.uniforms.uSunColor.value.copy(SKY_SUN_COLOR);
  ballMat.uniforms.uSkyZenith.value.copy(SKY_ZENITH);
  ballMat.uniforms.uSkyHorizon.value.copy(SKY_HORIZON);
}

export function getMarbleSkin(): string {
  return activeSkin.id;
}

export function setMarbleSkin(id: string): MarbleSkin {
  activeSkin = findMarbleSkin(id);
  try { localStorage.setItem(SKIN_KEY, activeSkin.id); } catch { /* ignore */ }
  applyMarbleAppearance(activeMorph);
  return activeSkin;
}

let activeMorph: MorphForm = "glass";
let gravityMult = 1.0;
let morphScalePop = 0;

export function setMarbleGravityMult(mult: number): void {
  gravityMult = mult;
  const prof = MORPH_PROFILES[activeMorph];
  if (marbleBody) {
    marbleBody.setGravityScale(prof.gravityScale * gravityMult, true);
  }
}

function applyMarbleAppearance(form: MorphForm): void {
  const prof = MORPH_PROFILES[form];
  const src = prof.colors ?? activeSkin;
  ballMat.uniforms.uDeepA.value.setHex(src.deepA);
  ballMat.uniforms.uDeepB.value.setHex(src.deepB);
  ballMat.uniforms.uSwirl.value.setHex(src.swirl);
  ballMat.uniforms.uStripe.value.setHex(src.stripe);
  ballMat.uniforms.uAccent.value.setHex(src.accent);
  const fp = prof.formParams;
  ballMat.uniforms.uFormParams.value.set(fp[0], fp[1], fp[2], fp[3]);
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
    marbleBody.setGravityScale(prof.gravityScale * gravityMult, true);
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
