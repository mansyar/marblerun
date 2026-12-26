import {
    BoxGeometry,
    Color,
    Group,
    Material,
    Mesh,
    MeshBasicMaterial,
    MeshPhysicalMaterial,
    MeshStandardMaterial,
    Object3D,
    PlaneGeometry,
    Quaternion,
    ShaderMaterial,
    Texture,
    Vector2,
    Vector3,
} from "three";
import { ColorSequence, NormalId, NumberRange, NumberSequence, ParticleEmitter, ParticleOrientation, assets, scene } from "clay";
import { ColliderDesc, RigidBody, RigidBodyDesc, world } from "clay/physics";
import { MARBLE_RADIUS } from "../settings";
import { currentCourse, sampleAt, trackPoint } from "../track/course";
import { tiled } from "../world/materials/tiling";
import { marbleRoot } from "./marble";

// ---------------------------------------------------------------------------
// Materials (reusing cached ceramic & metal PBR maps — zero extra downloads)
// ---------------------------------------------------------------------------

const ceramicNorm = tiled(assets.texture("assets/textures/materials/ceramic/normal.jpg"), 1, 1);
const metalNorm = tiled(assets.texture("assets/textures/materials/metal/normal.jpg"), 1, 1);
const metalMr = tiled(assets.texture("assets/textures/materials/metal/metallic_roughness.png"), 1, 1);

const goldMat = new MeshStandardMaterial({ color: 0xffc538, metalness: 0.25, roughness: 0.24, emissive: 0xffa000, emissiveIntensity: 2.6 });
const chevronMat = new MeshStandardMaterial({ color: 0x0c3140, metalness: 0.2, roughness: 0.3, emissive: 0x35e6ff, emissiveIntensity: 2.0 });
const brassMat = new MeshStandardMaterial({
    color: 0xe0a94b,
    metalness: 0.52,
    roughness: 0.36,
    emissive: 0x3a2508,
    emissiveIntensity: 0.22,
    normalMap: metalNorm,
    normalScale: new Vector2(0.55, 0.55),
    roughnessMap: metalMr,
    metalnessMap: metalMr,
});
const coralMat = new MeshStandardMaterial({
    color: 0xf2683f,
    metalness: 0.05,
    roughness: 0.32,
    emissive: 0x9c2a0c,
    emissiveIntensity: 0.24,
    normalMap: ceramicNorm,
    normalScale: new Vector2(0.28, 0.28),
});
const tealMat = new MeshStandardMaterial({
    color: 0x2bb3c4,
    metalness: 0.05,
    roughness: 0.32,
    emissive: 0x0a4a55,
    emissiveIntensity: 0.3,
    normalMap: ceramicNorm,
    normalScale: new Vector2(0.28, 0.28),
});
const charcoalMat = new MeshStandardMaterial({ color: 0x27303c, metalness: 0.1, roughness: 0.45 });
const whiteMat = new MeshStandardMaterial({ color: 0xfffaf0, metalness: 0.0, roughness: 0.4 });
const postMat = new MeshPhysicalMaterial({
    color: 0xfff1d6,
    roughness: 0.28,
    metalness: 0.0,
    emissive: 0xffe2b0,
    emissiveIntensity: 0.14,
    normalMap: ceramicNorm,
    normalScale: new Vector2(0.22, 0.22),
});
const springMat = new MeshStandardMaterial({ color: 0x2ee6b8, metalness: 0.1, roughness: 0.24, emissive: 0x16c99b, emissiveIntensity: 1.4 });
const iceStripMat = new MeshPhysicalMaterial({
    color: 0xbaf6ff,
    roughness: 0.08,
    metalness: 0.05,
    emissive: 0x45d4ff,
    emissiveIntensity: 0.38,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    normalMap: ceramicNorm,
    normalScale: new Vector2(0.42, 0.42),
});
const iceTileGeo = new PlaneGeometry(0.62, 1.36);
const platDeckMat = new MeshStandardMaterial({
    color: 0x40546f,
    roughness: 0.38,
    metalness: 0.5,
    emissive: 0x162436,
    emissiveIntensity: 0.35,
    normalMap: metalNorm,
    normalScale: new Vector2(0.65, 0.65),
    roughnessMap: metalMr,
    metalnessMap: metalMr,
});
const platRailMat = new MeshStandardMaterial({ color: 0x7ef2ff, roughness: 0.22, metalness: 0.1, emissive: 0x38d8ff, emissiveIntensity: 1.25 });
const crystalMat = new MeshPhysicalMaterial({
    color: 0xb8f3ff,
    roughness: 0.08,
    metalness: 0.1,
    emissive: 0x38c9e0,
    emissiveIntensity: 0.65,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
    normalMap: ceramicNorm,
    normalScale: new Vector2(0.55, 0.55),
});
const updraftMat = new MeshBasicMaterial({ color: 0x9ef8ff, transparent: true, opacity: 0.42, depthWrite: false });
const windStreakMat = new MeshBasicMaterial({ color: 0xdffbff, transparent: true, opacity: 0.36, depthWrite: false });
const windStreakGeo = new BoxGeometry(0.055, 0.045, 0.62);

