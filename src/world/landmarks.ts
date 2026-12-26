import { Group, Mesh, MeshStandardMaterial, Object3D } from "three";
import { scene } from "clay";
import * as s from "clay/modeling";
import type { CourseMood } from "../track/course";

// Distant floating sky spires and ring arches built with clay/modeling for depth & parallax.
// Positioned far outside all three courses and above the cloud sea (y = -9).
s.units("m");
s.detail(24);

const bodyMat = new MeshStandardMaterial({
    color: 0xe6f0fa,
    roughness: 0.65,
    metalness: 0.05,
});

const accentMat = new MeshStandardMaterial({
    color: 0xf08f6e,
    roughness: 0.42,
    metalness: 0.18,
    emissive: 0xf08f6e,
    emissiveIntensity: 0.18,
});

function buildSpireTemplate(): s.Part {
    const base = s.cone("lmBase", 7.0, 12.0);
    s.at(base, { z: 0, rx: 180 });
    const shaft = s.cylinder("lmShaft", 4.6, 18.0);
    s.at(shaft, { z: -1 });
    const cap = s.cone("lmCap", 5.8, 10.0);
    s.at(cap, { z: 16.5 });
    const ring = s.torus("lmRing", 7.6, 0.9);
    s.at(ring, { z: 11.5 });
    return s.group("lmSpire", base, shaft, cap, ring);
}

function buildArchTemplate(): s.Part {
    const ring = s.torus("lmArchRing", 14.0, 1.5);
    s.at(ring, { rx: 90, z: 7.0 });
    const plinth = s.box("lmArchBase", 12.0, 4.0, 2.2);
    s.at(plinth, { z: -1.1 });
    return s.group("lmArch", ring, plinth);
}

function dressLandmark(obj: Object3D): void {
    obj.traverse((o: Object3D): void => {
        if (!(o instanceof Mesh)) {
            return;
        }
        const isAccent = o.name.startsWith("lmRing") || o.name.startsWith("lmCap") || o.name.startsWith("lmArchRing");
        o.material = isAccent ? accentMat : bodyMat;
        o.castShadow = false;
        o.receiveShadow = false;
    });
}

const landmarksRoot = new Group();
landmarksRoot.name = "skyLandmarks";

const spireTemplate = buildSpireTemplate().mesh;
const archTemplate = buildArchTemplate().mesh;

type LandmarkPlacement = { kind: "spire" | "arch"; x: number; y: number; z: number; scale: number; yaw: number };

const PLACEMENTS: LandmarkPlacement[] = [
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
    const clone = (pl.kind === "spire" ? spireTemplate : archTemplate).clone(true);
    dressLandmark(clone);
    clone.position.set(pl.x, pl.y, pl.z);
    clone.rotation.y = pl.yaw;
    clone.scale.setScalar(pl.scale);
    landmarksRoot.add(clone);
}

scene.add(landmarksRoot);

/** Tints distant floating spires and arches to harmonize with the active course mood. */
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
