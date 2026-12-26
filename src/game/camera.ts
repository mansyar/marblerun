import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { renderer, scene } from "clay";
import { Ball, QueryFilterFlags, world } from "clay/physics";
import { CenterSample, currentCourse, sampleAt, flatForwardAt, flatRightAt } from "../track/course";
import { marbleCollider } from "./marble";

export type CameraMode = "title" | "chase" | "finish" | "replay";

export const gameCamera = new PerspectiveCamera(60, 1, 0.08, 1500);
gameCamera.name = "gameCamera";
scene.add(gameCamera);
renderer.camera = gameCamera;

const FWD = new Vector3();
const RIGHT = new Vector3();
const DES_POS = new Vector3();
const DES_LOOK = new Vector3();
const camPos = new Vector3();
const camLook = new Vector3();
const orbitCenter = new Vector3();

const PROBE_BALL = new Ball(0.18);
const PROBE_ROT = { x: 0, y: 0, z: 0, w: 1 };
const CAST_ORIGIN = new Vector3();
const CAST_DIR = new Vector3();

let mode: CameraMode = "title";
let snapped = false;
let orbitAngle = 2.15;
let orbitTime = 0;
let fov = 52;
let fovKick = 0;
let shake = 0;
let roll = 0;
let camPull = 0;
let intersecting = false;

/** Brief damped camera shake on impacts, boosts, and heavy landings. */
export function addCameraShake(amount: number): void {
    shake = Math.min(0.45, Math.max(shake, amount));
}

/** Brief FOV kick on turbo rings, boost pads, and Lead smash walls. */
export function addFovKick(degrees: number): void {
    fovKick = Math.min(9.0, Math.max(fovKick, degrees));
}

export function setCameraMode(next: CameraMode, snap: boolean): void {
    mode = next;
    if (snap) {
        snapped = false;
    }
    if (next === "title") {
        orbitTime = 0;
        orbitAngle = 2.15;
    }
}

export function snapCamera(): void {
    snapped = false;
}

/**
 * Updates the camera. low is 0..1 when the marble is in a section with a low ceiling (the spiral).
 */
