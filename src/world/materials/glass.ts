import { MeshPhysicalMaterial, MeshPhysicalMaterialParameters } from "three";

export function glass(parameters: MeshPhysicalMaterialParameters = {}): MeshPhysicalMaterial {
    return new MeshPhysicalMaterial({ transmission: 1, roughness: 0.05, ior: 1.5, thickness: 0.1, ...parameters });
}
