import { MeshStandardMaterial, MeshStandardMaterialParameters } from "three";
import { assets } from "clay";
import { albedo, tiled } from "./tiling";

export function metal(parameters: MeshStandardMaterialParameters = {}, repeatX = 1, repeatY = repeatX): MeshStandardMaterial {
    const metallicRoughness = tiled(assets.texture("assets/textures/materials/metal/metallic_roughness.png"), repeatX, repeatY);
    return new MeshStandardMaterial({
        map: albedo(assets.texture("assets/textures/materials/metal/base_color.jpg"), repeatX, repeatY),
        normalMap: tiled(assets.texture("assets/textures/materials/metal/normal.jpg"), repeatX, repeatY),
        roughnessMap: metallicRoughness,
        metalnessMap: metallicRoughness,
        color: 0xbdc3c9, metalness: 1,
        ...parameters,
    });
}
