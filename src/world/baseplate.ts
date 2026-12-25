import { BoxGeometry, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from "three";
import { assets, scene } from "clay";
import { ColliderDesc, RigidBodyDesc, world } from "clay/physics";

const grid = assets.texture("assets/textures/grid.png");
grid.colorSpace = SRGBColorSpace;
grid.wrapS = RepeatWrapping;
grid.wrapT = RepeatWrapping;
grid.repeat.set(128, 128);
grid.anisotropy = 8;

export const baseplate = new Mesh(new BoxGeometry(256, 2, 256), new MeshStandardMaterial({ map: grid, roughness: 0.9 }));
baseplate.position.y = -1;
baseplate.receiveShadow = true;
scene.add(baseplate);

const ground = world.createRigidBody(RigidBodyDesc.fixed().setTranslation(0, -1, 0));
world.createCollider(ColliderDesc.cuboid(128, 1, 128).setRestitution(0), ground);
