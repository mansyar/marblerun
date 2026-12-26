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
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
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

const bgColor = new Color(SKY);
const fogObj = new Fog(FOG_COLOR, FOG_START, FOG_END);
export const scene = new Scene();
scene.background = bgColor;
scene.fog = fogObj;
scene.environmentIntensity = 0.36;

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

const cloudUniforms = {
  sunDir: { value: SUN_DIRECTION.clone() },
  sunColor: { value: new Color(1.0, 0.9, 0.72) },
  horizon: { value: new Color(FOG_COLOR) },
  cloudLit: { value: new Color(0xffffff) },
  cloudShade: { value: new Color(0x8fb4e6) },
  deep: { value: new Color(0x6f9fdc) },
  uDerivDist: { value: isMobileRenderer ? 140.0 : 260.0 },
  uDetail: { value: isMobileRenderer ? 0.0 : 1.0 },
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

const SHADOW_WORLD_SPAN = 60;
const SHADOW_TEXEL_SIZE = SHADOW_WORLD_SPAN / shadowRes;
const WORLD_UP = new Vector3(0, 1, 0);
const LIGHT_RIGHT = new Vector3();
const LIGHT_UP = new Vector3();
const SNAPPED_TARGET = new Vector3();

function rebuildLightBasis(): void {
  LIGHT_RIGHT.crossVectors(WORLD_UP, SUN_DIRECTION);
  if (LIGHT_RIGHT.lengthSq() < 1e-4) {
    LIGHT_RIGHT.set(1, 0, 0);
  } else {
    LIGHT_RIGHT.normalize();
  }
  LIGHT_UP.crossVectors(SUN_DIRECTION, LIGHT_RIGHT).normalize();
}
rebuildLightBasis();

// Lightweight linear sky scene for one-time PMREM environment reflections per course mood.
const pmrem = new PMREMGenerator(renderer);
const envScene = new Scene();
const envSkyMat = new ShaderMaterial({
  uniforms: skyUniforms,
  vertexShader: skyVert,
  fragmentShader: `
    uniform vec3 zenith;
    uniform vec3 horizon;
    uniform vec3 nadir;
    uniform vec3 sunDir;
    uniform vec3 sunColor;
    varying vec3 vDir;
    void main() {
      vec3 d = normalize(vDir);
      vec3 col = d.y >= 0.0
        ? mix(horizon, zenith, pow(clamp(d.y, 0.0, 1.0), 0.55))
        : mix(horizon, nadir, pow(clamp(-d.y, 0.0, 1.0), 0.45));
      float sd = max(dot(d, normalize(sunDir)), 0.0);
      col += sunColor * (pow(sd, 6.0) * 0.22 + pow(sd, 48.0) * 0.45 + smoothstep(0.996, 0.999, sd) * 1.6);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
  side: BackSide,
  depthWrite: false,
  toneMapped: false,
});
envScene.add(new Mesh(new SphereGeometry(12, 16, 12), envSkyMat));
let envRT: WebGLRenderTarget | null = null;

function rebuildEnvironmentMap(): void {
  const next = pmrem.fromScene(envScene, 0.035);
  scene.environment = next.texture;
  if (envRT) envRT.dispose();
  envRT = next;
}
rebuildEnvironmentMap();

/** Follows the marble with texel-snapping so curved track shadows stay rock-steady. */
export function updateSunFollow(target: Vector3): void {
  const rx = Math.round(target.dot(LIGHT_RIGHT) / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
  const ry = Math.round(target.dot(LIGHT_UP) / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
  const rz = target.dot(SUN_DIRECTION);
  SNAPPED_TARGET.set(0, 0, 0)
    .addScaledVector(LIGHT_RIGHT, rx)
    .addScaledVector(LIGHT_UP, ry)
    .addScaledVector(SUN_DIRECTION, rz);
  sun.target.position.copy(SNAPPED_TARGET);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(75).add(SNAPPED_TARGET);
}

let baseSunIntensity = 2.75;
let baseHorizonColor = new Color(FOG_COLOR);
const baseFogColor = new Color(FOG_COLOR);
const STORM_FOG_COLOR = new Color(0x28364a);
const FLASH_COLOR = new Color(0xdceeff);
let stormFogActive = false;

export function setStormFogOverride(enabled: boolean): void {
  stormFogActive = enabled;
  if (enabled) {
    fogObj.color.copy(STORM_FOG_COLOR);
    fogObj.near = 10;
    fogObj.far = 58;
    cloudUniforms.horizon.value.copy(STORM_FOG_COLOR);
  } else {
    fogObj.color.copy(baseFogColor);
    fogObj.near = FOG_START;
    fogObj.far = FOG_END;
    cloudUniforms.horizon.value.copy(baseFogColor);
  }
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

  bgColor.setHex(mood.horizon);
  baseFogColor.setHex(mood.fog);
  if (stormFogActive) {
    fogObj.color.copy(STORM_FOG_COLOR);
    fogObj.near = 10;
    fogObj.far = 58;
    cloudUniforms.horizon.value.copy(STORM_FOG_COLOR);
  } else {
    fogObj.color.setHex(mood.fog);
    fogObj.near = FOG_START;
    fogObj.far = FOG_END;
  }
  sun.color.setHex(mood.sunLightColor);
  baseSunIntensity = mood.sunLightIntensity;
  sun.intensity = baseSunIntensity;
  hemi.color.setHex(mood.hemiSky);
  hemi.groundColor.setHex(mood.hemiGround);
  rebuildLightBasis();
  rebuildEnvironmentMap();
}
