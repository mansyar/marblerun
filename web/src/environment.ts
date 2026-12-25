import {
  ACESFilmicToneMapping,
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  PCFShadowMap,
  PCFSoftShadowMap,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { FOG_COLOR, FOG_END, FOG_START, SKY } from "../../src/settings";
import type { CourseMood } from "../../src/track/course";
import skyVert from "../../src/world/sky.vert.glsl?raw";
import skyFrag from "../../src/world/sky.frag.glsl?raw";
import cloudVert from "../../src/world/clouds.vert.glsl?raw";
import cloudFrag from "../../src/world/clouds.frag.glsl?raw";

const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
export let webglLost = false;
let contextStateCb: ((lost: boolean) => void) | null = null;
export function onWebGLContextState(cb: (lost: boolean) => void): void {
  contextStateCb = cb;
}
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  webglLost = true;
  contextStateCb?.(true);
});
canvas.addEventListener("webglcontextrestored", () => {
  webglLost = false;
  contextStateCb?.(false);
});
export const isMobileRenderer = window.matchMedia?.("(pointer: coarse)").matches ?? false;
export const MAX_DPR = isMobileRenderer ? 1.5 : 2;
export const renderer = new WebGLRenderer({ canvas, antialias: !isMobileRenderer, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = isMobileRenderer ? PCFShadowMap : PCFSoftShadowMap;

export const scene = new Scene();
scene.background = new Color(SKY);
scene.fog = new Fog(FOG_COLOR, FOG_START, FOG_END);

export const SUN_DIRECTION = new Vector3(-0.42, 0.62, 0.48).normalize();

const skyUniforms = {
  zenith: { value: new Color(0x1557cf) },
  horizon: { value: new Color(0x8fc8ff) },
  nadir: { value: new Color(0x9ccfff) },
  sunDir: { value: SUN_DIRECTION.clone() },
  sunColor: { value: new Color(1.0, 0.9, 0.72) },
};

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

const cloudUniforms = {
  sunDir: { value: SUN_DIRECTION.clone() },
  horizon: { value: new Color(FOG_COLOR) },
  cloudLit: { value: new Color(0xffffff) },
  cloudShade: { value: new Color(0x8fb4e6) },
  deep: { value: new Color(0x6f9fdc) },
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

const hemi = new HemisphereLight(0xdfeeff, 0x9b8f85, 1.15);
scene.add(hemi);

const sun = new DirectionalLight(0xfff1dc, 2.75);
sun.position.copy(SUN_DIRECTION).multiplyScalar(75).add(new Vector3(14, 4, -6));
sun.target.position.set(14, 4, -6);
scene.add(sun.target);
sun.castShadow = true;
const shadowRes = isMobileRenderer ? 1024 : 2048;
sun.shadow.mapSize.set(shadowRes, shadowRes);
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.04;
sun.shadow.camera.left = -30;
sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30;
sun.shadow.camera.bottom = -30;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 175;
scene.add(sun);

/** Follows the marble roughly so the crisp shadow frustum stays centred on play. */
export function updateSunFollow(target: Vector3): void {
  sun.target.position.copy(target);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(75).add(target);
}

let baseSunIntensity = 2.75;
let baseHorizonColor = new Color(FOG_COLOR);
const FLASH_COLOR = new Color(0xdceeff);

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

export function applyCourseMood(mood: CourseMood): void {
  SUN_DIRECTION.set(mood.sunDir[0], mood.sunDir[1], mood.sunDir[2]).normalize();
  skyUniforms.zenith.value.setHex(mood.zenith);
  baseHorizonColor.setHex(mood.horizon);
  skyUniforms.horizon.value.copy(baseHorizonColor);
  skyUniforms.nadir.value.setHex(mood.nadir);
  skyUniforms.sunDir.value.copy(SUN_DIRECTION);
  skyUniforms.sunColor.value.setRGB(mood.sunColor[0], mood.sunColor[1], mood.sunColor[2]);

  cloudUniforms.sunDir.value.copy(SUN_DIRECTION);
  cloudUniforms.horizon.value.setHex(mood.fog);
  cloudUniforms.cloudLit.value.setHex(mood.cloudLit);
  cloudUniforms.cloudShade.value.setHex(mood.cloudShade);
  cloudUniforms.deep.value.setHex(mood.cloudDeep);

  scene.background = new Color(mood.horizon);
  scene.fog = new Fog(mood.fog, FOG_START, FOG_END);
  sun.color.setHex(mood.sunLightColor);
  baseSunIntensity = mood.sunLightIntensity;
  sun.intensity = baseSunIntensity;
  hemi.color.setHex(mood.hemiSky);
  hemi.groundColor.setHex(mood.hemiGround);
}
