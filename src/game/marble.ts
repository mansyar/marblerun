import { Color, Group, Mesh, Object3D, Quaternion, ShaderMaterial, Vector3, Vector4 } from "three";
import { scene, storage } from "clay";
import { Collider, ColliderDesc, RigidBody, RigidBodyDesc, world } from "clay/physics";
import * as s from "clay/modeling";
import { MARBLE_FRICTION, MARBLE_MASS, MARBLE_RADIUS, MARBLE_RESTITUTION } from "../settings";
import { CenterSample, currentCourse, sampleAt, trackPoint } from "../track/course";
import { SKY_HORIZON, SKY_SUN_COLOR, SKY_ZENITH, SUN_DIRECTION } from "../world/environment";
import { getMorphProfile, MorphForm } from "./morph";
import { findMarbleSkin, MARBLE_SKINS, MarbleSkin } from "../shared/skins";
import marbleVert from "./marble.vert.glsl";
import marbleFrag from "./marble.frag.glsl";

export { MARBLE_SKINS };
export type { MarbleSkin };

const SKIN_KEY = "skyrail.skin.v1";

s.units("m");
s.detail(32);

const R = MARBLE_RADIUS;

// One glossy glass sphere, centred EXACTLY on the rigid-body origin.
// Clay solids sit on their own base (y = 0..2R) and `s.at` sets `part.mesh.position.y = -R`,
// which `world.attach` would overwrite if we attached `ballPart.mesh` directly. Putting the
// mesh inside a pivot Group preserves the -R child offset so the visual sphere spins strictly
// in place around its centre instead of orbiting around its bottom pole.
const ballPart = s.sphere("marbleBall", R * 2);
s.at(ballPart, { z: -R });

let activeSkin: MarbleSkin = findMarbleSkin(storage.get<string>(SKIN_KEY, "cobalt"));

