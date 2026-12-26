import RAPIER from "@dimforge/rapier3d-compat";
import { Mesh, MeshStandardMaterial, Object3D, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { isMobileRenderer, renderer, scene } from "./environment";

export type LoadedWorld = {
  id: string;
  root: Object3D;
  desc: RAPIER.ColliderDesc;
};

const texLoader = new TextureLoader();
const gltfLoader = new GLTFLoader();
const texCache = new Map<string, Texture>();
const MAX_ANISO = Math.min(isMobileRenderer ? 2 : 4, renderer.capabilities.getMaxAnisotropy());

export function loadTiledTexture(url: string, rx: number, ry: number, srgb: boolean): Texture {
  const key = `${url}|${rx}|${ry}|${srgb ? 1 : 0}`;
  const cached = texCache.get(key);
  if (cached) return cached;
  const t = texLoader.load(url);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.anisotropy = MAX_ANISO;
  t.repeat.set(rx, ry);
  if (srgb) {
    t.colorSpace = SRGBColorSpace;
  }
  texCache.set(key, t);
  return t;
}

export function loadSharedTexture(url: string, srgb: boolean = false): Texture {
  const key = `raw|${url}|${srgb ? 1 : 0}`;
  const cached = texCache.get(key);
  if (cached) return cached;
  const t = texLoader.load(url);
  if (srgb) {
    t.colorSpace = SRGBColorSpace;
  }
  texCache.set(key, t);
  return t;
}

function loadTiled(url: string, rx: number, ry: number, srgb: boolean): Texture {
  return loadTiledTexture(url, rx, ry, srgb);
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

  let mat: MeshStandardMaterial;
  if (isMetal) {
    const mr = loadTiled("/assets/textures/materials/metal/metallic_roughness.png", rx, ry, false);
    mat = new MeshStandardMaterial({
      map: loadTiled("/assets/textures/materials/metal/base_color.jpg", rx, ry, true),
      normalMap: loadTiled("/assets/textures/materials/metal/normal.jpg", rx, ry, false),
      roughnessMap: mr,
      metalnessMap: mr,
      color,
      roughness,
      metalness,
    });
  } else {
    mat = new MeshStandardMaterial({
      map: loadTiled("/assets/textures/materials/ceramic/base_color.jpg", rx, ry, true),
      normalMap: loadTiled("/assets/textures/materials/ceramic/normal.jpg", rx, ry, false),
      roughnessMap: loadTiled("/assets/textures/materials/ceramic/roughness.jpg", rx, ry, false),
      color,
      roughness,
      metalness,
    });
  }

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
const loadingWorlds = new Map<string, Promise<LoadedWorld>>();
let activeCollider: RAPIER.Collider | null = null;
let activeId = "";

function versionedGlbUrl(file: string): string {
  const ver = typeof __GLB_VERSIONS__ === "object" && __GLB_VERSIONS__ ? __GLB_VERSIONS__[file] : "";
  return ver ? `/assets/models/${file}?v=${ver}` : `/assets/models/${file}`;
}

const WORLD_URLS: Record<string, string> = {
  skyrail: versionedGlbUrl("world.glb"),
  sunspire: versionedGlbUrl("sunspire.glb"),
  cloudbreak: versionedGlbUrl("cloudbreak.glb"),
  frostpeak: versionedGlbUrl("frostpeak.glb"),
  lantern: versionedGlbUrl("lantern.glb"),
  stormfront: versionedGlbUrl("stormfront.glb"),
  windworks: versionedGlbUrl("windworks.glb"),
};

function loadWorld(id: string): Promise<LoadedWorld> {
  const cached = loadedWorlds.get(id);
  if (cached) return Promise.resolve(cached);
  const inflight = loadingWorlds.get(id);
  if (inflight) return inflight;

  const url = WORLD_URLS[id] ?? WORLD_URLS.skyrail;
  const promise = loadGltf(url).then((root) => {
    root.name = `world_${id}`;
    root.updateMatrixWorld(true);
    applyMaterials(root);

    const verts: number[] = [];
    const inds: number[] = [];
    const pt = new Vector3();
    const colMeshes: Mesh[] = [];
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      if (o.name.startsWith("col_")) {
        colMeshes.push(o);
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

    // Free hidden collision geometries once extracted into the Rapier trimesh descriptor.
    for (const cm of colMeshes) {
      cm.removeFromParent();
      cm.geometry.dispose();
    }

    const desc = RAPIER.ColliderDesc.trimesh(new Float32Array(verts), new Uint32Array(inds))
      .setFriction(0.65)
      .setRestitution(0.02);

    root.visible = false;
    scene.add(root);
    const loaded = { id, root, desc };
    loadedWorlds.set(id, loaded);
    loadingWorlds.delete(id);
    return loaded;
  }).catch((err) => {
    loadingWorlds.delete(id);
    throw err;
  });

  loadingWorlds.set(id, promise);
  return promise;
}

export async function preloadAssets(onProgress?: (label: string) => void): Promise<void> {
  onProgress?.("Loading Skyrail...");
  const [props] = await Promise.all([
    loadGltf(versionedGlbUrl("props.glb")),
    loadWorld("skyrail"),
  ]);
  propsScene = props;
  propsScene.updateMatrixWorld(true);
}

export function isWorldLoaded(id: string): boolean {
  return loadedWorlds.has(id);
}

/** Ensures a course world GLB + trimesh collider are loaded before activating it. */
export function ensureWorldLoaded(id: string): Promise<LoadedWorld> {
  return loadWorld(id);
}

/** Quietly warms the remaining courses in the background after initial boot. */
export function prefetchOtherWorlds(): void {
  const run = () => {
    for (const id of Object.keys(WORLD_URLS)) {
      if (!loadedWorlds.has(id) && !loadingWorlds.has(id)) {
        loadWorld(id).catch(() => {});
      }
    }
  };
  const win = window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void };
  if (win.requestIdleCallback) {
    win.requestIdleCallback(run, { timeout: 3000 });
  } else {
    setTimeout(run, 1800);
  }
}

export function hideAllCourseWorlds(physicsWorld: RAPIER.World): void {
  if (activeCollider) {
    physicsWorld.removeCollider(activeCollider, false);
    activeCollider = null;
  }
  for (const w of loadedWorlds.values()) {
    w.root.visible = false;
  }
  activeId = "";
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
