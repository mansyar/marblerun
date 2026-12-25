import {
    buildCloudbreakGeometry,
    buildSkyrailGeometry,
    buildSunspireGeometry,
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
    });
}

export const skyrail: Course = createSkyrail();
export const sunspire: Course = createSunspire();
export const cloudbreak: Course = createCloudbreak();

export const COURSES: Course[] = [skyrail, sunspire, cloudbreak];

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