// Soft radial contact shadow hugging the nearest track surface beneath the marble.
const shadowMat = new ShaderMaterial({
    uniforms: {
        uOpacity: { value: 0.5 },
    },
    vertexShader: `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: `
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
            float d = length(vUv - vec2(0.5));
            float a = smoothstep(0.5, 0.04, d) * uOpacity;
            if (a < 0.01) discard;
            gl_FragColor = vec4(0.03, 0.08, 0.2, a);
        }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
});
const shadowMesh = new Mesh(new PlaneGeometry(MARBLE_RADIUS * 2.9, MARBLE_RADIUS * 2.9), shadowMat);
shadowMesh.name = "marbleContactShadow";
shadowMesh.visible = false;
scene.add(shadowMesh);

const SHADOW_PLANE_NORMAL = new Vector3(0, 0, 1);
const SHADOW_HIT_NORMAL = new Vector3(0, 1, 0);

export function updateContactShadow(
    x: number,
    y: number,
    z: number,
    hitDist: number | undefined,
    visible: boolean,
    nx: number = 0,
    ny: number = 1,
    nz: number = 0,
): void {
    if (!visible || hitDist === undefined || hitDist < 0) {
        shadowMesh.visible = false;
        return;
    }
    const h = Math.max(0, hitDist - MARBLE_RADIUS);
    const fade = Math.max(0, 1 - h / 5.5);
    if (fade <= 0.02) {
        shadowMesh.visible = false;
        return;
    }
    SHADOW_HIT_NORMAL.set(nx, ny, nz);
    if (SHADOW_HIT_NORMAL.lengthSq() < 0.001) {
        SHADOW_HIT_NORMAL.set(0, 1, 0);
    } else {
        SHADOW_HIT_NORMAL.normalize();
        if (SHADOW_HIT_NORMAL.y < 0) {
            SHADOW_HIT_NORMAL.negate();
        }
    }
    shadowMesh.visible = true;
    shadowMesh.position.set(
        x + SHADOW_HIT_NORMAL.x * 0.018,
        y - hitDist + SHADOW_HIT_NORMAL.y * 0.018,
        z + SHADOW_HIT_NORMAL.z * 0.018,
    );
    shadowMesh.quaternion.setFromUnitVectors(SHADOW_PLANE_NORMAL, SHADOW_HIT_NORMAL);
    const scale = 1.0 + h * 0.16;
    shadowMesh.scale.set(scale, scale, 1);
    shadowMat.uniforms.uOpacity.value = 0.54 * fade;
}

// ---------------------------------------------------------------------------
// Baked props (star, chevron, gates)
// ---------------------------------------------------------------------------

const propsRoot = assets.gltf("assets/models/props.glb").scene;
propsRoot.updateMatrixWorld(true);

function findNode(name: string): Object3D {
    const holder: { node: Object3D | undefined } = { node: undefined };
    propsRoot.traverse((o: Object3D): void => {
        if (holder.node === undefined && o.name === name) {
            holder.node = o;
        }
    });
    const node = holder.node;
    if (node === undefined) {
        throw new Error(`props.glb is missing node ${name}`);
    }
    return node;
}

function baseMaterialFor(name: string): Material | undefined {
    if (name.startsWith("star") || name.startsWith("sgCap") || name.startsWith("finCap") || name.startsWith("bmRing") || name.startsWith("swTrim") || name.startsWith("brOuter")) {
        return goldMat;
    }
    if (name.startsWith("brInner")) {
        return chevronMat;
    }
    if (name.startsWith("sgPost") || name.startsWith("cpPost") || name.startsWith("finPost") || name.startsWith("swPost") || name.startsWith("bmKnob")) {
        return postMat;
    }
    if (
        name.startsWith("sgBase") ||
        name.startsWith("sgBeam") ||
        name.startsWith("cpBase") ||
        name.startsWith("cpBeam") ||
        name.startsWith("bmCap") ||
        name.startsWith("swBase") ||
        name.startsWith("swBeam") ||
        name.startsWith("swPaddle")
    ) {
        return coralMat;
    }
    if (name.startsWith("sgLamp")) {
        return tealMat;
    }
    if (name.startsWith("finBase") || name.startsWith("jpRing")) {
        return tealMat;
    }
    if (
        name.startsWith("finBeam") ||
        name.startsWith("bmBase") ||
        name.startsWith("jpBase") ||
        name.startsWith("swHub") ||
        name.startsWith("swRod") ||
        name.startsWith("smBase") ||
        name.startsWith("smCap") ||
        name.startsWith("smPost")
    ) {
        return brassMat;
    }
    if (name.startsWith("smPane")) {
        return crystalMat;
    }
    if (name.startsWith("upRing")) {
        return updraftMat;
    }
    if (name.startsWith("jpDisc")) {
        return springMat;
    }
    if (name.startsWith("finTileDark")) {
        return charcoalMat;
    }
    if (name.startsWith("finTileLight")) {
        return whiteMat;
    }
    return undefined;
}

function dressClone(node: Object3D, lampMat?: MeshStandardMaterial): void {
    node.traverse((o: Object3D): void => {
        if (!(o instanceof Mesh)) {
            return;
        }
        let mat: Material | undefined = undefined;
        if (o.name.startsWith("cpLamp") && lampMat !== undefined) {
            mat = lampMat;
        } else {
            mat = baseMaterialFor(o.name);
        }
        if (mat === undefined) {
            return;
        }
        o.material = mat;
        const glow = mat === goldMat || mat === chevronMat || mat === tealMat || mat === lampMat || mat === crystalMat || mat === updraftMat;
        o.castShadow = !glow;
        o.receiveShadow = !glow;
    });
}

const coursePropsRoot = new Group();
coursePropsRoot.name = "courseProps";
scene.add(coursePropsRoot);