const ballMat = new ShaderMaterial({
    uniforms: {
        uRadius: { value: R },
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

let activeMorph: MorphForm = "glass";
let gravityMult = 1.0;
let morphScalePop = 0;

export function setMarbleGravityMult(mult: number): void {
    gravityMult = mult;
    const prof = getMorphProfile(activeMorph);
    marbleBody.setGravityScale(prof.gravityScale * gravityMult, true);
}

function applyMarbleAppearance(form: MorphForm): void {
    const prof = getMorphProfile(form);
    const colors = prof.colors;
    if (colors !== undefined) {
        ballMat.uniforms.uDeepA.value.setHex(colors.deepA);
        ballMat.uniforms.uDeepB.value.setHex(colors.deepB);
        ballMat.uniforms.uSwirl.value.setHex(colors.swirl);
        ballMat.uniforms.uStripe.value.setHex(colors.stripe);
        ballMat.uniforms.uAccent.value.setHex(colors.accent);
    } else {
        ballMat.uniforms.uDeepA.value.setHex(activeSkin.deepA);
        ballMat.uniforms.uDeepB.value.setHex(activeSkin.deepB);
        ballMat.uniforms.uSwirl.value.setHex(activeSkin.swirl);
        ballMat.uniforms.uStripe.value.setHex(activeSkin.stripe);
        ballMat.uniforms.uAccent.value.setHex(activeSkin.accent);
    }
    const fp = prof.formParams;
    ballMat.uniforms.uFormParams.value.set(fp[0], fp[1], fp[2], fp[3]);
}

export function getMarbleSkin(): string {
    return activeSkin.id;
}

export function setMarbleSkin(id: string): MarbleSkin {
    activeSkin = findMarbleSkin(id);
    storage.set<string>(SKIN_KEY, activeSkin.id);
    applyMarbleAppearance(activeMorph);
    return activeSkin;
}

export function getMarbleMorph(): MorphForm {
    return activeMorph;
}

export function setMarbleMorph(form: MorphForm): MorphForm {
    if (activeMorph === form) {
        return activeMorph;
    }
    activeMorph = form;
    morphScalePop = 1.0;
    applyMarbleAppearance(form);
    const prof = getMorphProfile(form);
    marbleBody.setGravityScale(prof.gravityScale * gravityMult, true);
    marbleBody.setLinearDamping(prof.linearDamping);
    return activeMorph;
}

export function tickMarbleScale(dt: number): void {
    const base = activeMorph === "lead" ? 0.96 : activeMorph === "bubble" ? 1.08 : 1.0;
    if (morphScalePop > 0) {
        morphScalePop = Math.max(0, morphScalePop - dt * 5.2);
        const k = Math.sin(morphScalePop * Math.PI);
        ballPart.mesh.scale.setScalar(base + k * 0.16);
    } else {
        ballPart.mesh.scale.setScalar(base);
    }
}

export const marbleRoot = new Group();
marbleRoot.name = "marble";
ballPart.mesh.traverse((o: Object3D): void => {
    if (o instanceof Mesh) {
        o.material = ballMat;
        o.castShadow = true;
        o.receiveShadow = true;
    }
});
marbleRoot.add(ballPart.mesh);
scene.add(marbleRoot);

export function syncMarbleSun(): void {
    ballMat.uniforms.uSunDir.value.copy(SUN_DIRECTION);
    ballMat.uniforms.uSunColor.value.copy(SKY_SUN_COLOR);
    ballMat.uniforms.uSkyZenith.value.copy(SKY_ZENITH);
    ballMat.uniforms.uSkyHorizon.value.copy(SKY_HORIZON);
}

const initialCourse = currentCourse();
const spawn = trackPoint(initialCourse, initialCourse.startS, 0, R + 0.04);
const density = MARBLE_MASS / ((4 / 3) * Math.PI * R * R * R);
export const marbleBody = world.createRigidBody(
    RigidBodyDesc.dynamic()
        .setTranslation(spawn.x, spawn.y, spawn.z)
        .setCcdEnabled(true)
        .setLinearDamping(0.03)
        .setAngularDamping(0.08)
        .setCanSleep(false),
);
export const marbleCollider: Collider = world.createCollider(
    ColliderDesc.ball(R).setDensity(density).setFriction(MARBLE_FRICTION).setRestitution(MARBLE_RESTITUTION),
    marbleBody,
);
world.attach(marbleBody, marbleRoot);

const IDENTITY = new Quaternion();
const tmpVel = new Vector3();

/** Teleports the marble to arc length s, resting on the flume floor with an optional forward push. */
export function placeMarble(
    s: number,
    forwardSpeed: number,
    lift: number = R + 0.05,
    courseOverride?: { samples: CenterSample[] },
): void {
    const c = courseOverride ?? currentCourse();
    const p = trackPoint(c, s, 0, lift);
    const sm = sampleAt(c, s);
    const flat = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
    marbleBody.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
    marbleBody.setRotation({ x: IDENTITY.x, y: IDENTITY.y, z: IDENTITY.z, w: IDENTITY.w }, true);
    marbleBody.setLinvel({ x: (sm.tx / flat) * forwardSpeed, y: 0, z: (sm.tz / flat) * forwardSpeed }, true);
    marbleBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    marbleBody.resetForces(true);
}

/** Holds the marble parked on a spot (title and countdown). Returns its position. */
export function holdMarble(s: number, out: Vector3, courseOverride?: { samples: CenterSample[] }): Vector3 {
    const p = trackPoint(courseOverride ?? currentCourse(), s, 0, R + 0.05);
    marbleBody.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
    marbleBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    marbleBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    marbleBody.resetForces(true);
    return out.copy(p);
}

/** Current linear velocity copied into out. */
export function marbleVelocity(out: Vector3): Vector3 {
    const v = marbleBody.linvel();
    return out.set(v.x, v.y, v.z);
}

export function marblePosition(out: Vector3): Vector3 {
    const t = marbleBody.translation();
    return out.set(t.x, t.y, t.z);
}

/** Forward speed along the flat course direction at arc length s. */
export function forwardSpeedAt(s: number): number {
    const v = marbleBody.linvel();
    tmpVel.set(v.x, 0, v.z);
    const sm = sampleAt(currentCourse(), s);
    const flat = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
    return (tmpVel.x * sm.tx + tmpVel.z * sm.tz) / flat;
}
