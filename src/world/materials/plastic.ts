import { MeshStandardMaterial, MeshStandardMaterialParameters } from "three";

export function plastic(parameters: MeshStandardMaterialParameters = {}): MeshStandardMaterial {
    return new MeshStandardMaterial({ color: 0xa3a2a5, roughness: 0.4, ...parameters });
}
