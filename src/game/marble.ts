import { Color, Group, Mesh, Object3D, Quaternion, ShaderMaterial, Vector3 } from "three";
import { scene, storage } from "clay";
import { Collider, ColliderDesc, RigidBody, RigidBodyDesc, world } from "clay/physics";
import * as s from "clay/modeling";
import { MARBLE_FRICTION, MARBLE_MASS, MARBLE_RADIUS, MARBLE_RESTITUTION } from "../settings";
import { currentCourse, sampleAt, trackPoint } from "../track/course";
import { SUN_DIRECTION } from "../world/environment";
import marbleVert from "./marble.vert.glsl";
import marbleFrag from "./marble.frag.glsl";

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
    {
        id: "cobalt",
        name: "Cobalt",
        swatch: "linear-gradient(135deg, #1038b8 0%, #24c7ff 58%, #fff4d2 100%)",
        deepA: 0x061f8f,
        deepB: 0x0f3dd1,
        swirl: 0x24c7ff,
        stripe: 0xfaf0d1,
        accent: 0xff8f29,
    },
    {
        id: "ember",
        name: "Ember",
        swatch: "linear-gradient(135deg, #4b0f1b 0%, #ff5a26 58%, #ffe7a8 100%)",
        deepA: 0x3b0b16,
        deepB: 0x7c1c1e,
        swirl: 0xff5a26,
        stripe: 0xfff0d0,
        accent: 0xffc83b,
    },
    {
        id: "jade",
        name: "Jade",
        swatch: "linear-gradient(135deg, #064e3b 0%, #2ee6b0 58%, #f0fff4 100%)",
        deepA: 0x053d30,
        deepB: 0x0d7a5c,
        swirl: 0x2ee6b0,
        stripe: 0xf2fff5,
        accent: 0xffaa44,
    },
    {
        id: "opal",
        name: "Opal",
        swatch: "linear-gradient(135deg, #3c1f6e 0%, #e066c8 58%, #fdf2ff 100%)",
        deepA: 0x341963,
        deepB: 0x6231a8,
        swirl: 0xe66bd0,
        stripe: 0xfdf0ff,
        accent: 0xffcf4f,
    },
    {
        id: "obsidian",
        name: "Obsidian",
        swatch: "linear-gradient(135deg, #1b2230 0%, #86a4cc 58%, #ffd15c 100%)",
        deepA: 0x161b26,
        deepB: 0x2f3b52,
        swirl: 0x8bb0de,
        stripe: 0xf5f8ff,
        accent: 0xffc83d,
    },
];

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

function findSkin(id: string): MarbleSkin {
    for (const sk of MARBLE_SKINS) {
        if (sk.id === id) {
            return sk;
        }
    }
    return MARBLE_SKINS[0]!;
}

let activeSkin: MarbleSkin = findSkin(storage.get<string>(SKIN_KEY, "cobalt"));

const ballMat = new ShaderMaterial({
    uniforms: {
        uRadius: { value: R },
        uSunDir: { value: SUN_DIRECTION.clone() },
        uDeepA: { value: new Color(activeSkin.deepA) },
        uDeepB: { value: new Color(activeSkin.deepB) },
        uSwirl: { value: new Color(activeSkin.swirl) },
        uStripe: { value: new Color(activeSkin.stripe) },
        uAccent: { value: new Color(activeSkin.accent) },
    },
    vertexShader: marbleVert,
    fragmentShader: marbleFrag,
});

export function getMarbleSkin(): string {
    return activeSkin.id;
}

export function setMarbleSkin(id: string): MarbleSkin {
    activeSkin = findSkin(id);
    storage.set<string>(SKIN_KEY, activeSkin.id);
    ballMat.uniforms.uDeepA.value.setHex(activeSkin.deepA);
    ballMat.uniforms.uDeepB.value.setHex(activeSkin.deepB);
    ballMat.uniforms.uSwirl.value.setHex(activeSkin.swirl);
    ballMat.uniforms.uStripe.value.setHex(activeSkin.stripe);
    ballMat.uniforms.uAccent.value.setHex(activeSkin.accent);
    return activeSkin;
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
export function placeMarble(s: number, forwardSpeed: number, lift: number = R + 0.05): void {
    const c = currentCourse();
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
export function holdMarble(s: number, out: Vector3): Vector3 {
    const p = trackPoint(currentCourse(), s, 0, R + 0.05);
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
