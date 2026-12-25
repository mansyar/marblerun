import { AmbientLight, BoxGeometry, Mesh, PerspectiveCamera } from "three";
import { renderer, scene } from "clay";
import { plastic } from "../src/world/materials/plastic";

const camera = new PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.z = 5;
scene.add(camera);
renderer.camera = camera;

scene.add(new AmbientLight(0xffffff, 2));
const panel = new Mesh(new BoxGeometry(3, 1, 0.2), plastic({ color: 0x4488aa }));
scene.add(panel);
