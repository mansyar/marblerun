import { MeshStandardMaterial, MeshStandardMaterialParameters } from "three";
import { assets } from "clay";
import { albedo, tiled } from "./tiling";

export function concrete(parameters: MeshStandardMaterialParameters = {}, repeatX = 1, repeatY = repeatX): MeshStandardMaterial {
    return new MeshStandardMaterial({
        map: albedo(assets.texture("assets/textures/materials/concrete/base_color.jpg"), repeatX, repeatY),
        normalMap: tiled(assets.texture("assets/textures/materials/concrete/normal.jpg"), repeatX, repeatY),
        roughnessMap: tiled(assets.texture("assets/textures/materials/concrete/roughness.jpg"), repeatX, repeatY),
        color: 0xb4b2ab,
        ...parameters,
    });
}
