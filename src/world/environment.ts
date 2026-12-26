import { BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, PCFShadowMap, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import { renderer, scene, Sky } from "clay";
import { world } from "clay/physics";
import { FOG_END, FOG_START, FOG_COLOR, GRAVITY, SKY } from "../settings";
import skyVert from "./sky.vert.glsl";
import skyFrag from "./sky.frag.glsl";
import cloudVert from "./clouds.vert.glsl";
import cloudFrag from "./clouds.frag.glsl";

renderer.pixelRatio = Math.min(window.devicePixelRatio, 2);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.toneMapping = 4;
renderer.toneMappingExposure = 1.0;
renderer.bloom.enabled = true;
renderer.bloom.threshold = 1.05;
renderer.bloom.strength = 0.32;
renderer.bloom.radius = 0.55;

scene.background = new Color(SKY);
scene.fog = new Fog(FOG_COLOR, FOG_START, FOG_END);
world.gravity = { x: 0, y: GRAVITY, z: 0 };

// Sky dome: camera-following gradient sphere drawn behind everything.
export const SUN_DIRECTION = new Vector3(-0.42, 0.62, 0.48).normalize();
const skyUniforms = {
    zenith: { value: new Color(0x1557cf) },
    horizon: { value: new Color(0x8fc8ff) },
    nadir: { value: new Color(0x9ccfff) },
    sunDir: { value: SUN_DIRECTION.clone() },
    sunColor: { value: new Color(1.0, 0.9, 0.72) },
};
export const SKY_ZENITH = skyUniforms.zenith.value;
export const SKY_HORIZON = skyUniforms.horizon.value;
export const SKY_SUN_COLOR = skyUniforms.sunColor.value;

export const skyDome = new Mesh(
    new SphereGeometry(520, 32, 24),
    new ShaderMaterial({
        uniforms: skyUniforms,
        vertexShader: skyVert,
        fragmentShader: skyFrag,
        side: BackSide,
        depthWrite: false,
        fog: false,
    }),
);
skyDome.name = "skyDome";
skyDome.renderOrder = -10;
skyDome.frustumCulled = false;
scene.add(skyDome);

import type { CourseMood } from "../track/course";

// Endless cloud sea far below the track so the course floats above a bright deck of clouds.
const cloudUniforms = {
    sunDir: { value: SUN_DIRECTION.clone() },
    sunColor: { value: new Color(1.0, 0.9, 0.72) },
    horizon: { value: new Color(FOG_COLOR) },
    cloudLit: { value: new Color(0xffffff) },
    cloudShade: { value: new Color(0x8fb4e6) },
    deep: { value: new Color(0x6f9fdc) },
    uDerivDist: { value: 260.0 },
    uDetail: { value: 1.0 },
};
const cloudSea = new Mesh(
    new PlaneGeometry(9000, 9000, 16, 16),
    new ShaderMaterial({
        uniforms: cloudUniforms,
        vertexShader: cloudVert,
        fragmentShader: cloudFrag,
        depthWrite: true,
        fog: false,
    }),
);
cloudSea.name = "cloudSea";
cloudSea.rotation.x = -Math.PI / 2;
cloudSea.position.set(14, -9, -5);
cloudSea.frustumCulled = false;
scene.add(cloudSea);

const hemi = new HemisphereLight(0xdfeeff, 0x9b8f85, 1.05);
scene.add(hemi);
const sun = new DirectionalLight(0xfff1dc, 2.9);
sun.position.copy(SUN_DIRECTION).multiplyScalar(70).add(new Vector3(14, 4, -6));
sun.target.position.set(14, 4, -6);
scene.add(sun.target);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
sun.shadow.camera.far = 150;
sun.shadow.cascades = { count: 3, practicalLambda: 0.75, fade: true };
scene.add(sun);

scene.environment = new Sky({ sunPosition: SUN_DIRECTION.clone() });
scene.environmentIntensity = 0.025;

let baseSunIntensity = 2.9;
const baseHorizonColor = new Color(0x8fc8ff);
const baseFogColor = new Color(FOG_COLOR);
const STORM_FOG_COLOR = new Color(0x28364a);
const FLASH_COLOR = new Color(0xdceeff);
let stormFogActive = false;

export function setStormFogOverride(enabled: boolean): void {
    stormFogActive = enabled;
    const fogCol = enabled ? STORM_FOG_COLOR : baseFogColor;
    const near = enabled ? 10 : FOG_START;
    const far = enabled ? 58 : FOG_END;
    scene.fog = new Fog(fogCol.getHex(), near, far);
    cloudUniforms.horizon.value.copy(fogCol);
}

/** Applies subtle brief lightning brightening during storm courses (0 = normal). */
export function setLightningFlash(amount: number): void {
    if (amount <= 0.001) {
        sun.intensity = baseSunIntensity;
        skyUniforms.horizon.value.copy(baseHorizonColor);
        return;
    }
    const k = amount * amount;
    sun.intensity = baseSunIntensity + k * 2.4;
    skyUniforms.horizon.value.copy(baseHorizonColor).lerp(FLASH_COLOR, k * 0.38);
}

/** Switches sky dome, clouds, fog and directional/hemisphere lighting to match a course mood. */
export function applyCourseMood(mood: CourseMood): void {
    SUN_DIRECTION.set(mood.sunDir[0], mood.sunDir[1], mood.sunDir[2]).normalize();
    skyUniforms.zenith.value.setHex(mood.zenith);
    baseHorizonColor.setHex(mood.horizon);
    skyUniforms.horizon.value.copy(baseHorizonColor);
    skyUniforms.nadir.value.setHex(mood.nadir);
    skyUniforms.sunDir.value.copy(SUN_DIRECTION);
    skyUniforms.sunColor.value.setRGB(mood.sunColor[0], mood.sunColor[1], mood.sunColor[2]);

    cloudUniforms.sunDir.value.copy(SUN_DIRECTION);
    cloudUniforms.sunColor.value.setRGB(mood.sunColor[0], mood.sunColor[1], mood.sunColor[2]);
    cloudUniforms.horizon.value.setHex(mood.fog);
    cloudUniforms.cloudLit.value.setHex(mood.cloudLit);
    cloudUniforms.cloudShade.value.setHex(mood.cloudShade);
    cloudUniforms.deep.value.setHex(mood.cloudDeep);

    scene.background = new Color(mood.horizon);
    baseFogColor.setHex(mood.fog);
    if (stormFogActive) {
        scene.fog = new Fog(STORM_FOG_COLOR.getHex(), 10, 58);
        cloudUniforms.horizon.value.copy(STORM_FOG_COLOR);
    } else {
        scene.fog = new Fog(mood.fog, FOG_START, FOG_END);
    }
    sun.color.setHex(mood.sunLightColor);
    baseSunIntensity = mood.sunLightIntensity;
    sun.intensity = baseSunIntensity;
    sun.position.copy(SUN_DIRECTION).multiplyScalar(70).add(new Vector3(14, 4, -6));
    hemi.color.setHex(mood.hemiSky);
    hemi.groundColor.setHex(mood.hemiGround);
}
