import {
    buildCloudbreakGeometry,
    buildFrostpeakGeometry,
    buildLanternGeometry,
    buildSkyrailGeometry,
    buildStormfrontGeometry,
    buildSunspireGeometry,
    buildWindworksGeometry,
    CenterSample,
    COL_CORAL,
    COL_CREAM,
    COL_LILAC,
    COL_MINT,
    COL_SUN,
    COL_TEAL,
    COURSE_STEP,
    Ease,
    easeValue,
    flatForwardAt,
    flatRightAt,
    GapDef,
    PieceDef,
    RawSample,
    sampleAt,
    Span,
    TrackGeometry,
    trackPoint,
} from "./geometry";

export {
    COL_CORAL,
    COL_CREAM,
    COL_LILAC,
    COL_MINT,
    COL_SUN,
    COL_TEAL,
    COURSE_STEP,
    easeValue,
    flatForwardAt,
    flatRightAt,
    sampleAt,
    trackPoint,
};
export type { CenterSample, Ease, GapDef, PieceDef, RawSample, Span, TrackGeometry };

export type StarDef = {
    index: number;
    s: number;
    lateral: number;
    lift: number;
    x: number;
    y: number;
    z: number;
};

export type CheckpointDef = {
    index: number;
    s: number;
    x: number;
    y: number;
    z: number;
};

export type BoostDef = {
    s0: number;
    s1: number;
};

export type BumperDef = {
    index: number;
    s: number;
    lateral: number;
    radius: number;
    x: number;
    y: number;
    z: number;
};

export type JumpPadDef = {
    index: number;
    s: number;
    power: number;
    x: number;
    y: number;
    z: number;
};

export type SweeperDef = {
    index: number;
    s: number;
    speed: number;
    phase: number;
    maxAngleDeg: number;
    x: number;
    y: number;
    z: number;
};

export type BoostRingDef = {
    index: number;
    s: number;
    lift: number;
    radius: number;
    x: number;
    y: number;
    z: number;
};

export type IceZoneDef = {
    s0: number;
    s1: number;
};

export type MovingPlatformDef = {
    index: number;
    s: number;
    len: number;
    width: number;
    amp: number;
    speed: number;
    phase: number;
    axis: "lateral" | "vertical";
    x: number;
    y: number;
    z: number;
};

export type UpdraftDef = {
    index: number;
    s: number;
    lateral: number;
    radius: number;
    height: number;
    liftForce: number;
    x: number;
    y: number;
    z: number;
};

export type SmashWallDef = {
    index: number;
    s: number;
    lateral: number;
    width: number;
    height: number;
    x: number;
    y: number;
    z: number;
};

export type CrosswindDef = {
    index: number;
    s0: number;
    s1: number;
    dir: 1 | -1;
    strength: number;
};

export type CourseWeather = "none" | "rain" | "lanterns";

export type MedalTimes = {
    platinum: number;
    gold: number;
    silver: number;
    bronze: number;
};

export type CourseMood = {
    zenith: number;
    horizon: number;
    nadir: number;
    fog: number;
    sunColor: [number, number, number];
    sunDir: [number, number, number];
    cloudLit: number;
    cloudShade: number;
    cloudDeep: number;
    sunLightColor: number;
    sunLightIntensity: number;
    hemiSky: number;
    hemiGround: number;
    landmarkColor: number;
    landmarkAccent: number;
    titleAccent: string;
};

export type Course = {
    id: string;
    title: string;
    subtitle: string;
    mood: CourseMood;
    pieces: PieceDef[];
    samples: CenterSample[];
    length: number;
    startS: number;
    finishS: number;
    checkpoints: CheckpointDef[];
    stars: StarDef[];
    boosts: BoostDef[];
    bumpers: BumperDef[];
    jumpPads: JumpPadDef[];
    sweepers: SweeperDef[];
    boostRings: BoostRingDef[];
    iceZones: IceZoneDef[];
    platforms: MovingPlatformDef[];
    updrafts: UpdraftDef[];
    smashWalls: SmashWallDef[];
    crosswinds: CrosswindDef[];
    weather: CourseWeather;
    gaps: GapDef[];
    /** Spans with a low ceiling (the spiral) where the camera ducks down. */
    lowCeiling: Span[];
    medal: MedalTimes;
};

