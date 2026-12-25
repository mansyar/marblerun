import { Material, Mesh, MeshStandardMaterialParameters, Object3D } from "three";
import "./materials/apply";
import { ceramic } from "./materials/ceramic";
import { metal } from "./materials/metal";
import { plastic } from "./materials/plastic";
import { marble } from "./materials/marble";
import { wood } from "./materials/wood";
import { grass } from "./materials/grass";
import { rock } from "./materials/rock";
import { snow } from "./materials/snow";
import { sandstone } from "./materials/sandstone";
import { granite } from "./materials/granite";
import { brick } from "./materials/brick";
import { planks } from "./materials/planks";
import { sand } from "./materials/sand";

function build(preset: string, parameters: MeshStandardMaterialParameters, rx: number, ry: number): Material | undefined {
    switch (preset) {
        case "ceramic":
            return ceramic(parameters, rx, ry);
        case "metal":
            return metal(parameters, rx, ry);
        case "plastic":
            return plastic(parameters);
        case "marble":
            return marble(parameters, rx, ry);
        case "wood":
            return wood(parameters, rx, ry);
        case "grass":
            return grass(parameters, rx, ry);
        case "rock":
            return rock(parameters, rx, ry);
        case "snow":
            return snow(parameters, rx, ry);
        case "sandstone":
            return sandstone(parameters, rx, ry);
        case "granite":
            return granite(parameters, rx, ry);
        case "brick":
            return brick(parameters, rx, ry);
        case "planks":
            return planks(parameters, rx, ry);
        case "sand":
            return sand(parameters, rx, ry);
        default:
            return undefined;
    }
}

/** Replaces placeholder materials on a loaded model using its `userData.clayMaterial` tags. */
export function applyWorldMaterials(root: Object3D): void {
    const cache = new Map<string, Material>();
    root.traverse((object: Object3D): void => {
        if (!(object instanceof Mesh)) {
            return;
        }
        const parent = object.parent;
        const tag = object.userData.clayMaterial ?? (parent === null ? undefined : parent.userData.clayMaterial);
        if (tag === undefined) {
            return;
        }
        const key = JSON.stringify(tag);
        let material = cache.get(key);
        if (material === undefined) {
            const values = tag.parameters;
            const parameters: MeshStandardMaterialParameters = {};
            if (values.color !== undefined) { parameters.color = values.color; }
            if (values.roughness !== undefined) { parameters.roughness = values.roughness; }
            if (values.metalness !== undefined) { parameters.metalness = values.metalness; }
            if (values.opacity !== undefined) { parameters.opacity = values.opacity; }
            if (values.transparent !== undefined) { parameters.transparent = values.transparent; }
            if (values.emissive !== undefined) { parameters.emissive = values.emissive; }
            if (values.emissiveIntensity !== undefined) { parameters.emissiveIntensity = values.emissiveIntensity; }
            const rx = tag.repeat[0] ?? 1;
            const ry = tag.repeat[1] ?? rx;
            const made = build(tag.preset, parameters, rx, ry);
            if (made === undefined) {
                console.warn(`applyWorldMaterials: unknown preset ${tag.preset}`);
                return;
            }
            cache.set(key, made);
            material = made;
        }
        object.material = material;
    });
}