export function updateCamera(
    dt: number,
    marble: Vector3,
    s: number,
    speed: number,
    steer: number,
    low: number,
    courseOverride?: { samples: CenterSample[]; startS: number },
): void {
    const c = courseOverride ?? currentCourse();
    const baseStart = courseOverride !== undefined ? courseOverride.startS : currentCourse().startS;
    if (mode === "title") {
        // Gentle sway around the hero angle so the whole course stays framed behind the title.
        orbitTime += dt;
        orbitAngle = 2.15 + 0.32 * Math.sin(orbitTime * 0.24);
        const sm = sampleAt(c, baseStart + 1.5);
        orbitCenter.set(sm.x, sm.y + 0.5, sm.z);
        flatForwardAt(c, baseStart + 3.0, FWD);
        const radius = 6.6;
        DES_POS.set(orbitCenter.x + Math.cos(orbitAngle) * radius, orbitCenter.y + 2.0, orbitCenter.z + Math.sin(orbitAngle) * radius);
        DES_LOOK.copy(orbitCenter).addScaledVector(FWD, 2.4);
        DES_LOOK.y += 0.55;
        const k = snapped ? 1 - Math.exp(-dt * 2.4) : 1;
        camPos.lerp(DES_POS, k);
        camLook.lerp(DES_LOOK, k);
        snapped = true;
        fov = MathUtils.damp(fov, 50, 3, dt);
        roll = MathUtils.damp(roll, 0, 5, dt);
    } else if (mode === "replay") {
        orbitTime += dt;
        flatForwardAt(c, s, FWD);
        flatRightAt(c, s, RIGHT);
        const sway = Math.sin(orbitTime * 0.65) * 1.45;
        DES_POS.copy(marble).addScaledVector(FWD, -4.4);
        DES_POS.y += 2.35 + Math.sin(orbitTime * 0.45) * 0.35;
        DES_POS.addScaledVector(RIGHT, sway);
        DES_LOOK.copy(marble).addScaledVector(FWD, 1.3);
        DES_LOOK.y += 0.25;
        const kp = snapped ? 1 - Math.exp(-dt * 5.2) : 1;
        const kl = snapped ? 1 - Math.exp(-dt * 8.0) : 1;
        camPos.lerp(DES_POS, kp);
        camLook.lerp(DES_LOOK, kl);
        snapped = true;
        fov = MathUtils.damp(fov, 54, 4, dt);
        roll = MathUtils.damp(roll, -sway * 0.015, 5, dt);
    } else {
        const finishView = mode === "finish";
        flatForwardAt(c, s, FWD);
        flatRightAt(c, s, RIGHT);
        const sp = Math.min(Math.max(speed, 0), 16);
        // Inside the spiral (low) the camera tucks in under the coil overhead: lower, closer, no lean.
        const back = finishView ? 5.4 : MathUtils.lerp(4.0 + sp * 0.05, 3.5, low);
        const height = finishView ? 3.1 : MathUtils.lerp(2.85, 1.85, low);
        DES_POS.copy(marble).addScaledVector(FWD, -back);
        DES_POS.y += height;
        DES_POS.addScaledVector(RIGHT, steer * 0.25 * (1 - low));
        const ahead = finishView ? 0.5 : 1.9 + sp * 0.08 + low * 0.35;
        DES_LOOK.copy(marble).addScaledVector(FWD, ahead);
        DES_LOOK.y += 0.3;
        const kp = snapped ? 1 - Math.exp(-dt * 4.8) : 1;
        const kl = snapped ? 1 - Math.exp(-dt * 8.5) : 1;
        camPos.lerp(DES_POS, kp);
        camLook.lerp(DES_LOOK, kl);

        // Never let the camera sink into the track: only when the camera itself overlaps geometry
        // (e.g. the coil above the spiral exit) sweep a small ball from the marble to find the clear
        // spot closest to the desired position.
        let pullTarget = 0;
        if (snapped) {
            intersecting = false;
            world.intersectionsWithShape(
                camPos,
                PROBE_ROT,
                PROBE_BALL,
                () => {
                    intersecting = true;
                    return false;
                },
                QueryFilterFlags.EXCLUDE_SENSORS,
                undefined,
                marbleCollider,
            );
            if (intersecting) {
                CAST_ORIGIN.copy(marble);
                CAST_ORIGIN.y += 0.35;
                CAST_DIR.copy(camPos).sub(CAST_ORIGIN);
                const dist = CAST_DIR.length();
                if (dist > 0.05) {
                    CAST_DIR.multiplyScalar(1 / dist);
                    const hit = world.castShape(CAST_ORIGIN, PROBE_ROT, CAST_DIR, PROBE_BALL, 0, dist, true, QueryFilterFlags.EXCLUDE_SENSORS, undefined, marbleCollider);
                    if (hit !== undefined) {
                        pullTarget = Math.max(0, dist - hit.timeOfImpact + 0.04);
                    }
                }
            }
        }
        camPull = pullTarget > camPull ? pullTarget : MathUtils.damp(camPull, pullTarget, 4.5, dt);
        if (camPull > 0.01) {
            CAST_DIR.copy(camPos).sub(CAST_ORIGIN);
            camPos.copy(CAST_ORIGIN).addScaledVector(CAST_DIR, Math.max(0.45, 1 - camPull / Math.max(0.5, CAST_DIR.length())));
        }
        snapped = true;
        const targetFov = finishView ? 52 : Math.min(68, 55 + sp * 0.42 + low * 1.5 + fovKick);
        fov = MathUtils.damp(fov, targetFov, 4.5, dt);
        fovKick *= Math.exp(-dt * 5.2);
        if (fovKick < 0.05) {
            fovKick = 0;
        }
        roll = MathUtils.damp(roll, finishView ? 0 : -steer * 0.04 * (1 - low * 0.5), 6, dt);
    }
    gameCamera.position.copy(camPos);
    if (shake > 0.002) {
        gameCamera.position.x += (Math.random() - 0.5) * shake;
        gameCamera.position.y += (Math.random() - 0.5) * shake * 0.7;
        gameCamera.position.z += (Math.random() - 0.5) * shake;
        shake *= Math.exp(-dt * 14);
    } else {
        shake = 0;
    }
    gameCamera.lookAt(camLook);
    if (Math.abs(roll) > 0.0005) {
        gameCamera.rotateZ(roll);
    }
    if (Math.abs(gameCamera.fov - fov) > 0.01) {
        gameCamera.fov = fov;
        gameCamera.updateProjectionMatrix();
    }
}