const MOOD_DAYLIGHT: CourseMood = {
    zenith: 0x1557cf,
    horizon: 0x8fc8ff,
    nadir: 0x9ccfff,
    fog: 0x93c9fb,
    sunColor: [1.0, 0.9, 0.72],
    sunDir: [-0.42, 0.62, 0.48],
    cloudLit: 0xffffff,
    cloudShade: 0x8fb4e6,
    cloudDeep: 0x6f9fdc,
    sunLightColor: 0xfff1dc,
    sunLightIntensity: 2.9,
    hemiSky: 0xdfeeff,
    hemiGround: 0x9b8f85,
    landmarkColor: 0xe6f0fa,
    landmarkAccent: 0xf08f6e,
    titleAccent: "rgba(226, 98, 44, 0.95)",
};

const MOOD_SUNSET: CourseMood = {
    zenith: 0x3b3578,
    horizon: 0xffa770,
    nadir: 0xffc699,
    fog: 0xf6a97b,
    sunColor: [1.0, 0.74, 0.45],
    sunDir: [-0.58, 0.34, 0.62],
    cloudLit: 0xffe4c4,
    cloudShade: 0xc97b7f,
    cloudDeep: 0x7c5472,
    sunLightColor: 0xffcfa0,
    sunLightIntensity: 3.1,
    hemiSky: 0xffd7b8,
    hemiGround: 0x8d5b68,
    landmarkColor: 0xf7dac8,
    landmarkAccent: 0xd96e7a,
    titleAccent: "rgba(196, 54, 72, 0.95)",
};

const MOOD_TWILIGHT: CourseMood = {
    zenith: 0x161b4d,
    horizon: 0x7b8fe0,
    nadir: 0x9aa9eb,
    fog: 0x7e91db,
    sunColor: [0.95, 0.84, 1.0],
    sunDir: [0.35, 0.42, -0.58],
    cloudLit: 0xe6e8ff,
    cloudShade: 0x6b77b8,
    cloudDeep: 0x3e477c,
    sunLightColor: 0xdfe4ff,
    sunLightIntensity: 2.5,
    hemiSky: 0xb8c5ff,
    hemiGround: 0x4d4c73,
    landmarkColor: 0xd6dcf7,
    landmarkAccent: 0x7c8cf0,
    titleAccent: "rgba(86, 108, 224, 0.95)",
};

const MOOD_FROST: CourseMood = {
    zenith: 0x0c4c7a,
    horizon: 0xaeeeff,
    nadir: 0xd4f8ff,
    fog: 0xb6efff,
    sunColor: [0.92, 0.98, 1.0],
    sunDir: [0.48, 0.56, 0.46],
    cloudLit: 0xf4fcff,
    cloudShade: 0x8cc9e8,
    cloudDeep: 0x5aa3cf,
    sunLightColor: 0xeef9ff,
    sunLightIntensity: 2.85,
    hemiSky: 0xe0f8ff,
    hemiGround: 0x7da4bd,
    landmarkColor: 0xeaf8ff,
    landmarkAccent: 0x38c9e0,
    titleAccent: "rgba(22, 152, 198, 0.95)",
};

const MOOD_LANTERN: CourseMood = {
    zenith: 0x0a102c,
    horizon: 0x4b4273,
    nadir: 0x362d54,
    fog: 0x463d69,
    sunColor: [1.0, 0.84, 0.52],
    sunDir: [-0.32, 0.46, 0.62],
    cloudLit: 0x9b7aa3,
    cloudShade: 0x3b355c,
    cloudDeep: 0x1d1a38,
    sunLightColor: 0xffd79e,
    sunLightIntensity: 2.65,
    hemiSky: 0x8d83c9,
    hemiGround: 0x453048,
    landmarkColor: 0x625a94,
    landmarkAccent: 0xffb857,
    titleAccent: "rgba(224, 134, 42, 0.95)",
};

