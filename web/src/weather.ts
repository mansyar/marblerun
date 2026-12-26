import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  LineBasicMaterial,
  LineSegments,
  Points,
  ShaderMaterial,
  Vector3,
} from "three";
import type { CourseWeather } from "../../src/track/course";
import { scene } from "./environment";

import { loadSharedTexture } from "./world";

const softTex = loadSharedTexture("/assets/textures/particles/soft.png", false);

// --- Rain streaks (1 single LineSegments draw call centered around camera) ---
const RAIN_COUNT = 260;
const rainPos = new Float32Array(RAIN_COUNT * 2 * 3);
const rainOffsets: Array<{ x: number; y: number; z: number; spd: number }> = [];
for (let i = 0; i < RAIN_COUNT; i += 1) {
  rainOffsets.push({
    x: (Math.random() - 0.5) * 34,
    y: Math.random() * 18 - 4,
    z: (Math.random() - 0.5) * 34,
    spd: 22 + Math.random() * 10,
  });
}
const rainGeo = new BufferGeometry();
const rainPosAttr = new BufferAttribute(rainPos, 3);
rainGeo.setAttribute("position", rainPosAttr);
const rainMat = new LineBasicMaterial({ color: 0xbce6ff, transparent: true, opacity: 0.38, depthWrite: false });
const rainLines = new LineSegments(rainGeo, rainMat);
rainLines.name = "weatherRain";
rainLines.frustumCulled = false;
rainLines.visible = false;
scene.add(rainLines);

// --- Floating golden paper lanterns (1 single Points draw call) ---
const LANTERN_COUNT = 64;
const lanPos = new Float32Array(LANTERN_COUNT * 3);
const lanData: Array<{ baseX: number; y: number; baseZ: number; spd: number; sway: number; phase: number }> = [];
for (let i = 0; i < LANTERN_COUNT; i += 1) {
  const angle = Math.random() * Math.PI * 2;
  const dist = 10 + Math.random() * 44;
  lanData.push({
    baseX: 22 + Math.cos(angle) * dist,
    y: 2 + Math.random() * 28,
    baseZ: -10 + Math.sin(angle) * dist,
    spd: 0.55 + Math.random() * 0.65,
    sway: 0.6 + Math.random() * 1.1,
    phase: Math.random() * Math.PI * 2,
  });
}
const lanGeo = new BufferGeometry();
const lanPosAttr = new BufferAttribute(lanPos, 3);
lanGeo.setAttribute("position", lanPosAttr);
const lanMat = new ShaderMaterial({
  uniforms: {
    uMap: { value: softTex },
    uSize: { value: 420 },
  },
  vertexShader: `
    uniform float uSize;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = clamp(uSize / max(3.0, -mv.z), 4.0, 46.0);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: `
    uniform sampler2D uMap;
    void main() {
      vec4 t = texture2D(uMap, gl_PointCoord);
      if (t.a < 0.05) discard;
      vec3 col = mix(vec3(1.0, 0.58, 0.16), vec3(1.0, 0.94, 0.68), smoothstep(0.25, 0.85, t.a));
      gl_FragColor = vec4(col, t.a * 0.92);
    }
  `,
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
});
const lanternPoints = new Points(lanGeo, lanMat);
lanternPoints.name = "weatherLanterns";
lanternPoints.frustumCulled = false;
lanternPoints.visible = false;
scene.add(lanternPoints);

let activeWeather: CourseWeather = "none";
let weatherTime = 0;
let lightningCooldown = 5.5;
let lightningFlash = 0;

export function setWeather(next: CourseWeather): void {
  activeWeather = next;
  rainLines.visible = next === "rain";
  lanternPoints.visible = next === "lanterns";
  lightningFlash = 0;
  lightningCooldown = 4.5 + Math.random() * 4;
}

/** Updates weather geometry and returns subtle lightning flash intensity (0..1) for storm mood. */
export function updateWeather(dt: number, anchor: Vector3): number {
  weatherTime += dt;
  if (activeWeather === "rain") {
    for (let i = 0; i < RAIN_COUNT; i += 1) {
      const r = rainOffsets[i];
      r.y -= r.spd * dt;
      r.x += 3.2 * dt;
      if (r.y < -6) {
        r.y = 14 + Math.random() * 6;
        r.x = (Math.random() - 0.5) * 34;
        r.z = (Math.random() - 0.5) * 34;
      }
      const o = i * 6;
      const wx = anchor.x + r.x;
      const wy = anchor.y + r.y;
      const wz = anchor.z + r.z;
      rainPos[o] = wx;
      rainPos[o + 1] = wy;
      rainPos[o + 2] = wz;
      rainPos[o + 3] = wx - 0.14;
      rainPos[o + 4] = wy + 0.95;
      rainPos[o + 5] = wz;
    }
    rainPosAttr.needsUpdate = true;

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
    for (let i = 0; i < LANTERN_COUNT; i += 1) {
      const l = lanData[i];
      l.y += l.spd * dt;
      if (l.y > 32) l.y = 2;
      const o = i * 3;
      lanPos[o] = l.baseX + Math.sin(weatherTime * 0.45 + l.phase) * l.sway;
      lanPos[o + 1] = l.y;
      lanPos[o + 2] = l.baseZ + Math.cos(weatherTime * 0.35 + l.phase) * l.sway * 0.8;
    }
    lanPosAttr.needsUpdate = true;
    return 0;
  }

  return 0;
}
