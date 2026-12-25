import { MeshStandardMaterial, MeshStandardMaterialParameters } from "three";
import { assets } from "clay";
import { albedo, tiled } from "./tiling";

export function granite(parameters: MeshStandardMaterialParameters = {}, repeatX = 1, repeatY = repeatX): MeshStandardMaterial {
    return new MeshStandardMaterial({
        map: albedo(assets.texture("assets/textures/materials/granite/base_color.jpg"), repeatX, repeatY),
        roughnessMap: tiled(assets.texture("assets/textures/materials/granite/roughness.jpg"), repeatX, repeatY),
        color: 0xacabab,
        ...parameters,
    });
}