const MOOD_STORM: CourseMood = {
    zenith: 0x182230,
    horizon: 0x637a91,
    nadir: 0x4d6278,
    fog: 0x60788f,
    sunColor: [0.82, 0.91, 1.0],
    sunDir: [0.42, 0.52, -0.48],
    cloudLit: 0xb7cadc,
    cloudShade: 0x4c6278,
    cloudDeep: 0x2a394a,
    sunLightColor: 0xd4e6fa,
    sunLightIntensity: 2.35,
    hemiSky: 0x9bb6d1,
    hemiGround: 0x3a4857,
    landmarkColor: 0x7b93ab,
    landmarkAccent: 0x4cc4e0,
    titleAccent: "rgba(46, 138, 178, 0.95)",
};

const MOOD_WINDWORKS: CourseMood = {
    zenith: 0x0e4f73,
    horizon: 0xf4c890,
    nadir: 0xffe2ba,
    fog: 0xedc89c,
    sunColor: [1.0, 0.88, 0.62],
    sunDir: [-0.48, 0.5, 0.52],
    cloudLit: 0xfff8ea,
    cloudShade: 0xaabfd9,
    cloudDeep: 0x6c8eb8,
    sunLightColor: 0xffe8c2,
    sunLightIntensity: 3.0,
    hemiSky: 0xe6f4ff,
    hemiGround: 0x9c7b5c,
    landmarkColor: 0xf2e4cc,
    landmarkAccent: 0x38d8c8,
    titleAccent: "rgba(212, 118, 36, 0.95)",
};

type RawFeatureSpec = {
    title: string;
    subtitle: string;
    mood: CourseMood;
    startS: number;
    finishS: number;
    medal: MedalTimes;
    checkpoints: number[];
    stars: Array<{ s: number; lateral: number; lift: number }>;
    boosts: BoostDef[];
    bumpers: Array<{ s: number; lateral: number; radius: number }>;
    jumpPads: Array<{ s: number; power: number }>;
    sweepers: Array<{ s: number; speed: number; phase: number; maxAngleDeg: number }>;
    boostRings?: Array<{ s: number; lift: number; radius?: number }>;
    iceZones?: IceZoneDef[];
    platforms?: Array<{ s: number; len: number; width: number; amp: number; speed: number; phase?: number; axis: "lateral" | "vertical" }>;
    updrafts?: Array<{ s: number; lateral?: number; radius?: number; height?: number; liftForce?: number }>;
    smashWalls?: Array<{ s: number; lateral?: number; width?: number; height?: number }>;
    crosswinds?: Array<{ s0: number; s1: number; dir: 1 | -1; strength?: number }>;
    weather?: CourseWeather;
};