function yawAt(arc: number): number {
    const sm = sampleAt(currentCourse(), arc);
    return Math.atan2(-sm.tz, sm.tx);
}

/** Places an object at arc length s, offset to the right and up, rotated to face along the course. */
function placeOnTrack(object: Object3D, arc: number, right: number, lift: number): void {
    const p = trackPoint(currentCourse(), arc, right, lift);
    object.position.copy(p);
    object.rotation.set(0, yawAt(arc), 0);
}

// --- Templates & dynamic course props ---------------------------------------

type StarVisual = { root: Group; spinner: Group; taken: boolean };
type CheckpointVisual = { lanternMat: MeshStandardMaterial; passed: boolean; flash: number };
type BumperVisual = { root: Group; pop: number };
type JumpPadVisual = { disc: Object3D | undefined; pop: number };
type BoostRingVisual = { root: Group; spinner: Group; pop: number; used: boolean };
type SweeperVisual = {
    pivot: Object3D | undefined;
    paddle: Object3D | undefined;
    speed: number;
    phase: number;
    maxAngleRad: number;
    angle: number;
    angVel: number;
    flash: number;
};

const starTemplate = findNode("star");
const chevronTemplate = findNode("chevron");
const startGateTemplate = findNode("startGate");
const checkpointTemplate = findNode("checkpointGate");
const finishArchTemplate = findNode("finishArch");
const bumperTemplate = findNode("bumper");
const jumpPadTemplate = findNode("jumpPad");
const boostRingTemplate = findNode("boostRing");
const sweeperTemplate = findNode("sweeper");
const smashWallTemplate = findNode("smashWall");
const updraftTemplate = findNode("updraft");

const starVisuals: StarVisual[] = [];
const chevrons: Group[] = [];
const checkpointVisuals: CheckpointVisual[] = [];
const bumperVisuals: BumperVisual[] = [];
const jumpPadVisuals: JumpPadVisual[] = [];
const boostRingVisuals: BoostRingVisual[] = [];
const sweeperVisuals: SweeperVisual[] = [];
type SmashWallVisual = { root: Group; broken: boolean };
type UpdraftVisual = { rings: Object3D[]; height: number; phase: number };
type WindRibbonVisual = {
    mesh: Mesh;
    baseX: number;
    baseY: number;
    baseZ: number;
    rx: number;
    rz: number;
    dir: 1 | -1;
    phase: number;
    speed: number;
};
const smashWallVisuals: SmashWallVisual[] = [];
const updraftVisuals: UpdraftVisual[] = [];
const windRibbonVisuals: WindRibbonVisual[] = [];
type PlatformVisual = {
    root: Group;
    body: RigidBody;
    baseX: number;
    baseY: number;
    baseZ: number;
    rx: number;
    rz: number;
    amp: number;
    speed: number;
    phase: number;
    axis: "lateral" | "vertical";
};
const platformVisuals: PlatformVisual[] = [];

/** Removes all active course props and kinematic platform bodies (used by Endless/Daily). */
export function clearCourseFeatures(): void {
    for (const pl of platformVisuals) {
        world.removeRigidBody(pl.body);
    }
    platformVisuals.length = 0;
    while (coursePropsRoot.children.length > 0) {
        const child = coursePropsRoot.children[coursePropsRoot.children.length - 1]!;
        coursePropsRoot.remove(child);
    }
    starVisuals.length = 0;
    chevrons.length = 0;
    checkpointVisuals.length = 0;
    bumperVisuals.length = 0;
    jumpPadVisuals.length = 0;
    boostRingVisuals.length = 0;
    sweeperVisuals.length = 0;
    smashWallVisuals.length = 0;
    updraftVisuals.length = 0;
    windRibbonVisuals.length = 0;
}

