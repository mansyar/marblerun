import { MeshStandardMaterial, MeshStandardMaterialParameters } from "three";
import { assets } from "clay";
import { albedo, tiled } from "./tiling";

export function sand(parameters: MeshStandardMaterialParameters = {}, repeatX = 1, repeatY = repeatX): MeshStandardMaterial {
    return new MeshStandardMaterial({
        map: albedo(assets.texture("assets/textures/materials/sand/base_color.jpg"), repeatX, repeatY),
        normalMap: tiled(assets.texture("assets/textures/materials/sand/normal.jpg"), repeatX, repeatY),
        roughnessMap: tiled(assets.texture("assets/textures/materials/sand/roughness.jpg"), repeatX, repeatY),
        color: 0xdac696,
        ...parameters,
    });
}