function composeCourse(geo: TrackGeometry, spec: RawFeatureSpec): Course {
    const course: Course = {
        id: geo.id,
        title: spec.title,
        subtitle: spec.subtitle,
        mood: spec.mood,
        pieces: geo.pieces,
        samples: geo.samples,
        length: geo.length,
        startS: spec.startS,
        finishS: spec.finishS,
        checkpoints: [],
        stars: [],
        boosts: spec.boosts,
        bumpers: [],
        jumpPads: [],
        sweepers: [],
        boostRings: [],
        iceZones: spec.iceZones ?? [],
        platforms: [],
        updrafts: [],
        smashWalls: [],
        crosswinds: [],
        weather: spec.weather ?? "none",
        gaps: geo.gaps,
        lowCeiling: geo.lowCeiling,
        medal: spec.medal,
    };
    for (let i = 0; i < spec.checkpoints.length; i += 1) {
        const s = spec.checkpoints[i]!;
        const p = trackPoint(course, s, 0, 0);
        course.checkpoints.push({ index: i + 1, s, x: p.x, y: p.y, z: p.z });
    }
    for (let i = 0; i < spec.stars.length; i += 1) {
        const st = spec.stars[i]!;
        const p = trackPoint(course, st.s, st.lateral, st.lift);
        course.stars.push({ index: i, s: st.s, lateral: st.lateral, lift: st.lift, x: p.x, y: p.y, z: p.z });
    }
    for (let i = 0; i < spec.bumpers.length; i += 1) {
        const bm = spec.bumpers[i]!;
        const p = trackPoint(course, bm.s, bm.lateral, 0);
        course.bumpers.push({ index: i, s: bm.s, lateral: bm.lateral, radius: bm.radius, x: p.x, y: p.y, z: p.z });
    }
    for (let i = 0; i < spec.jumpPads.length; i += 1) {
        const jp = spec.jumpPads[i]!;
        const p = trackPoint(course, jp.s, 0, 0);
        course.jumpPads.push({ index: i, s: jp.s, power: jp.power, x: p.x, y: p.y, z: p.z });
    }
    for (let i = 0; i < spec.sweepers.length; i += 1) {
        const sw = spec.sweepers[i]!;
        const p = trackPoint(course, sw.s, 0, 0);
        course.sweepers.push({ index: i, s: sw.s, speed: sw.speed, phase: sw.phase, maxAngleDeg: sw.maxAngleDeg, x: p.x, y: p.y, z: p.z });
    }
    const rings = spec.boostRings ?? [];
    for (let i = 0; i < rings.length; i += 1) {
        const rg = rings[i]!;
        const p = trackPoint(course, rg.s, 0, rg.lift);
        course.boostRings.push({ index: i, s: rg.s, lift: rg.lift, radius: rg.radius ?? 0.95, x: p.x, y: p.y, z: p.z });
    }
    const plats = spec.platforms ?? [];
    for (let i = 0; i < plats.length; i += 1) {
        const pl = plats[i]!;
        const p = trackPoint(course, pl.s, 0, -0.08);
        course.platforms.push({
            index: i,
            s: pl.s,
            len: pl.len,
            width: pl.width,
            amp: pl.amp,
            speed: pl.speed,
            phase: pl.phase ?? 0,
            axis: pl.axis,
            x: p.x,
            y: p.y,
            z: p.z,
        });
    }
    const updrafts = spec.updrafts ?? [];
    for (let i = 0; i < updrafts.length; i += 1) {
        const up = updrafts[i]!;
        const lat = up.lateral ?? 0;
        const p = trackPoint(course, up.s, lat, -0.35);
        course.updrafts.push({
            index: i,
            s: up.s,
            lateral: lat,
            radius: up.radius ?? 1.55,
            height: up.height ?? 3.9,
            liftForce: up.liftForce ?? 25.5,
            x: p.x,
            y: p.y,
            z: p.z,
        });
    }
    const smashWalls = spec.smashWalls ?? [];
    for (let i = 0; i < smashWalls.length; i += 1) {
        const sw = smashWalls[i]!;
        const lat = sw.lateral ?? 0;
        const p = trackPoint(course, sw.s, lat, 0);
        course.smashWalls.push({
            index: i,
            s: sw.s,
            lateral: lat,
            width: sw.width ?? 1.48,
            height: sw.height ?? 1.15,
            x: p.x,
            y: p.y,
            z: p.z,
        });
    }
    const crosswinds = spec.crosswinds ?? [];
    for (let i = 0; i < crosswinds.length; i += 1) {
        const cw = crosswinds[i]!;
        course.crosswinds.push({
            index: i,
            s0: cw.s0,
            s1: cw.s1,
            dir: cw.dir,
            strength: cw.strength ?? 8.5,
        });
    }
    return course;
}

