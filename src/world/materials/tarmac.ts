import { MeshStandardMaterial, MeshStandardMaterialParameters } from "three";
import { assets } from "clay";
import { albedo, tiled } from "./tiling";

export function tarmac(parameters: MeshStandardMaterialParameters = {}, repeatX = 1, repeatY = repeatX): MeshStandardMaterial {
    return new MeshStandardMaterial({
        map: albedo(assets.texture("assets/textures/materials/tarmac/base_color.jpg"), repeatX, repeatY),
        normalMap: tiled(assets.texture("assets/textures/materials/tarmac/normal.jpg"), repeatX, repeatY),
        roughnessMap: tiled(assets.texture("assets/textures/materials/tarmac/roughness.jpg"), repeatX, repeatY),
        color: 0x454547,
        ...parameters,
    });
}
