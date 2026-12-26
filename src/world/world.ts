import { Mesh, Object3D, Vector3 } from "three";
import { assets, scene } from "clay";
import { Collider, ColliderDesc, TriMeshFlags, world } from "clay/physics";
import { applyWorldMaterials } from "./materials";

type LoadedWorld = {
    id: string;
    root: Object3D;
    desc: ColliderDesc;
    meshes: number;
    verts: number;
    tris: number;
};

const loaded = new Map<string, LoadedWorld>();

function loadGltfScene(id: string): Object3D {
    switch (id) {
        case "sunspire":
            return assets.gltf("assets/models/sunspire.glb").scene;
        case "cloudbreak":
            return assets.gltf("assets/models/cloudbreak.glb").scene;
        case "frostpeak":
            return assets.gltf("assets/models/frostpeak.glb").scene;
        case "lantern":
            return assets.gltf("assets/models/lantern.glb").scene;
        case "stormfront":
            return assets.gltf("assets/models/stormfront.glb").scene;
        case "windworks":
            return assets.gltf("assets/models/windworks.glb").scene;
        default:
            return assets.gltf("assets/models/world.glb").scene;
    }
}

function loadWorld(id: string): LoadedWorld {
    const cached = loaded.get(id);
    if (cached !== undefined) {
        return cached;
    }
    const root = loadGltfScene(id);
    root.name = `world_${id}`;
    root.updateMatrixWorld(true);
    applyWorldMaterials(root);

    const vertices: number[] = [];
    const indices: number[] = [];
    const point = new Vector3();
    let meshes = 0;
    root.traverse((object: Object3D): void => {
        if (!(object instanceof Mesh)) {
            return;
        }
        if (object.name.startsWith("col_")) {
            object.visible = false;
        } else {
            object.castShadow = true;
            object.receiveShadow = true;
            return;
        }
        const position = object.geometry.attributes.position;
        if (position === undefined) {
            return;
        }
        const base = vertices.length / 3;
        for (let i = 0; i < position.count; i += 1) {
            point.set(position.getX(i), position.getY(i), position.getZ(i)).applyMatrix4(object.matrixWorld);
            vertices.push(point.x, point.y, point.z);
        }
        const index = object.geometry.index;
        if (index !== null) {
            for (let i = 0; i < index.count; i += 1) {
                indices.push(base + index.getX(i));
            }
        } else {
            for (let i = 0; i < position.count; i += 1) {
                indices.push(base + i);
            }
        }
        meshes += 1;
    });

    const desc = ColliderDesc.trimesh(new Float32Array(vertices), new Uint32Array(indices), TriMeshFlags.FIX_INTERNAL_EDGES)
        .setFriction(0.65)
        .setRestitution(0.02);

    scene.add(root);
    root.visible = false;
    const entry: LoadedWorld = { id, root, desc, meshes, verts: vertices.length / 3, tris: indices.length / 3 };
    loaded.set(id, entry);
    return entry;
}

let activeId = "";
let activeCollider: Collider | undefined = undefined;

/** Removes active course world collider and hides all baked worlds (used by Endless/Daily). */
export function hideAllCourseWorlds(): void {
    if (activeCollider !== undefined) {
        world.removeCollider(activeCollider, false);
        activeCollider = undefined;
    }
    for (const entry of loaded.values()) {
        entry.root.visible = false;
    }
    activeId = "";
}

/** Activates the baked visual mesh and Rapier trimesh collider for the chosen course. */
export function activateCourseWorld(id: string): void {
    if (id === activeId && activeCollider !== undefined) {
        return;
    }
    if (activeCollider !== undefined) {
        world.removeCollider(activeCollider, false);
        activeCollider = undefined;
    }
    for (const entry of loaded.values()) {
        entry.root.visible = false;
    }
    const next = loadWorld(id);
    next.root.visible = true;
    activeCollider = world.createCollider(next.desc);
    activeId = next.id;
}

// Start with Skyrail loaded immediately.
activateCourseWorld("skyrail");

export function logWorldStats(): void {
    const entry = loaded.get(activeId);
    if (entry !== undefined) {
        console.log(`world(${entry.id}): ${entry.meshes} collider meshes, ${entry.verts} vertices, ${entry.tris} triangles`);
    }
}