export function createSkyrail(): Course {
    const { geo, marks: m } = buildSkyrailGeometry();
    return composeCourse(geo, {
        title: "Skyrail",
        subtitle: "Marble run above the clouds",
        mood: MOOD_DAYLIGHT,
        startS: m.startS!,
        finishS: m.finishS!,
        medal: { platinum: 17.5, gold: 20.0, silver: 28.0, bronze: 42.0 },
        checkpoints: [m.cp1!, m.cp2!, m.cp3!, m.cp4!],
        stars: [
            { s: m.star0!, lateral: 0, lift: 0.75 },
            { s: m.star1!, lateral: 0, lift: 2.0 },
            { s: m.star2!, lateral: -0.4, lift: 0.6 },
            { s: m.star3!, lateral: 0.55, lift: 0.8 },
            { s: m.star4!, lateral: -0.4, lift: 0.8 },
        ],
        boosts: [
            { s0: m.boost1!, s1: m.boost1! + 3.3 },
            { s0: m.boost2!, s1: m.boost2! + 3.2 },
        ],
        // Curb-aligned (±0.33 m) so every course shares the same clean racing lane width.
        bumpers: [
            { s: m.bumper0!, lateral: 0.33, radius: 0.16 },
            { s: m.bumper1!, lateral: -0.33, radius: 0.16 },
            { s: m.bumper2!, lateral: -0.33, radius: 0.16 },
            { s: m.bumper3!, lateral: -0.33, radius: 0.16 },
        ],
        jumpPads: [{ s: m.jp0!, power: 3.2 }],
        sweepers: [
            { s: m.sw0!, speed: 2.2, phase: 0.0, maxAngleDeg: 24 },
            { s: m.sw1!, speed: 2.7, phase: Math.PI * 0.65, maxAngleDeg: 24 },
        ],
        boostRings: [{ s: m.star1!, lift: 1.55, radius: 1.0 }],
        iceZones: [{ s0: m.sw0! + 4.5, s1: m.sw0! + 10.0 }],
        updrafts: [{ s: m.star1!, radius: 1.55, height: 3.9, liftForce: 23.0 }],
        smashWalls: [{ s: m.cp4! + 3.0, lateral: 0.36, width: 0.68, height: 1.05 }],
    });
}

export function createSunspire(): Course {
    const { geo, marks: m } = buildSunspireGeometry();
    return composeCourse(geo, {
        title: "Sunspire",
        subtitle: "Double gaps above the sunset",
        mood: MOOD_SUNSET,
        startS: m.startS!,
        finishS: m.finishS!,
        medal: { platinum: 18.5, gold: 21.0, silver: 29.0, bronze: 44.0 },
        checkpoints: [m.cp1!, m.cp2!, m.cp3!, m.cp4!],
        stars: [
            { s: m.star0!, lateral: 0.0, lift: 0.8 },
            { s: m.star1!, lateral: 0.0, lift: 1.5 },
            { s: m.star2!, lateral: 0.35, lift: 0.7 },
            { s: m.star3!, lateral: -0.45, lift: 0.8 },
            { s: m.star4!, lateral: 0.0, lift: 0.8 },
        ],
        boosts: [
            { s0: m.boost1!, s1: m.boost1! + 3.6 },
            { s0: m.boost2!, s1: m.boost2! + 3.4 },
        ],
        bumpers: [
            { s: m.bumper0!, lateral: -0.33, radius: 0.16 },
            { s: m.bumper1!, lateral: 0.33, radius: 0.16 },
            { s: m.bumper2!, lateral: 0.33, radius: 0.16 },
            { s: m.bumper3!, lateral: 0.33, radius: 0.16 },
        ],
        jumpPads: [{ s: m.jp0!, power: 2.8 }],
        sweepers: [
            { s: m.sw0!, speed: 2.3, phase: 0.0, maxAngleDeg: 24 },
            { s: m.sw1!, speed: 2.6, phase: Math.PI * 0.5, maxAngleDeg: 24 },
        ],
        boostRings: [{ s: m.star1!, lift: 1.25, radius: 1.0 }],
        iceZones: [{ s0: m.boost2! - 4.0, s1: m.boost2! + 0.2 }],
        updrafts: [{ s: m.jp0! + 3.8, radius: 1.55, height: 3.7, liftForce: 22.0 }],
        crosswinds: [{ s0: m.cp4! + 0.8, s1: m.boost2! + 0.4, dir: -1, strength: 7.0 }],
    });
}

