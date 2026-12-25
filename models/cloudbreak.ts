import { Object3D } from "three";
import { buildCloudbreakGeometry } from "../src/track/geometry";
import { bakeCourse } from "./trackBake";

export default async function bake(): Promise<Object3D> {
    return bakeCourse(buildCloudbreakGeometry().geo);
}
