import { RepeatWrapping, SRGBColorSpace, Texture } from "three";

export function tiled(source: Texture, repeatX: number, repeatY: number): Texture {
    const texture = source.clone();
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.anisotropy = 8;
    texture.repeat.set(repeatX, repeatY);
    return texture;
}

export function albedo(source: Texture, repeatX: number, repeatY: number): Texture {
    source.colorSpace = SRGBColorSpace;
    return tiled(source, repeatX, repeatY);
}