export function createCloudbreak(): Course {
    const { geo, marks: m } = buildCloudbreakGeometry();
    return composeCourse(geo, {
        title: "Cloudbreak",
        subtitle: "Twilight drops through the mist",
        mood: MOOD_TWILIGHT,
        startS: m.startS!,
        finishS: m.finishS!,
        medal: { platinum: 18.0, gold: 20.5, silver: 29.0, bronze: 44.0 },
        checkpoints: [m.cp1!, m.cp2!, m.cp3!, m.cp4!],
        stars: [
            { s: m.star0!, lateral: 0.0, lift: 1.8 },
            { s: m.star1!, lateral: 0.3, lift: 0.8 },
            { s: m.star2!, lateral: 0.35, lift: 0.65 },
            { s: m.star3!, lateral: -0.35, lift: 0.8 },
            { s: m.star4!, lateral: 0.3, lift: 0.8 },
        ],
        boosts: [
            { s0: m.boost1!, s1: m.boost1! + 3.2 },
            { s0: m.boost2!, s1: m.boost2! + 3.2 },
        ],
        bumpers: [
            { s: m.bumper0!, lateral: 0.33, radius: 0.16 },
            { s: m.bumper1!, lateral: -0.33, radius: 0.16 },
            { s: m.bumper2!, lateral: 0.33, radius: 0.16 },
            { s: m.bumper3!, lateral: -0.33, radius: 0.16 },
        ],
        jumpPads: [{ s: m.jp0!, power: 3.3 }],
        sweepers: [
            { s: m.sw0!, speed: 2.1, phase: 0.3, maxAngleDeg: 22 },
            { s: m.sw1!, speed: 2.3, phase: 0.0, maxAngleDeg: 24 },
            { s: m.sw2!, speed: 2.6, phase: Math.PI, maxAngleDeg: 24 },
        ],
        boostRings: [{ s: m.star0!, lift: 1.45, radius: 1.0 }],
        iceZones: [{ s0: m.boost1! - 4.5, s1: m.boost1! + 0.2 }],
        updrafts: [{ s: m.star0!, radius: 1.55, height: 3.9, liftForce: 23.0 }],
        crosswinds: [{ s0: m.sw1! - 0.6, s1: m.sw2! + 1.8, dir: 1, strength: 7.5 }],
    });
}

export function createFrostpeak(): Course {
    const { geo, marks: m } = buildFrostpeakGeometry();
    return composeCourse(geo, {
        title: "Frostpeak",
        subtitle: "Ice drifts and aerial boost rings",
        mood: MOOD_FROST,
        startS: m.startS!,
        finishS: m.finishS!,
        medal: { platinum: 18.0, gold: 21.0, silver: 29.5, bronze: 45.0 },
        checkpoints: [m.cp1!, m.cp2!, m.cp3!, m.cp4!],
        stars: [
            { s: m.star0!, lateral: -0.35, lift: 0.75 },
            { s: m.star1!, lateral: 0.0, lift: 1.5 },
            { s: m.star2!, lateral: 0.35, lift: 0.75 },
            { s: m.star3!, lateral: -0.35, lift: 0.8 },
            { s: m.star4!, lateral: 0.0, lift: 1.35 },
        ],
        boosts: [
            { s0: m.boost1!, s1: m.boost1! + 3.4 },
            { s0: m.boost2!, s1: m.boost2! + 3.2 },
        ],
        bumpers: [
            { s: m.bumper0!, lateral: 0.33, radius: 0.16 },
            { s: m.bumper1!, lateral: -0.33, radius: 0.16 },
            { s: m.bumper2!, lateral: 0.33, radius: 0.16 },
        ],
        jumpPads: [
            { s: m.jp0!, power: 2.9 },
            { s: m.jp1!, power: 3.1 },
        ],
        sweepers: [
            { s: m.sw0!, speed: 2.25, phase: 0.0, maxAngleDeg: 23 },
            { s: m.sw1!, speed: 2.55, phase: Math.PI * 0.7, maxAngleDeg: 24 },
        ],
        boostRings: [
            { s: m.ring0!, lift: 1.45, radius: 1.05 },
            { s: m.ring1!, lift: 1.3, radius: 1.05 },
        ],
        iceZones: [
            { s0: m.ice0s!, s1: m.ice0e! },
            { s0: m.ice1s!, s1: m.ice1e! },
        ],
        crosswinds: [{ s0: m.ice0s!, s1: m.ice0e!, dir: 1, strength: 7.5 }],
        smashWalls: [{ s: m.ice1s! + 5.2, lateral: -0.34, width: 0.68, height: 1.05 }],
    });
}

