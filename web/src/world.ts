import RAPIER from "@dimforge/rapier3d-compat";
import { Mesh, MeshStandardMaterial, Object3D, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { scene } from "./environment";

export type LoadedWorld = {
  id: string;
  root: Object3D;
  desc: RAPIER.ColliderDesc;
};

const texLoader = new TextureLoader();
const gltfLoader = new GLTFLoader();

function loadTiled(url: string, rx: number, ry: number, srgb: boolean): Texture {
  const t = texLoader.load(url);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  t.repeat.set(rx, ry);
  if (srgb) {
    t.colorSpace = SRGBColorSpace;
  }
  return t;
}

const matCache = new Map<string, MeshStandardMaterial>();

function buildClayMaterial(tag: { preset?: string; parameters?: Record<string, unknown>; repeat?: number[] }): MeshStandardMaterial {
  const key = JSON.stringify(tag);
  const existing = matCache.get(key);
  if (existing) return existing;

  const p = tag.parameters ?? {};
  const rx = tag.repeat?.[0] ?? 1;
  const ry = tag.repeat?.[1] ?? rx;
  const isMetal = tag.preset === "metal";
  const color = typeof p.color === "number" ? p.color : 0xf7ecd4;
  const roughness = typeof p.roughness === "number" ? p.roughness : 0.34;
  const metalness = typeof p.metalness === "number" ? p.metalness : typeof p.metallic === "number" ? p.metallic : isMetal ? 0.3 : 0.0;

  const mat = isMetal
    ? new MeshStandardMaterial({
        map: loadTiled("/assets/textures/materials/metal/base_color.jpg", rx, ry, true),
        normalMap: loadTiled("/assets/textures/materials/metal/normal.jpg", rx, ry, false),
        color,
        roughness,
        metalness,
      })
    : new MeshStandardMaterial({
        map: loadTiled("/assets/textures/materials/ceramic/base_color.jpg", rx, ry, true),
        normalMap: loadTiled("/assets/textures/materials/ceramic/normal.jpg", rx, ry, false),
        roughnessMap: loadTiled("/assets/textures/materials/ceramic/roughness.jpg", rx, ry, false),
        color,
        roughness,
        metalness,
      });

  matCache.set(key, mat);
  return mat;
}

function applyMaterials(root: Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const tag = o.userData?.clayMaterial ?? o.parent?.userData?.clayMaterial;
    if (tag) {
      o.material = buildClayMaterial(tag);
    }
  });
}

function loadGltf(url: string): Promise<Object3D> {
  return new Promise((resolve, reject) => {
    gltfLoader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
  });
}

export let propsScene: Object3D;
const loadedWorlds = new Map<string, LoadedWorld>();
let activeCollider: RAPIER.Collider | null = null;
let activeId = "";

const WORLD_URLS: Record<string, string> = {
  skyrail: "/assets/models/world.glb",
  sunspire: "/assets/models/sunspire.glb",
  cloudbreak: "/assets/models/cloudbreak.glb",
};

export async function preloadAssets(onProgress?: (label: string) => void): Promise<void> {
  onProgress?.("Loading props...");
  propsScene = await loadGltf("/assets/models/props.glb");
  propsScene.updateMatrixWorld(true);

  onProgress?.("Loading tracks...");
  const entries = Object.entries(WORLD_URLS);
  const results = await Promise.all(
    entries.map(async ([id, url]) => {
      const root = await loadGltf(url);
      root.name = `world_${id}`;
      root.updateMatrixWorld(true);
      applyMaterials(root);

      const verts: number[] = [];
      const inds: number[] = [];
      const pt = new Vector3();
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        if (o.name.startsWith("col_")) {
          o.visible = false;
        } else {
          o.castShadow = true;
          o.receiveShadow = true;
          return;
        }
        const pos = o.geometry.attributes.position;
        if (!pos) return;
        const base = verts.length / 3;
        for (let i = 0; i < pos.count; i += 1) {
          pt.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld);
          verts.push(pt.x, pt.y, pt.z);
        }
        const idx = o.geometry.index;
        if (idx) {
          for (let i = 0; i < idx.count; i += 1) inds.push(base + idx.getX(i));
        } else {
          for (let i = 0; i < pos.count; i += 1) inds.push(base + i);
        }
      });

      const desc = RAPIER.ColliderDesc.trimesh(new Float32Array(verts), new Uint32Array(inds))
        .setFriction(0.65)
        .setRestitution(0.02);

      root.visible = false;
      scene.add(root);
      return { id, root, desc };
    }),
  );
  for (const r of results) {
    loadedWorlds.set(r.id, r);
  }
}

export function activateCourseWorld(physicsWorld: RAPIER.World, id: string): void {
  if (id === activeId && activeCollider) return;
  if (activeCollider) {
    physicsWorld.removeCollider(activeCollider, false);
    activeCollider = null;
  }
  for (const w of loadedWorlds.values()) {
    w.root.visible = false;
  }
  const next = loadedWorlds.get(id) ?? loadedWorlds.get("skyrail")!;
  next.root.visible = true;
  activeCollider = physicsWorld.createCollider(next.desc);
  activeId = next.id;
}
