import { MeshStandardMaterial, MeshStandardMaterialParameters } from "three";
import { assets } from "clay";
import { albedo, tiled } from "./tiling";

export function rust(parameters: MeshStandardMaterialParameters = {}, repeatX = 1, repeatY = repeatX): MeshStandardMaterial {
    const metallicRoughness = tiled(assets.texture("assets/textures/materials/rust/metallic_roughness.png"), repeatX, repeatY);
    return new MeshStandardMaterial({
        map: albedo(assets.texture("assets/textures/materials/rust/base_color.jpg"), repeatX, repeatY),
        normalMap: tiled(assets.texture("assets/textures/materials/rust/normal.jpg"), repeatX, repeatY),
        roughnessMap: metallicRoughness,
        metalnessMap: metallicRoughness,
        metalness: 1,
        ...parameters,
    });
}