/** Clears and rebuilds every star, chevron, gate and obstacle for the active course. */
export function rebuildCourseFeatures(): void {
    clearCourseFeatures();

    const c = currentCourse();

    for (const st of c.stars) {
        const root = new Group();
        root.name = `star_${st.index}`;
        const spinner = new Group();
        const coin = starTemplate.clone(true);
        dressClone(coin);
        coin.rotation.x = -Math.PI / 2;
        spinner.add(coin);
        root.add(spinner);
        root.position.set(st.x, st.y, st.z);
        coursePropsRoot.add(root);
        starVisuals.push({ root, spinner, taken: false });
    }

    for (const pad of c.boosts) {
        let arc = pad.s0 + 0.22;
        while (arc < pad.s1 - 0.05) {
            const row = new Group();
            const left = chevronTemplate.clone(true);
            const right = chevronTemplate.clone(true);
            dressClone(left);
            dressClone(right);
            left.position.set(0, 0, -0.21);
            right.position.set(0, 0, 0.21);
            row.add(left);
            row.add(right);
            placeOnTrack(row, arc, 0, 0.035);
            coursePropsRoot.add(row);
            chevrons.push(row);
            arc += 0.5;
        }
    }

    const startGate = startGateTemplate.clone(true);
    dressClone(startGate);
    placeOnTrack(startGate, c.startS + 1.0, 0, 0);
    coursePropsRoot.add(startGate);

    for (const cp of c.checkpoints) {
        const lanternMat = new MeshStandardMaterial({ color: 0x37485c, metalness: 0.2, roughness: 0.35, emissive: 0x000000, emissiveIntensity: 0 });
        const arch = checkpointTemplate.clone(true);
        arch.name = `checkpointGate_${cp.index}`;
        dressClone(arch, lanternMat);
        placeOnTrack(arch, cp.s, 0, 0);
        coursePropsRoot.add(arch);
        checkpointVisuals.push({ lanternMat, passed: false, flash: 0 });
    }

    const finishArch = finishArchTemplate.clone(true);
    dressClone(finishArch);
    placeOnTrack(finishArch, c.finishS, 0, 0);
    coursePropsRoot.add(finishArch);

    for (const bm of c.bumpers) {
        const root = new Group();
        root.name = `bumper_${bm.index}`;
        const body = bumperTemplate.clone(true);
        dressClone(body);
        root.add(body);
        placeOnTrack(root, bm.s, bm.lateral, 0);
        coursePropsRoot.add(root);
        bumperVisuals.push({ root, pop: 0 });
    }

    for (const jp of c.jumpPads) {
        const root = new Group();
        root.name = `jumpPad_${jp.index}`;
        const pad = jumpPadTemplate.clone(true);
        dressClone(pad);
        const disc = pad.getObjectByName("jpDiscGroup");
        root.add(pad);
        placeOnTrack(root, jp.s, 0, 0.005);
        coursePropsRoot.add(root);
        jumpPadVisuals.push({ disc, pop: 0 });
    }

    for (const rg of c.boostRings) {
        const root = new Group();
        root.name = `boostRing_${rg.index}`;
        const spinner = new Group();
        const hoop = boostRingTemplate.clone(true);
        dressClone(hoop);
        spinner.add(hoop);
        root.add(spinner);
        placeOnTrack(root, rg.s, 0, rg.lift);
        coursePropsRoot.add(root);
        boostRingVisuals.push({ root, spinner, pop: 0, used: false });
    }

    for (const iz of c.iceZones) {
        let arc = iz.s0 + 0.25;
        while (arc < iz.s1 - 0.1) {
            const sm = sampleAt(c, arc);
            const tile = new Mesh(iceTileGeo, iceStripMat);
            tile.position.copy(trackPoint(c, arc, 0, 0.018));
            const flatLen = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
            tile.rotation.order = "YXZ";
            tile.rotation.set(-Math.PI / 2, Math.atan2(-sm.tz, sm.tx), 0);
            tile.rotateOnWorldAxis(new Vector3(-sm.tz / flatLen, 0, sm.tx / flatLen), Math.atan2(sm.ty, flatLen));
            tile.receiveShadow = true;
            coursePropsRoot.add(tile);
            arc += 0.56;
        }
    }

    for (const sw of c.sweepers) {
        const root = new Group();
        root.name = `sweeper_${sw.index}`;
        const gate = sweeperTemplate.clone(true);
        dressClone(gate);
        const pivot = gate.getObjectByName("swPivot");
        const paddle = gate.getObjectByName("swPaddle");
        root.add(gate);
        placeOnTrack(root, sw.s, 0, 0);
        coursePropsRoot.add(root);
        sweeperVisuals.push({
            pivot,
            paddle,
            speed: sw.speed,
            phase: sw.phase,
            maxAngleRad: (sw.maxAngleDeg * Math.PI) / 180,
            angle: 0,
            angVel: 0,
            flash: 0,
        });
    }

    for (const wall of c.smashWalls) {
        const root = new Group();
        root.name = `smashWall_${wall.index}`;
        const body = smashWallTemplate.clone(true);
        dressClone(body);
        root.add(body);
        placeOnTrack(root, wall.s, wall.lateral, 0);
        root.scale.set(1, wall.height / 1.15, wall.width);
        coursePropsRoot.add(root);
        smashWallVisuals.push({ root, broken: false });
    }

    for (const up of c.updrafts) {
        const root = new Group();
        root.name = `updraft_${up.index}`;
        const col = updraftTemplate.clone(true);
        dressClone(col);
        const rings: Object3D[] = [];
        for (let k = 0; k < 3; k += 1) {
            const r = col.getObjectByName(`upRing${k}`);
            if (r !== undefined) {
                rings.push(r);
            }
        }
        root.add(col);
        placeOnTrack(root, up.s, up.lateral, -0.35);
        root.scale.set(up.radius * 0.92, 1, up.radius * 0.92);
        coursePropsRoot.add(root);
        updraftVisuals.push({ rings, height: up.height, phase: up.index * 1.1 });
    }

    for (const cw of c.crosswinds) {
        const span = Math.max(1, cw.s1 - cw.s0);
        const count = Math.max(3, Math.min(10, Math.round(span * 0.7)));
        for (let k = 0; k < count; k += 1) {
            const s = cw.s0 + ((k + 0.5) / count) * span;
            const sm = sampleAt(c, s);
            const fl = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
            const rx = -sm.tz / fl;
            const rz = sm.tx / fl;
            const baseY = sm.y + 0.45;
            const mesh = new Mesh(windStreakGeo, windStreakMat);
            placeOnTrack(mesh, s, 0, 0.35 + (k % 3) * 0.24);
            coursePropsRoot.add(mesh);
            windRibbonVisuals.push({ mesh, baseX: sm.x, baseY, baseZ: sm.z, rx, rz, dir: cw.dir, phase: k * 0.63 + cw.index * 1.7, speed: 1.45 + (k % 3) * 0.22 });
        }
    }

    for (const pl of c.platforms) {
        const sm = sampleAt(c, pl.s);
        const flatLen = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
        const yaw = Math.atan2(-sm.tz, sm.tx);
        const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
        const rx = -sm.tz / flatLen;
        const rz = sm.tx / flatLen;

        const root = new Group();
        root.name = `platform_${pl.index}`;
        const deck = new Mesh(new BoxGeometry(pl.len, 0.16, pl.width), platDeckMat);
        deck.receiveShadow = true;
        deck.castShadow = true;
        const railL = new Mesh(new BoxGeometry(pl.len, 0.12, 0.08), platRailMat);
        railL.position.set(0, 0.12, pl.width * 0.5 - 0.04);
        const railR = railL.clone();
        railR.position.z = -(pl.width * 0.5 - 0.04);
        root.add(deck);
        root.add(railL);
        root.add(railR);
        root.position.set(pl.x, pl.y, pl.z);
        root.quaternion.copy(q);
        coursePropsRoot.add(root);

        const body = world.createRigidBody(
            RigidBodyDesc.kinematicPositionBased()
                .setTranslation(pl.x, pl.y, pl.z)
                .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
        );
        world.createCollider(
            ColliderDesc.cuboid(pl.len * 0.5, 0.08, pl.width * 0.5)
                .setFriction(0.75)
                .setRestitution(0.02),
            body,
        );
        platformVisuals.push({ root, body, baseX: pl.x, baseY: pl.y, baseZ: pl.z, rx, rz, amp: pl.amp, speed: pl.speed, phase: pl.phase, axis: pl.axis });
    }
}

