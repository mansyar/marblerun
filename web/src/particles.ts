import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  ShaderMaterial,
  Vector3,
} from "three";
import { MAX_DPR, scene } from "./environment";

import { loadSharedTexture } from "./world";

const softTex = loadSharedTexture("/assets/textures/particles/soft.png", false);

const MAX_PARTICLES = 240;

type Particle = {
  vel: Vector3;
  pos: Vector3;
  age: number;
  life: number;
  size0: number;
  size1: number;
  gravityY: number;
  drag: number;
  from: Color;
  to: Color;
  active: boolean;
};

const positions = new Float32Array(MAX_PARTICLES * 3);
const colors = new Float32Array(MAX_PARTICLES * 3);
const sizes = new Float32Array(MAX_PARTICLES);
const alphas = new Float32Array(MAX_PARTICLES);

const geo = new BufferGeometry();
const posAttr = new BufferAttribute(positions, 3);
const colAttr = new BufferAttribute(colors, 3);
const sizeAttr = new BufferAttribute(sizes, 1);
const alphaAttr = new BufferAttribute(alphas, 1);
geo.setAttribute("position", posAttr);
geo.setAttribute("aColor", colAttr);
geo.setAttribute("aSize", sizeAttr);
geo.setAttribute("aAlpha", alphaAttr);

const mat = new ShaderMaterial({
  uniforms: {
    uMap: { value: softTex },
    uScale: { value: Math.max(1, window.innerHeight) * Math.min(window.devicePixelRatio || 1, MAX_DPR) * 0.92 },
  },
  vertexShader: `
    attribute vec3 aColor;
    attribute float aSize;
    attribute float aAlpha;
    uniform float uScale;
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      vColor = aColor;
      vAlpha = aAlpha;
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = aAlpha > 0.001 ? clamp((aSize * uScale) / max(0.5, -mvPos.z), 0.0, 128.0) : 0.0;
      gl_Position = projectionMatrix * mvPos;
    }
  `,
  fragmentShader: `
    uniform sampler2D uMap;
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      if (vAlpha <= 0.001) discard;
      vec4 tex = texture2D(uMap, gl_PointCoord);
      float a = tex.a * vAlpha;
      if (a <= 0.002) discard;
      gl_FragColor = vec4(vColor * tex.rgb, a);
    }
  `,
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
});

const points = new Points(geo, mat);
points.name = "particles";
points.frustumCulled = false;
scene.add(points);

export function resizeParticles(height: number, pixelRatio: number): void {
  mat.uniforms.uScale.value = Math.max(1, height) * pixelRatio * 0.92;
}

const pool: Particle[] = [];
for (let i = 0; i < MAX_PARTICLES; i += 1) {
  pool.push({
    vel: new Vector3(),
    pos: new Vector3(),
    age: 0,
    life: 1,
    size0: 0.2,
    size1: 0,
    gravityY: 0,
    drag: 2,
    from: new Color(),
    to: new Color(),
    active: false,
  });
}

let cursor = 0;
let dirty = false;
const TMP_COLOR = new Color();

function spawn(
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  life: number,
  size0: number,
  size1: number,
  gravityY: number,
  drag: number,
  fromHex: number,
  toHex: number,
): void {
  const idx = cursor;
  cursor = (cursor + 1) % MAX_PARTICLES;
  const p = pool[idx];
  p.active = true;
  p.age = 0;
  p.life = life;
  p.size0 = size0;
  p.size1 = size1;
  p.gravityY = gravityY;
  p.drag = drag;
  p.from.setHex(fromHex);
  p.to.setHex(toHex);
  p.vel.set(vx, vy, vz);
  p.pos.set(x, y, z);

  const o = idx * 3;
  positions[o] = x;
  positions[o + 1] = y;
  positions[o + 2] = z;
  colors[o] = p.from.r;
  colors[o + 1] = p.from.g;
  colors[o + 2] = p.from.b;
  sizes[idx] = size0;
  alphas[idx] = 1;
  dirty = true;
}

export function burst(
  x: number,
  y: number,
  z: number,
  count: number,
  fromHex: number,
  toHex: number,
  speedMin: number,
  speedMax: number,
  lifeMin: number,
  lifeMax: number,
  size0: number,
  size1: number,
  gravityY: number,
  drag: number,
  biasY: number = 0,
): void {
  for (let i = 0; i < count; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const spd = speedMin + Math.random() * (speedMax - speedMin);
    const life = lifeMin + Math.random() * (lifeMax - lifeMin);
    spawn(
      x,
      y,
      z,
      Math.sin(phi) * Math.cos(theta) * spd,
      Math.cos(phi) * spd + biasY,
      Math.sin(phi) * Math.sin(theta) * spd,
      life,
      size0,
      size1,
      gravityY,
      drag,
      fromHex,
      toHex,
    );
  }
}

let trailAcc = 0;
let trailFrom = 0x9fe8ff;
let trailTo = 0xffffff;
let trailRainbow = false;
let trailHue = 0;
const RAINBOW_COL = new Color();

export function setTrailStyle(fromHex: number, toHex: number, rainbow: boolean = false): void {
  trailFrom = fromHex;
  trailTo = toHex;
  trailRainbow = rainbow;
}

export function updateParticles(dt: number, marblePos: Vector3, speed: number, grounded: boolean): void {
  if (grounded && speed > 4.5) {
    const rate = Math.min(28, (speed - 4.5) * 4.5);
    trailAcc += dt * rate;
    while (trailAcc >= 1) {
      trailAcc -= 1;
      let cFrom = trailFrom;
      let cTo = trailTo;
      if (trailRainbow) {
        trailHue = (trailHue + 0.085) % 1;
        RAINBOW_COL.setHSL(trailHue, 0.92, 0.65);
        cFrom = RAINBOW_COL.getHex();
        cTo = 0xffffff;
      }
      spawn(
        marblePos.x + (Math.random() - 0.5) * 0.14,
        marblePos.y + (Math.random() - 0.5) * 0.1,
        marblePos.z + (Math.random() - 0.5) * 0.14,
        (Math.random() - 0.5) * 0.35,
        0.25 + Math.random() * 0.25,
        (Math.random() - 0.5) * 0.35,
        0.18,
        0.15,
        0,
        0.4,
        1.5,
        cFrom,
        cTo,
      );
    }
  } else {
    trailAcc = 0;
  }

  let anyUpdated = dirty;
  for (let i = 0; i < pool.length; i += 1) {
    const p = pool[i];
    if (!p.active) continue;
    anyUpdated = true;
    p.age += dt;
    if (p.age >= p.life) {
      p.active = false;
      alphas[i] = 0;
      sizes[i] = 0;
      continue;
    }
    const t = p.age / p.life;
    const damp = Math.exp(-p.drag * dt);
    p.vel.x *= damp;
    p.vel.y = p.vel.y * damp + p.gravityY * dt;
    p.vel.z *= damp;
    p.pos.addScaledVector(p.vel, dt);

    const o = i * 3;
    positions[o] = p.pos.x;
    positions[o + 1] = p.pos.y;
    positions[o + 2] = p.pos.z;
    TMP_COLOR.copy(p.from).lerp(p.to, t);
    colors[o] = TMP_COLOR.r;
    colors[o + 1] = TMP_COLOR.g;
    colors[o + 2] = TMP_COLOR.b;
    sizes[i] = p.size0 + (p.size1 - p.size0) * t;
    alphas[i] = 1 - t;
  }

  if (anyUpdated) {
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    dirty = false;
  }
}
