import { MeshStandardMaterial, MeshStandardMaterialParameters } from "three";
import { assets } from "clay";
import { albedo, tiled } from "./tiling";

export function gravel(parameters: MeshStandardMaterialParameters = {}, repeatX = 1, repeatY = repeatX): MeshStandardMaterial {
    return new MeshStandardMaterial({
        map: albedo(assets.texture("assets/textures/materials/gravel/base_color.jpg"), repeatX, repeatY),
        normalMap: tiled(assets.texture("assets/textures/materials/gravel/normal.jpg"), repeatX, repeatY),
        roughnessMap: tiled(assets.texture("assets/textures/materials/gravel/roughness.jpg"), repeatX, repeatY),
        color: 0xaea69a,
        ...parameters,
    });
}