export function createLantern(): Course {
    const { geo, marks: m } = buildLanternGeometry();
    return composeCourse(geo, {
        title: "Lantern Night",
        subtitle: "Drifting bridges under warm lanterns",
        mood: MOOD_LANTERN,
        weather: "lanterns",
        startS: m.startS!,
        finishS: m.finishS!,
        medal: { platinum: 19.0, gold: 22.0, silver: 31.0, bronze: 46.0 },
        checkpoints: [m.cp1!, m.cp2!, m.cp3!, m.cp4!],
        stars: [
            { s: m.star0!, lateral: 0.0, lift: 0.95 },
            { s: m.star1!, lateral: 0.35, lift: 0.8 },
            { s: m.star2!, lateral: 0.0, lift: 1.5 },
            { s: m.star3!, lateral: -0.35, lift: 0.8 },
            { s: m.star4!, lateral: 0.0, lift: 0.85 },
        ],
        boosts: [
            { s0: m.boost1!, s1: m.boost1! + 3.4 },
            { s0: m.boost2!, s1: m.boost2! + 3.4 },
        ],
        bumpers: [
            { s: m.bumper0!, lateral: 0.33, radius: 0.16 },
            { s: m.bumper1!, lateral: -0.33, radius: 0.16 },
        ],
        jumpPads: [{ s: m.jp0!, power: 3.1 }],
        sweepers: [
            { s: m.sw0!, speed: 2.15, phase: 0.0, maxAngleDeg: 23 },
            { s: m.sw1!, speed: 2.5, phase: Math.PI * 0.65, maxAngleDeg: 24 },
        ],
        boostRings: [{ s: m.ring0!, lift: 1.4, radius: 1.05 }],
        iceZones: [{ s0: m.ice0s!, s1: m.ice0e! }],
        platforms: [{ s: m.plat0!, len: 3.6, width: 1.9, amp: 0.85, speed: 1.25, phase: 0.0, axis: "lateral" }],
        updrafts: [{ s: m.ring0!, radius: 1.6, height: 3.9, liftForce: 23.0 }],
        crosswinds: [{ s0: m.plat0! - 1.8, s1: m.plat0! + 2.4, dir: -1, strength: 6.5 }],
    });
}

export function createStormfront(): Course {
    const { geo, marks: m } = buildStormfrontGeometry();
    return composeCourse(geo, {
        title: "Stormfront",
        subtitle: "Rain, lightning, and wet-track drifts",
        mood: MOOD_STORM,
        weather: "rain",
        startS: m.startS!,
        finishS: m.finishS!,
        medal: { platinum: 18.5, gold: 21.5, silver: 30.5, bronze: 45.5 },
        checkpoints: [m.cp1!, m.cp2!, m.cp3!, m.cp4!],
        stars: [
            { s: m.star0!, lateral: 0.0, lift: 0.8 },
            { s: m.star1!, lateral: 0.0, lift: 1.5 },
            { s: m.star2!, lateral: -0.35, lift: 0.8 },
            { s: m.star3!, lateral: 0.35, lift: 0.8 },
            { s: m.star4!, lateral: 0.0, lift: 1.35 },
        ],
        boosts: [
            { s0: m.boost1!, s1: m.boost1! + 3.4 },
            { s0: m.boost2!, s1: m.boost2! + 3.2 },
        ],
        bumpers: [
            { s: m.bumper0!, lateral: 0.33, radius: 0.16 },
            { s: m.bumper1!, lateral: -0.33, radius: 0.16 },
            { s: m.bumper2!, lateral: 0.33, radius: 0.16 },
        ],
        jumpPads: [],
        sweepers: [
            { s: m.sw0!, speed: 2.3, phase: 0.0, maxAngleDeg: 24 },
            { s: m.sw1!, speed: 2.6, phase: Math.PI * 0.75, maxAngleDeg: 24 },
        ],
        boostRings: [
            { s: m.ring0!, lift: 1.4, radius: 1.05 },
            { s: m.ring1!, lift: 1.3, radius: 1.05 },
        ],
        iceZones: [
            { s0: m.ice0s!, s1: m.ice0e! },
            { s0: m.ice1s!, s1: m.ice1e! },
        ],
        platforms: [{ s: m.plat0!, len: 3.9, width: 1.95, amp: 0.42, speed: 1.4, phase: 0.0, axis: "vertical" }],
        updrafts: [{ s: m.ring1!, radius: 1.55, height: 3.8, liftForce: 23.5 }],
        crosswinds: [{ s0: m.ice1s!, s1: m.ice1e!, dir: 1, strength: 8.5 }],
    });
}