export function isStarTaken(index: number): boolean {
    const v = starVisuals[index];
    return v === undefined ? true : v.taken;
}

export function collectStar(index: number): void {
    const v = starVisuals[index];
    if (v === undefined) {
        return;
    }
    v.taken = true;
    v.root.visible = false;
    burstAt(starBurst, v.root.position.x, v.root.position.y, v.root.position.z, 26);
}

// ---------------------------------------------------------------------------
// Particles
// ---------------------------------------------------------------------------

const soft = assets.texture("assets/textures/particles/soft.png");

type BurstSpec = {
    from: Color;
    to: Color;
    speedMin: number;
    speedMax: number;
    lifeMin: number;
    lifeMax: number;
    size0: number;
    size1: number;
    gravityY: number;
    spreadDeg: number;
    brightness: number;
    drag: number;
};

function makeBurst(spec: BurstSpec): ParticleEmitter {
    const e = new ParticleEmitter();
    e.name = "burst";
    e.texture = soft as Texture;
    e.enabled = false;
    e.rate = 0;
    e.lifetime = new NumberRange(spec.lifeMin, spec.lifeMax);
    e.speed = new NumberRange(spec.speedMin, spec.speedMax);
    e.size = new NumberSequence(spec.size0, spec.size1);
    e.color = new ColorSequence(spec.from, spec.to);
    e.transparency = new NumberSequence(0, 1);
    e.spreadAngle = new Vector2(spec.spreadDeg, spec.spreadDeg);
    e.emissionDirection = NormalId.Top;
    e.orientation = ParticleOrientation.FacingCamera;
    e.shape = "Sphere";
    e.shapeStyle = "Volume";
    e.shapeInOut = "Outward";
    e.shapePartial = 0.12;
    e.acceleration = new Vector3(0, spec.gravityY, 0);
    e.drag = spec.drag;
    e.lightEmission = 0.85;
    e.brightness = spec.brightness;
    e.velocityInheritance = 0;
    scene.add(e);
    return e;
}

const starBurst = makeBurst({
    from: new Color(0xffe27a),
    to: new Color(0xffffff),
    speedMin: 2.2,
    speedMax: 5.4,
    lifeMin: 0.35,
    lifeMax: 0.75,
    size0: 0.3,
    size1: 0,
    gravityY: -2.5,
    spreadDeg: 180,
    brightness: 2.4,
    drag: 2.2,
});
const boostBurst = makeBurst({
    from: new Color(0x6ff2ff),
    to: new Color(0x2f7dff),
    speedMin: 3.0,
    speedMax: 6.5,
    lifeMin: 0.25,
    lifeMax: 0.5,
    size0: 0.24,
    size1: 0,
    gravityY: 0.5,
    spreadDeg: 55,
    brightness: 2.2,
    drag: 3.0,
});
const puffBurst = makeBurst({
    from: new Color(0xffffff),
    to: new Color(0xd9ecff),
    speedMin: 0.9,
    speedMax: 2.4,
    lifeMin: 0.3,
    lifeMax: 0.55,
    size0: 0.26,
    size1: 0.05,
    gravityY: 0.6,
    spreadDeg: 75,
    brightness: 1.0,
    drag: 2.4,
});
const respawnBurst = makeBurst({
    from: new Color(0xbfe8ff),
    to: new Color(0xffffff),
    speedMin: 1.5,
    speedMax: 4.0,
    lifeMin: 0.4,
    lifeMax: 0.8,
    size0: 0.34,
    size1: 0,
    gravityY: 1.0,
    spreadDeg: 180,
    brightness: 1.6,
    drag: 2.6,
});
const confettiGold = makeBurst({
    from: new Color(0xffd54f),
    to: new Color(0xfff6c9),
    speedMin: 4.5,
    speedMax: 8.5,
    lifeMin: 1.2,
    lifeMax: 2.2,
    size0: 0.24,
    size1: 0.05,
    gravityY: -5.5,
    spreadDeg: 62,
    brightness: 2.0,
    drag: 1.1,
});
const confettiCoral = makeBurst({
    from: new Color(0xff7a59),
    to: new Color(0xffd0c2),
    speedMin: 4.5,
    speedMax: 8.5,
    lifeMin: 1.2,
    lifeMax: 2.2,
    size0: 0.22,
    size1: 0.05,
    gravityY: -5.5,
    spreadDeg: 62,
    brightness: 1.5,
    drag: 1.1,
});
const confettiTeal = makeBurst({
    from: new Color(0x4fe3f5),
    to: new Color(0xd5fbff),
    speedMin: 4.5,
    speedMax: 8.5,
    lifeMin: 1.2,
    lifeMax: 2.2,
    size0: 0.22,
    size1: 0.05,
    gravityY: -5.5,
    spreadDeg: 62,
    brightness: 1.5,
    drag: 1.1,
});
const bumperBurst = makeBurst({
    from: new Color(0xff9a54),
    to: new Color(0xfff0b8),
    speedMin: 2.4,
    speedMax: 5.2,
    lifeMin: 0.22,
    lifeMax: 0.45,
    size0: 0.22,
    size1: 0,
    gravityY: -2.0,
    spreadDeg: 180,
    brightness: 2.2,
    drag: 3.0,
});
const springBurst = makeBurst({
    from: new Color(0x52ffca),
    to: new Color(0xffffff),
    speedMin: 2.2,
    speedMax: 4.8,
    lifeMin: 0.28,
    lifeMax: 0.55,
    size0: 0.24,
    size1: 0,
    gravityY: 1.5,
    spreadDeg: 60,
    brightness: 2.1,
    drag: 2.2,
});

