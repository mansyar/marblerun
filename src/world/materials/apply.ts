import { Material, Mesh, MeshStandardMaterialParameters, Object3D } from "three";

type ClayMaterialTag = {
    preset: string;
    parameters: {
        color?: number;
        roughness?: number;
        metalness?: number;
        opacity?: number;
        transparent?: boolean;
        emissive?: number;
        emissiveIntensity?: number;
    };
    repeat: number[];
};

declare module "three" {
    interface UserData {
        clayMaterial?: ClayMaterialTag;
    }
}

export function applyMaterials(root: Object3D, presets: { [name: string]: (parameters: MeshStandardMaterialParameters, repeatX: number, repeatY: number) => Material }): void {
    const materials = new Map<string, Material>();
    const warned = new Set<string>();
    const available = Object.keys(presets).join(", ");
    root.traverse((object: Object3D): void => {
        if (!(object instanceof Mesh)) { return; }
        const parent = object.parent;
        const tag = object.userData.clayMaterial ?? (parent === null ? undefined : parent.userData.clayMaterial);
        if (tag === undefined) { return; }
        const preset = presets[tag.preset];
        if (preset === undefined) {
            if (!warned.has(tag.preset)) {
                console.warn(`applyMaterials: preset '${tag.preset}' was not passed; available: ${available}`);
                warned.add(tag.preset);
            }
            return;
        }
        const key = JSON.stringify(tag);
        let material = materials.get(key);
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
            material = preset(parameters, tag.repeat[0], tag.repeat[1]);
            materials.set(key, material);
        }
        object.material = material;
    });
}