export function createWindworks(): Course {
    const { geo, marks: m } = buildWindworksGeometry();
    return composeCourse(geo, {
        title: "Windworks",
        subtitle: "Morph showcase: updrafts, smash gates & crosswinds",
        mood: MOOD_WINDWORKS,
        startS: m.startS!,
        finishS: m.finishS!,
        medal: { platinum: 19.5, gold: 22.5, silver: 32.0, bronze: 48.0 },
        checkpoints: [m.cp1!, m.cp2!, m.cp3!, m.cp4!],
        stars: [
            { s: m.star0!, lateral: 0.0, lift: 2.05 },
            { s: m.star1!, lateral: 0.0, lift: 0.72 },
            { s: m.star2!, lateral: 0.0, lift: 1.75 },
            { s: m.star3!, lateral: 0.0, lift: 0.75 },
            { s: m.star4!, lateral: 0.0, lift: 0.82 },
        ],
        boosts: [
            { s0: m.boost1!, s1: m.boost1! + 3.4 },
            { s0: m.boost2!, s1: m.boost2! + 3.2 },
        ],
        bumpers: [
            { s: m.bumper0!, lateral: -0.33, radius: 0.16 },
            { s: m.bumper1!, lateral: 0.33, radius: 0.16 },
            { s: m.bumper2!, lateral: -0.33, radius: 0.16 },
        ],
        jumpPads: [],
        sweepers: [{ s: m.sw0!, speed: 2.25, phase: 0.0, maxAngleDeg: 22 }],
        boostRings: [
            { s: m.ring0!, lift: 1.9, radius: 1.15 },
            { s: m.ring1!, lift: 1.6, radius: 1.15 },
        ],
        iceZones: [{ s0: m.ice0s!, s1: m.ice0e! }],
        platforms: [{ s: m.plat0!, len: 3.7, width: 1.92, amp: 0.85, speed: 1.25, phase: 0.0, axis: "lateral" }],
        updrafts: [
            { s: m.updraft0!, radius: 1.85, height: 4.5, liftForce: 26.5 },
            { s: m.updraft1!, radius: 1.85, height: 4.4, liftForce: 28.0 },
        ],
        smashWalls: [
            { s: m.smash0!, lateral: 0, width: 1.48, height: 1.2 },
            { s: m.smash1!, lateral: 0, width: 1.48, height: 1.2 },
        ],
        crosswinds: [
            { s0: m.wind0s!, s1: m.wind0e!, dir: 1, strength: 9.0 },
            { s0: m.wind1s!, s1: m.wind1e!, dir: -1, strength: 9.0 },
            { s0: m.wind2s!, s1: m.wind2e!, dir: 1, strength: 7.5 },
        ],
    });
}

export const skyrail: Course = createSkyrail();
export const sunspire: Course = createSunspire();
export const cloudbreak: Course = createCloudbreak();
export const frostpeak: Course = createFrostpeak();
export const lantern: Course = createLantern();
export const stormfront: Course = createStormfront();
export const windworks: Course = createWindworks();

export const COURSES: Course[] = [skyrail, sunspire, cloudbreak, frostpeak, lantern, stormfront, windworks];

let activeCourse: Course = skyrail;

export function currentCourse(): Course {
    return activeCourse;
}

export function getCourseById(id: string): Course {
    for (const c of COURSES) {
        if (c.id === id) {
            return c;
        }
    }
    return skyrail;
}

export function setCourse(id: string): Course {
    activeCourse = getCourseById(id);
    return activeCourse;
}