// Continuous sparkle trail behind the marble at speed.
const trailEmitter = new ParticleEmitter();
trailEmitter.name = "marbleTrail";
trailEmitter.texture = soft as Texture;
trailEmitter.enabled = true;
trailEmitter.rate = 0;
trailEmitter.lifetime = new NumberRange(0.1, 0.2);
trailEmitter.speed = new NumberRange(0.1, 0.6);
trailEmitter.size = new NumberSequence(0.11, 0);
trailEmitter.color = new ColorSequence(new Color(0x9fe8ff), new Color(0xffffff));
trailEmitter.transparency = new NumberSequence(0, 1);
trailEmitter.spreadAngle = new Vector2(180, 180);
trailEmitter.emissionDirection = NormalId.Top;
trailEmitter.orientation = ParticleOrientation.FacingCamera;
trailEmitter.shape = "Sphere";
trailEmitter.shapePartial = 0.3;
trailEmitter.acceleration = new Vector3(0, 0.5, 0);
trailEmitter.lightEmission = 0.9;
trailEmitter.brightness = 1.15;
trailEmitter.velocityInheritance = 0;
marbleRoot.add(trailEmitter);

// Per-hue emitters for the Prism rainbow trail (changing a single emitter's color
// would tint live particles uniformly, so each hue band keeps its own emitter).
const PRISM_HEXES: number[] = [
    0xff5c8a,
    0xff8a3d,
    0xffdf4a,
    0x6bff7a,
    0x48ffbc,
    0x47c8ff,
    0x7f7cff,
    0xd95cff,
];
const prismEmitters: ParticleEmitter[] = [];
for (let i = 0; i < PRISM_HEXES.length; i += 1) {
    const pe = new ParticleEmitter();
    pe.name = "marbleTrailPrism";
    pe.texture = soft as Texture;
    pe.enabled = false;
    pe.rate = 0;
    pe.lifetime = new NumberRange(0.1, 0.2);
    pe.speed = new NumberRange(0.1, 0.6);
    pe.size = new NumberSequence(0.11, 0);
    pe.color = new ColorSequence(new Color(PRISM_HEXES[i]!), new Color(0xffffff));
    pe.transparency = new NumberSequence(0, 1);
    pe.spreadAngle = new Vector2(180, 180);
    pe.emissionDirection = NormalId.Top;
    pe.orientation = ParticleOrientation.FacingCamera;
    pe.shape = "Sphere";
    pe.shapePartial = 0.3;
    pe.acceleration = new Vector3(0, 0.5, 0);
    pe.lightEmission = 0.9;
    pe.brightness = 1.15;
    pe.velocityInheritance = 0;
    scene.add(pe);
    prismEmitters.push(pe);
}

let trailRainbow = false;
let trailAcc = 0;
let trailHueIdx = 0;
const TRAIL_POS = new Vector3();

export function setTrailStyle(fromHex: number, toHex: number, rainbow: boolean = false): void {
    trailRainbow = rainbow;
    trailAcc = 0;
    if (rainbow) {
        trailEmitter.rate = 0;
        trailEmitter.clear();
        return;
    }
    trailEmitter.color = new ColorSequence(new Color(fromHex), new Color(toHex));
    trailEmitter.clear();
    for (const pe of prismEmitters) {
        pe.clear();
    }
}

function burstAt(emitter: ParticleEmitter, x: number, y: number, z: number, count: number, velocity?: Vector3): void {
    const pos = new Vector3(x, y, z);
    if (velocity === undefined) {
        emitter.emit(count, { position: pos });
    } else {
        emitter.emit(count, { position: pos, velocity });
    }
}

export function jumpFx(x: number, y: number, z: number): void {
    burstAt(puffBurst, x, y - 0.18, z, 8);
}

export function landFx(x: number, y: number, z: number, strength: number): void {
    burstAt(puffBurst, x, y + 0.04, z, Math.round(6 + strength * 10));
}

