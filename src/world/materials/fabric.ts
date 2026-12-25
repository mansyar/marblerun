import { MeshStandardMaterial, MeshStandardMaterialParameters } from "three";
import { assets } from "clay";
import { albedo, tiled } from "./tiling";

export function fabric(parameters: MeshStandardMaterialParameters = {}, repeatX = 1, repeatY = repeatX): MeshStandardMaterial {
    return new MeshStandardMaterial({
        map: albedo(assets.texture("assets/textures/materials/fabric/base_color.jpg"), repeatX, repeatY),
        normalMap: tiled(assets.texture("assets/textures/materials/fabric/normal.jpg"), repeatX, repeatY),
        roughnessMap: tiled(assets.texture("assets/textures/materials/fabric/roughness.jpg"), repeatX, repeatY),
        color: 0xa1927f,
        ...parameters,
    });
}
