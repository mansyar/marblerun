import { Object3D } from "three";
import { buildStormfrontGeometry } from "../src/track/geometry";
import { bakeCourse } from "./trackBake";

export default async function bake(): Promise<Object3D> {
    return bakeCourse(buildStormfrontGeometry().geo);
}