export function boostFx(): void {
    const p = marbleRoot.position;
    burstAt(boostBurst, p.x, p.y - 0.05, p.z, 18);
}

export function hitBumperFx(index: number): void {
    const v = bumperVisuals[index];
    if (v === undefined) {
        return;
    }
    v.pop = 1;
    burstAt(bumperBurst, v.root.position.x, v.root.position.y + 0.2, v.root.position.z, 14);
}

export function triggerJumpPadFx(index: number): void {
    const v = jumpPadVisuals[index];
    const jp = currentCourse().jumpPads[index];
    if (v === undefined || jp === undefined) {
        return;
    }
    v.pop = 1;
    burstAt(springBurst, jp.x, jp.y + 0.08, jp.z, 16, new Vector3(0, 2.0, 0));
}

export function triggerBoostRingFx(index: number): void {
    const v = boostRingVisuals[index];
    const rg = currentCourse().boostRings[index];
    if (v === undefined || rg === undefined) {
        return;
    }
    v.pop = 1;
    v.used = true;
    burstAt(boostBurst, rg.x, rg.y, rg.z, 26);
    burstAt(starBurst, rg.x, rg.y, rg.z, 14);
}

export function resetBoostRings(): void {
    for (const rg of boostRingVisuals) {
        rg.used = false;
    }
}

export function triggerSmashWallFx(index: number): void {
    const v = smashWallVisuals[index];
    const wall = currentCourse().smashWalls[index];
    if (v === undefined || wall === undefined) {
        return;
    }
    v.broken = true;
    v.root.visible = false;
    burstAt(boostBurst, wall.x, wall.y + 0.55, wall.z, 28);
    burstAt(starBurst, wall.x, wall.y + 0.45, wall.z, 12);
}

export function resetSmashWalls(): void {
    for (const w of smashWallVisuals) {
        w.broken = false;
        w.root.visible = true;
    }
}

export function morphBurstFx(x: number, y: number, z: number): void {
    burstAt(puffBurst, x, y, z, 14);
}

export function burstStarAt(x: number, y: number, z: number): void {
    burstAt(starBurst, x, y, z, 22);
}

export function burstBumperAt(x: number, y: number, z: number): void {
    burstAt(bumperBurst, x, y, z, 14);
}

export function burstRingAt(x: number, y: number, z: number): void {
    burstAt(boostBurst, x, y, z, 22);
    burstAt(starBurst, x, y, z, 12);
}

export function burstSmashAt(x: number, y: number, z: number): void {
    burstAt(boostBurst, x, y, z, 28);
    burstAt(starBurst, x, y, z, 12);
}

export function burstCheckpointAt(x: number, y: number, z: number): void {
    burstAt(starBurst, x, y, z, 14);
}

export function hitSweeperFx(x: number, y: number, z: number): void {
    burstAt(bumperBurst, x, y, z, 12);
}

/** Writes the live world-space centre of a sweeper's pendulum paddle into out and returns its angular velocity. */
export function getSweeperPaddle(index: number, out: Vector3): number {
    const v = sweeperVisuals[index];
    if (v === undefined || v.paddle === undefined) {
        out.set(0, -999, 0);
        return 0;
    }
    v.paddle.updateMatrixWorld(true);
    v.paddle.getWorldPosition(out);
    // swPaddle's mesh origin sits on its bottom face (height 0.26 m), so lift to its centre.
    out.y += 0.13;
    return v.angVel;
}

export function respawnFx(arc: number): void {
    const p = trackPoint(currentCourse(), arc, 0, 0.5);
    burstAt(respawnBurst, p.x, p.y, p.z, 20);
}

export function checkpointFx(index: number): void {
    const v = checkpointVisuals[index - 1];
    if (v === undefined) {
        return;
    }
    v.passed = true;
    v.flash = 1;
    v.lanternMat.color.set(0xffd76a);
    v.lanternMat.emissive.set(0xffb020);
    const cp = currentCourse().checkpoints[index - 1];
    if (cp !== undefined) {
        const p = trackPoint(currentCourse(), cp.s, 0, 1.2);
        burstAt(starBurst, p.x, p.y, p.z, 14);
    }
}

export function finishFx(): void {
    const c = currentCourse();
    const p = trackPoint(c, c.finishS, 0, 2.3);
    const up = new Vector3(0, 2.2, 0);
    burstAt(confettiGold, p.x, p.y, p.z, 46, up);
    burstAt(confettiCoral, p.x - 0.5, p.y, p.z, 40, up);
    burstAt(confettiTeal, p.x + 0.5, p.y, p.z, 40, up);
}

export function resetFeatures(): void {
    for (let i = 0; i < starVisuals.length; i += 1) {
        const v = starVisuals[i]!;
        v.taken = false;
        v.root.visible = true;
        v.spinner.scale.setScalar(1);
    }
    for (const cp of checkpointVisuals) {
        cp.passed = false;
        cp.flash = 0;
        cp.lanternMat.color.set(0x37485c);
        cp.lanternMat.emissive.set(0x000000);
        cp.lanternMat.emissiveIntensity = 0;
    }
    for (const bm of bumperVisuals) {
        bm.pop = 0;
        bm.root.scale.setScalar(1);
    }
    for (const jp of jumpPadVisuals) {
        jp.pop = 0;
        if (jp.disc !== undefined) {
            jp.disc.position.y = 0;
        }
    }
    for (const rg of boostRingVisuals) {
        rg.pop = 0;
        rg.used = false;
        rg.root.scale.setScalar(1);
    }
    for (const sw of sweeperVisuals) {
        sw.flash = 0;
    }
    for (const w of smashWallVisuals) {
        w.broken = false;
        w.root.visible = true;
    }
}

