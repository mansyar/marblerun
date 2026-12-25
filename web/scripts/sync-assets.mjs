import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcAssets = path.resolve(webDir, "../assets");
const dstAssets = path.resolve(webDir, "public/assets");

const FILES = [
  "models/world.glb",
  "models/sunspire.glb",
  "models/cloudbreak.glb",
  "models/frostpeak.glb",
  "models/lantern.glb",
  "models/stormfront.glb",
  "models/windworks.glb",
  "models/props.glb",
  "textures/particles/soft.png",
  "textures/materials/ceramic/base_color.jpg",
  "textures/materials/ceramic/normal.jpg",
  "textures/materials/ceramic/roughness.jpg",
  "textures/materials/metal/base_color.jpg",
  "textures/materials/metal/normal.jpg",
  "textures/materials/metal/metallic_roughness.png",
];

let total = 0;
for (const rel of FILES) {
  const from = path.join(srcAssets, rel);
  const to = path.join(dstAssets, rel);
  if (!fs.existsSync(from)) {
    throw new Error(`Missing source asset: ${from}`);
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  total += fs.statSync(to).size;
}
console.log(`Synced ${FILES.length} assets (${(total / (1024 * 1024)).toFixed(2)} MB) -> web/public/assets`);
