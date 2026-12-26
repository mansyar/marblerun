import { BoxGeometry, ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry } from "three";
import type { CourseMood } from "../../src/track/course";
import { scene } from "./environment";

const bodyMat = new MeshStandardMaterial({ color: 0xe6f0fa, roughness: 0.65, metalness: 0.05 });
const accentMat = new MeshStandardMaterial({
  color: 0xf08f6e,
  roughness: 0.42,
  metalness: 0.18,
  emissive: 0xf08f6e,
  emissiveIntensity: 0.18,
});

const baseConeGeo = new ConeGeometry(3.5, 12.0, 20);
const shaftGeo = new CylinderGeometry(2.3, 2.3, 18.0, 20);
const capConeGeo = new ConeGeometry(2.9, 10.0, 20);
const ringGeo = new TorusGeometry(3.8, 0.45, 12, 28);
const archGeo = new TorusGeometry(7.0, 0.75, 14, 36);
const plinthGeo = new BoxGeometry(12.0, 2.2, 4.0);

function makeSpire(): Group {
  const g = new Group();
  const base = new Mesh(baseConeGeo, bodyMat);
  base.position.y = -6;
  base.rotation.x = Math.PI;
  const shaft = new Mesh(shaftGeo, bodyMat);
  shaft.position.y = 8;
  const cap = new Mesh(capConeGeo, accentMat);
  cap.position.y = 21.5;
  const ring = new Mesh(ringGeo, accentMat);
  ring.position.y = 11.5;
  ring.rotation.x = Math.PI / 2;
  g.add(base, shaft, cap, ring);
  return g;
}

function makeArch(): Group {
  const g = new Group();
  const ring = new Mesh(archGeo, accentMat);
  ring.position.y = 7;
  const plinth = new Mesh(plinthGeo, bodyMat);
  plinth.position.y = 0;
  g.add(ring, plinth);
  return g;
}

const root = new Group();
root.name = "skyLandmarks";

const PLACEMENTS: Array<{ kind: "spire" | "arch"; x: number; y: number; z: number; scale: number; yaw: number }> = [
  { kind: "spire", x: -95, y: 2, z: -115, scale: 2.1, yaw: 0.4 },
  { kind: "spire", x: 18, y: 8, z: -155, scale: 2.6, yaw: 1.2 },
  { kind: "spire", x: 138, y: -2, z: -128, scale: 2.4, yaw: 2.3 },
  { kind: "spire", x: 182, y: 4, z: 24, scale: 2.2, yaw: 0.8 },
  { kind: "spire", x: 112, y: 0, z: 138, scale: 2.5, yaw: 1.9 },
  { kind: "spire", x: -58, y: -3, z: 152, scale: 2.7, yaw: 2.8 },
  { kind: "spire", x: -154, y: 5, z: 42, scale: 2.0, yaw: 0.2 },
  { kind: "arch", x: 148, y: -1, z: -56, scale: 2.2, yaw: 0.55 },
  { kind: "arch", x: -128, y: 2, z: -28, scale: 2.0, yaw: -0.7 },
  { kind: "arch", x: 52, y: 1, z: 156, scale: 2.3, yaw: 1.15 },
];

for (const pl of PLACEMENTS) {
  const obj = pl.kind === "spire" ? makeSpire() : makeArch();
  obj.position.set(pl.x, pl.y, pl.z);
  obj.rotation.y = pl.yaw;
  obj.scale.setScalar(pl.scale);
  root.add(obj);
}
scene.add(root);

export function applyLandmarkMood(mood: CourseMood): void {
  bodyMat.color.setHex(mood.landmarkColor);
  accentMat.color.setHex(mood.landmarkAccent);
  accentMat.emissive.setHex(mood.landmarkAccent);
  const zr = ((mood.zenith >> 16) & 0xff) / 255;
  const zg = ((mood.zenith >> 8) & 0xff) / 255;
  const zb = (mood.zenith & 0xff) / 255;
  const lum = 0.2126 * zr + 0.7152 * zg + 0.0722 * zb;
  accentMat.emissiveIntensity = 0.12 + (1 - Math.min(1, lum * 2.4)) * 0.48;
}