let spinTime = 0;

// Build initial props for the default course.
rebuildCourseFeatures();

/** Per-frame animation for stars, chevrons, lanterns, obstacles and the marble's speed trail. */
export function updateFeatures(dt: number, speed: number, grounded: boolean): void {
    spinTime += dt;
    if (grounded && speed > 4.5) {
        const rate = Math.min(30, (speed - 4.5) * 5);
        if (trailRainbow) {
            trailEmitter.rate = 0;
            trailAcc += dt * rate;
            while (trailAcc >= 1) {
                trailAcc -= 1;
                const pe = prismEmitters[trailHueIdx]!;
                trailHueIdx = (trailHueIdx + 1) % prismEmitters.length;
                TRAIL_POS.set(
                    marbleRoot.position.x + (Math.random() - 0.5) * 0.14,
                    marbleRoot.position.y + (Math.random() - 0.5) * 0.1,
                    marbleRoot.position.z + (Math.random() - 0.5) * 0.14,
                );
                pe.position.copy(TRAIL_POS);
                pe.emit(1);
            }
        } else {
            trailAcc = 0;
            trailEmitter.rate = rate;
        }
    } else {
        trailAcc = 0;
        trailEmitter.rate = 0;
    }
    for (let i = 0; i < starVisuals.length; i += 1) {
        const v = starVisuals[i]!;
        if (v.taken) {
            continue;
        }
        v.spinner.rotation.y = spinTime * 2.1 + i * 0.7;
        v.spinner.position.y = Math.sin(spinTime * 2.4 + i * 1.3) * 0.07;
    }
    chevronMat.emissiveIntensity = 1.55 + 0.75 * Math.sin(spinTime * 7.5);
    springMat.emissiveIntensity = 1.15 + 0.45 * Math.sin(spinTime * 5.2);
    for (const bm of bumperVisuals) {
        if (bm.pop > 0) {
            bm.pop = Math.max(0, bm.pop - dt * 5.0);
            const k = Math.sin(bm.pop * Math.PI);
            bm.root.scale.set(1 + k * 0.28, 1 - k * 0.14, 1 + k * 0.28);
        }
    }
    for (const jp of jumpPadVisuals) {
        if (jp.pop > 0) {
            jp.pop = Math.max(0, jp.pop - dt * 3.8);
            if (jp.disc !== undefined) {
                jp.disc.position.y = Math.sin(jp.pop * Math.PI) * 0.12;
            }
        }
    }
    for (let i = 0; i < boostRingVisuals.length; i += 1) {
        const rg = boostRingVisuals[i]!;
        rg.spinner.rotation.x = spinTime * 1.4 + i * 0.9;
        if (rg.pop > 0) {
            rg.pop = Math.max(0, rg.pop - dt * 3.2);
            const k = Math.sin(rg.pop * Math.PI);
            rg.root.scale.setScalar(1 + k * 0.32);
        } else {
            rg.root.scale.setScalar(1);
        }
    }
    for (const sw of sweeperVisuals) {
        sw.angle = Math.sin(spinTime * sw.speed + sw.phase) * sw.maxAngleRad;
        sw.angVel = Math.cos(spinTime * sw.speed + sw.phase) * sw.maxAngleRad * sw.speed;
        if (sw.pivot !== undefined) {
            sw.pivot.rotation.x = sw.angle;
            sw.pivot.updateMatrixWorld(true);
        }
    }
    for (const pl of platformVisuals) {
        const off = Math.sin(spinTime * pl.speed + pl.phase) * pl.amp;
        const px = pl.axis === "lateral" ? pl.baseX + pl.rx * off : pl.baseX;
        const py = pl.axis === "vertical" ? pl.baseY + off : pl.baseY;
        const pz = pl.axis === "lateral" ? pl.baseZ + pl.rz * off : pl.baseZ;
        pl.root.position.set(px, py, pz);
        pl.body.setNextKinematicTranslation({ x: px, y: py, z: pz });
    }
    for (const cp of checkpointVisuals) {
        if (cp.passed) {
            if (cp.flash > 0) {
                cp.flash = Math.max(0, cp.flash - dt * 1.8);
            }
            const pulse = 1.9 + 0.5 * Math.sin(spinTime * 5.0) + cp.flash * 3.5;
            cp.lanternMat.emissiveIntensity = pulse;
        }
    }
    for (const up of updraftVisuals) {
        for (let k = 0; k < up.rings.length; k += 1) {
            const r = up.rings[k]!;
            const cyc = (spinTime * 0.85 + up.phase + k / up.rings.length) % 1;
            r.position.y = cyc * up.height;
            const sc = 0.72 + Math.sin(cyc * Math.PI) * 0.34;
            r.scale.set(sc, 1, sc);
        }
    }
    for (const wr of windRibbonVisuals) {
        const cyc = (spinTime * wr.speed + wr.phase) % 1;
        const lat = (cyc * 2 - 1) * 1.35 * wr.dir;
        const y = wr.baseY + Math.sin(spinTime * 2.2 + wr.phase) * 0.14;
        wr.mesh.position.set(wr.baseX + wr.rx * lat, y, wr.baseZ + wr.rz * lat);
        const pulse = Math.sin(cyc * Math.PI);
        wr.mesh.scale.set(1, 1, 0.5 + pulse * 0.9);
    }
}
