import { Color, Texture, Vector2, Vector3 } from "three";
import {
    assets,
    ColorSequence,
    ColorSequenceKeypoint,
    NormalId,
    NumberRange,
    NumberSequence,
    NumberSequenceKeypoint,
    ParticleEmitter,
    ParticleEmitterShape,
    ParticleOrientation,
    scene,
} from "clay";
import type { CourseWeather } from "../track/course";

const soft = assets.texture("assets/textures/particles/soft.png") as Texture;

// --- Rain streaks (GPU-simulated volume centered above the camera) ---
const rainEmitter = new ParticleEmitter();
rainEmitter.name = "weatherRain";
rainEmitter.texture = soft;
rainEmitter.enabled = false;
rainEmitter.rate = 260;
rainEmitter.lifetime = new NumberRange(0.75, 1.05);
rainEmitter.speed = new NumberRange(22, 32);
rainEmitter.size = new NumberSequence(0.14, 0.14);
rainEmitter.squash = new NumberSequence(3.2, 3.2);
rainEmitter.color = new ColorSequence(new Color(0xbce6ff));
rainEmitter.transparency = new NumberSequence(0.55, 0.72);
rainEmitter.spreadAngle = new Vector2(6, 6);
rainEmitter.emissionDirection = NormalId.Bottom;
rainEmitter.orientation = ParticleOrientation.VelocityParallel;
rainEmitter.shape = ParticleEmitterShape.Box;
rainEmitter.scale.set(34, 6, 34);
rainEmitter.acceleration = new Vector3(3.2, -4.0, 0);
rainEmitter.lightEmission = 0.25;
rainEmitter.lightInfluence = 0.2;
rainEmitter.brightness = 1.0;
rainEmitter.velocityInheritance = 0;
scene.add(rainEmitter);

// --- Floating golden paper lanterns (GPU-simulated volume around the camera) ---
const lanternEmitter = new ParticleEmitter();
lanternEmitter.name = "weatherLanterns";
lanternEmitter.texture = soft;
lanternEmitter.enabled = false;
lanternEmitter.rate = 6;
lanternEmitter.lifetime = new NumberRange(9, 12);
lanternEmitter.speed = new NumberRange(0.55, 1.2);
lanternEmitter.size = new NumberSequence([
    new NumberSequenceKeypoint(0, 0.05),
    new NumberSequenceKeypoint(0.12, 0.52),
    new NumberSequenceKeypoint(0.85, 0.52),
    new NumberSequenceKeypoint(1, 0.05),
]);
lanternEmitter.color = new ColorSequence([
    new ColorSequenceKeypoint(0, new Color(0xff9429)),
    new ColorSequenceKeypoint(0.5, new Color(0xfff0ad)),
    new ColorSequenceKeypoint(1, new Color(0xff9429)),
]);
lanternEmitter.transparency = new NumberSequence([
    new NumberSequenceKeypoint(0, 1),
    new NumberSequenceKeypoint(0.12, 0.12),
    new NumberSequenceKeypoint(0.85, 0.18),
    new NumberSequenceKeypoint(1, 1),
]);
lanternEmitter.spreadAngle = new Vector2(18, 18);
lanternEmitter.emissionDirection = NormalId.Top;
lanternEmitter.orientation = ParticleOrientation.FacingCamera;
lanternEmitter.shape = ParticleEmitterShape.Box;
lanternEmitter.scale.set(68, 12, 68);
lanternEmitter.acceleration = new Vector3(0.08, 0.04, -0.05);
lanternEmitter.lightEmission = 1.0;
lanternEmitter.lightInfluence = 0;
lanternEmitter.brightness = 1.65;
lanternEmitter.velocityInheritance = 0;
scene.add(lanternEmitter);

let activeWeather: CourseWeather = "none";
let lightningCooldown = 5.5;
let lightningFlash = 0;

export function setWeather(next: CourseWeather): void {
    if (activeWeather !== next) {
        if (next !== "rain") {
            rainEmitter.enabled = false;
            rainEmitter.clear();
        }
        if (next !== "lanterns") {
            lanternEmitter.enabled = false;
            lanternEmitter.clear();
        }
    }
    activeWeather = next;
    rainEmitter.enabled = next === "rain";
    lanternEmitter.enabled = next === "lanterns";
    lightningFlash = 0;
    lightningCooldown = 4.5 + Math.random() * 4.0;
}

/** Updates weather emitters and returns subtle lightning flash intensity (0..1) for storm mood. */
export function updateWeather(dt: number, anchor: Vector3): number {
    if (activeWeather === "rain") {
        rainEmitter.position.set(anchor.x - 1.5, anchor.y + 11.0, anchor.z);
        lightningCooldown -= dt;
        if (lightningCooldown <= 0) {
            lightningFlash = 1.0;
            lightningCooldown = 5.5 + Math.random() * 5.0;
        } else if (lightningFlash > 0) {
            lightningFlash = Math.max(0, lightningFlash - dt * 3.8);
        }
        return lightningFlash;
    }

    if (activeWeather === "lanterns") {
        lanternEmitter.position.set(anchor.x, anchor.y - 4.0, anchor.z);
        return 0;
    }

    return 0;
}
