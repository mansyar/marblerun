import { Vector3 } from "three";

/** Elevation curve applied across one track piece. t goes 0..1 from start to end. */
export type Ease = "linear" | "smooth" | "late" | "early";

export type PieceDef = {
    id: number;
    points: Vector3[];
    colorIndex: number;
    /** Arc-length range covered by this piece. */
    s0: number;
    s1: number;
};

export type RawSample = {
    p: Vector3;
    onTrack: boolean;
};

export type CenterSample = {
    s: number;
    x: number;
    y: number;
    z: number;
    tx: number;
    ty: number;
    tz: number;
};

export type GapDef = {
    s0: number;
    s1: number;
};

export type Span = {
    s0: number;
    s1: number;
};

/** Pure track geometry consumed by the offline glTF baker (kept free of props, medals and moods). */
export type TrackGeometry = {
    id: string;
    pieces: PieceDef[];
    samples: CenterSample[];
    length: number;
    gaps: GapDef[];
    lowCeiling: Span[];
};

const SAMPLE_STEP = 0.25;
const DEG = Math.PI / 180;
/** Distance between centerline samples in metres. */
export const COURSE_STEP = SAMPLE_STEP;

// Material palette indexes shared with the world builder.
export const COL_CREAM = 0;
export const COL_CORAL = 1;
export const COL_TEAL = 2;
export const COL_SUN = 3;
export const COL_MINT = 4;
export const COL_LILAC = 5;

export function easeValue(ease: Ease, t: number): number {
    switch (ease) {
        case "smooth":
            return t * t * (3 - 2 * t);
        case "late":
            return t * t;
        case "early":
            return 1 - (1 - t) * (1 - t);
        case "linear":
            return t;
        default:
            return t;
    }
}

export class GeometryBuilder {
    readonly pos: Vector3;
    theta = 0;
    s = 0;
    private nextId = 0;
    private readonly raw: RawSample[] = [];
    private readonly pieceDefs: PieceDef[] = [];
    private readonly gapDefs: GapDef[] = [];
    private readonly lowDefs: Span[] = [];

    constructor(startY: number) {
        this.pos = new Vector3(0, startY, 0);
    }

    private addPiece(pts: Vector3[], colorIndex: number): void {
        const startIndex = this.raw.length === 0 ? 0 : 1;
        let added = 0;
        for (let i = 0; i < pts.length; i += 1) {
            if (i >= startIndex) {
                this.raw.push({ p: pts[i]!, onTrack: true });
                if (i > startIndex) {
                    added += pts[i]!.distanceTo(pts[i - 1]!);
                }
            }
        }
        let pieceLen = 0;
        for (let i = 1; i < pts.length; i += 1) {
            pieceLen += pts[i]!.distanceTo(pts[i - 1]!);
        }
        const sStart = this.s;
        this.s += added;
        this.pieceDefs.push({ id: this.nextId, points: pts, colorIndex, s0: sStart, s1: sStart + pieceLen });
        this.nextId += 1;
    }

    straight(len: number, dy: number, ease: Ease, colorIndex: number): this {
        const steps = Math.max(1, Math.ceil(len / 0.5));
        const fx = Math.cos(this.theta);
        const fz = -Math.sin(this.theta);
        const pts: Vector3[] = [];
        for (let i = 0; i <= steps; i += 1) {
            const t = i / steps;
            pts.push(new Vector3(this.pos.x + fx * len * t, this.pos.y + dy * easeValue(ease, t), this.pos.z + fz * len * t));
        }
        this.addPiece(pts, colorIndex);
        this.pos.copy(pts[pts.length - 1]!);
        return this;
    }

    /** Arc turn. Positive degrees turn left, negative turn right. */
    arc(sweepDeg: number, radius: number, dy: number, ease: Ease, colorIndex: number): this {
        const sweep = sweepDeg * DEG;
        const steps = Math.max(4, Math.ceil(Math.abs(sweepDeg) / 9));
        const lx = -Math.sin(this.theta);
        const lz = -Math.cos(this.theta);
        const side = sweep >= 0 ? 1 : -1;
        const cx = this.pos.x + lx * radius * side;
        const cz = this.pos.z + lz * radius * side;
        const r0x = this.pos.x - cx;
        const r0z = this.pos.z - cz;
        const pts: Vector3[] = [];
        for (let i = 0; i <= steps; i += 1) {
            const t = i / steps;
            const a = sweep * t;
            const rx = r0x * Math.cos(a) + r0z * Math.sin(a);
            const rz = -r0x * Math.sin(a) + r0z * Math.cos(a);
            pts.push(new Vector3(cx + rx, this.pos.y + dy * easeValue(ease, t), cz + rz));
        }
        this.addPiece(pts, colorIndex);
        this.pos.copy(pts[pts.length - 1]!);
        this.theta += sweep;
        return this;
    }

    /** Empty air gap with no track geometry. */
    gap(len: number, dy: number): this {
        const fx = Math.cos(this.theta);
        const fz = -Math.sin(this.theta);
        if (this.raw.length > 0) {
            this.raw[this.raw.length - 1]!.onTrack = false;
        }
        this.gapDefs.push({ s0: this.s, s1: this.s + len });
        const start = this.pos.clone();
        const steps = Math.max(1, Math.ceil(len / 0.5));
        for (let i = 1; i <= steps; i += 1) {
            const t = i / steps;
            const p = new Vector3(start.x + fx * len * t, start.y + dy * t, start.z + fz * len * t);
            this.raw.push({ p, onTrack: false });
            this.s += p.distanceTo(this.raw[this.raw.length - 2]!.p);
        }
        this.pos.copy(this.raw[this.raw.length - 1]!.p);
        return this;
    }

    lowCeiling(s0: number, s1: number): this {
        this.lowDefs.push({ s0, s1 });
        return this;
    }

    build(id: string): TrackGeometry {
        const raw = this.raw;
        const segLen: number[] = [];
        let total = 0;
        for (let i = 1; i < raw.length; i += 1) {
            const d = raw[i]!.p.distanceTo(raw[i - 1]!.p);
            segLen.push(d);
            total += d;
        }
        const count = Math.max(1, Math.floor(total / SAMPLE_STEP));
        const samples: CenterSample[] = [];
        let seg = 0;
        let segStart = 0;
        for (let k = 0; k <= count; k += 1) {
            const target = k === count ? total : k * SAMPLE_STEP;
            while (seg < segLen.length - 1 && segStart + segLen[seg]! < target) {
                segStart += segLen[seg]!;
                seg += 1;
            }
            const a = raw[seg]!.p;
            const b = raw[seg + 1]!.p;
            const d = Math.max(1e-6, segLen[seg]!);
            const t = Math.max(0, Math.min(1, (target - segStart) / d));
            let tx = (b.x - a.x) / d;
            let ty = (b.y - a.y) / d;
            let tz = (b.z - a.z) / d;
            const tl = Math.max(1e-6, Math.hypot(tx, ty, tz));
            tx /= tl;
            ty /= tl;
            tz /= tl;
            samples.push({ s: target, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, tx, ty, tz });
        }
        return {
            id,
            pieces: this.pieceDefs,
            samples,
            length: total,
            gaps: this.gapDefs,
            lowCeiling: this.lowDefs,
        };
    }
}

export function sampleAt(course: { samples: CenterSample[] }, s: number): CenterSample {
    const samples = course.samples;
    const first = samples[0]!;
    const last = samples[samples.length - 1]!;
    if (s <= first.s) {
        return first;
    }
    if (s >= last.s) {
        return last;
    }
    let lo = 0;
    let hi = samples.length - 1;
    while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (samples[mid]!.s <= s) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    const a = samples[lo]!;
    const b = samples[hi]!;
    const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
    let tx = a.tx + (b.tx - a.tx) * t;
    let ty = a.ty + (b.ty - a.ty) * t;
    let tz = a.tz + (b.tz - a.tz) * t;
    const tl = Math.max(1e-6, Math.hypot(tx, ty, tz));
    tx /= tl;
    ty /= tl;
    tz /= tl;
    return {
        s,
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
        tx,
        ty,
        tz,
    };
}

/** Flat (horizontal) forward direction at arc length s, written into target. */
export function flatForwardAt(course: { samples: CenterSample[] }, s: number, target: Vector3): Vector3 {
    const sm = sampleAt(course, s);
    return target.set(sm.tx, 0, sm.tz).normalize();
}

/** Right-hand direction (flat) at arc length s, written into target. */
export function flatRightAt(course: { samples: CenterSample[] }, s: number, target: Vector3): Vector3 {
    const sm = sampleAt(course, s);
    return target.set(-sm.tz, 0, sm.tx).normalize();
}

/** World point at arc length s, offset to the right of travel and lifted up. */
export function trackPoint(course: { samples: CenterSample[] }, s: number, right: number, lift: number): Vector3 {
    const sm = sampleAt(course, s);
    const fl = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
    const rx = -sm.tz / fl;
    const rz = sm.tx / fl;
    return new Vector3(sm.x + rx * right, sm.y + lift, sm.z + rz * right);
}

// ---------------------------------------------------------------------------
// Baked track geometries (only changes here require re-baking assets/models).
// ---------------------------------------------------------------------------

export function buildSkyrailGeometry(): { geo: TrackGeometry; marks: Record<string, number> } {
    const b = new GeometryBuilder(15);
    const m: Record<string, number> = {};
    m.startS = 1.2;

    b.straight(5.6, 0, "linear", COL_CREAM);
    m.star0 = b.s + 1.5;
    b.arc(40, 6.0, -0.5, "linear", COL_CREAM);
    m.bumper0 = b.s + 2.8;
    b.straight(6.0, -1.0, "linear", COL_CREAM);
    b.arc(-40, 6.0, -0.4, "linear", COL_CORAL);

    m.boost1 = b.s + 0.35;
    b.straight(4.0, -0.2, "linear", COL_CORAL);
    b.straight(2.5, 0.8, "late", COL_SUN);
    m.star1 = b.s + 1.85;
    b.gap(3.4, -0.55);

    m.jp0 = b.s + 2.0;
    b.straight(6.6, -1.5, "early", COL_SUN);
    m.cp1 = b.s + 0.25;
    b.straight(4.0, -0.5, "linear", COL_CREAM);

    m.helixStart = b.s;
    m.cp2 = b.s - 0.9;
    m.bumper1 = b.s + 14.0;
    m.bumper2 = b.s + 30.0;
    m.star2 = b.s + 24.0;
    b.arc(540, 4.2, -3.6, "smooth", COL_TEAL);
    b.lowCeiling(m.helixStart - 0.6, b.s + 0.4);

    m.cp3 = b.s + 0.6;
    m.sw0 = b.s + 2.8;
    b.straight(4.5, -0.4, "linear", COL_MINT);
    b.arc(36, 5.0, -0.3, "linear", COL_MINT);
    m.bumper3 = b.s + 2.2;
    b.straight(4.5, -0.5, "linear", COL_MINT);
    b.arc(-36, 5.0, -0.3, "linear", COL_MINT);
    m.star3 = b.s + 1.9;
    b.straight(3.5, -0.3, "linear", COL_MINT);
    b.arc(36, 5.0, -0.3, "linear", COL_SUN);
    m.sw1 = b.s + 2.0;
    b.straight(4.0, -0.4, "linear", COL_SUN);
    b.arc(-36, 5.0, -0.2, "linear", COL_SUN);

    m.cp4 = b.s + 0.15;
    b.straight(8.0, -3.2, "smooth", COL_SUN);
    m.boost2 = b.s + 0.7;
    b.straight(6.0, -0.6, "linear", COL_CREAM);
    b.arc(50, 5.0, -0.4, "linear", COL_CORAL);
    m.star4 = b.s + 1.5;

    m.finishS = b.s + 5.2;
    b.straight(12.0, -0.4, "linear", COL_CREAM);

    return { geo: b.build("skyrail"), marks: m };
}

export function buildSunspireGeometry(): { geo: TrackGeometry; marks: Record<string, number> } {
    const b = new GeometryBuilder(16);
    const m: Record<string, number> = {};
    m.startS = 1.2;

    b.straight(5.4, 0, "linear", COL_CREAM);
    m.bumper0 = b.s + 2.4;
    m.bumper1 = b.s + 6.4;
    b.straight(9.0, -1.5, "smooth", COL_SUN);
    m.star0 = b.s - 2.0;

    b.arc(-120, 6.2, -1.2, "smooth", COL_CORAL);
    m.cp1 = b.s + 0.4;
    m.boost1 = b.s + 0.8;
    b.straight(5.5, -0.4, "linear", COL_CORAL);
    b.straight(2.6, 0.35, "late", COL_SUN);
    m.star1 = b.s + 1.5;
    b.gap(3.0, -0.45);

    m.jp0 = b.s + 4.4;
    b.straight(6.4, -0.35, "early", COL_LILAC);
    b.gap(2.6, -0.65);
    b.straight(7.5, -1.1, "early", COL_CREAM);
    m.cp2 = b.s + 0.3;

    m.helixStart = b.s;
    m.bumper2 = b.s + 9.0;
    m.star2 = b.s + 13.0;
    b.arc(270, 4.6, -2.5, "smooth", COL_LILAC);
    b.lowCeiling(m.helixStart - 0.6, b.s + 0.4);

    m.cp3 = b.s + 0.5;
    m.sw0 = b.s + 2.8;
    b.straight(5.6, -0.7, "linear", COL_CORAL);
    b.arc(45, 5.2, -0.5, "linear", COL_SUN);
    m.bumper3 = b.s + 2.4;
    b.straight(5.0, -0.9, "linear", COL_SUN);
    b.arc(-45, 5.2, -0.5, "linear", COL_CORAL);
    m.star3 = b.s + 2.2;
    m.sw1 = b.s + 2.2;
    b.straight(5.0, -0.6, "linear", COL_CREAM);

    m.cp4 = b.s + 0.3;
    b.straight(7.5, -2.8, "smooth", COL_SUN);
    m.boost2 = b.s + 0.6;
    b.straight(5.5, -0.4, "linear", COL_CORAL);
    m.star4 = b.s + 1.8;

    m.finishS = b.s + 5.8;
    b.straight(12.5, -0.3, "linear", COL_CREAM);

    return { geo: b.build("sunspire"), marks: m };
}

export function buildCloudbreakGeometry(): { geo: TrackGeometry; marks: Record<string, number> } {
    const b = new GeometryBuilder(17);
    const m: Record<string, number> = {};
    m.startS = 1.2;

    b.straight(5.0, 0, "linear", COL_LILAC);
    b.straight(7.5, -2.8, "smooth", COL_TEAL);
    m.boost1 = b.s + 0.4;
    b.straight(4.6, -0.3, "linear", COL_MINT);
    m.sw0 = b.s + 1.4;
    b.straight(3.2, 0.5, "late", COL_LILAC);
    m.star0 = b.s + 1.6;
    b.gap(3.2, -0.55);

    b.straight(6.2, -1.2, "early", COL_CREAM);
    m.cp1 = b.s + 0.25;
    b.arc(-42, 5.2, -0.4, "linear", COL_TEAL);
    m.bumper0 = b.s + 2.2;
    b.straight(4.8, -0.6, "linear", COL_MINT);
    b.arc(42, 5.2, -0.4, "linear", COL_TEAL);
    m.bumper1 = b.s + 2.2;
    m.star1 = b.s + 2.4;
    b.straight(4.8, -0.6, "linear", COL_LILAC);
    m.bumper2 = b.s + 2.0;
    b.straight(4.2, -0.5, "linear", COL_MINT);

    m.jp0 = b.s + 1.8;
    b.straight(6.2, -1.1, "linear", COL_CREAM);
    m.cp2 = b.s + 0.3;

    m.helixStart = b.s;
    m.bumper3 = b.s + 11.0;
    m.star2 = b.s + 14.0;
    b.arc(-360, 4.3, -3.2, "smooth", COL_LILAC);
    b.lowCeiling(m.helixStart - 0.6, b.s + 0.4);

    m.cp3 = b.s + 0.5;
    m.sw1 = b.s + 2.5;
    b.straight(5.8, -0.5, "linear", COL_TEAL);
    m.sw2 = b.s + 2.6;
    b.straight(5.8, -0.6, "linear", COL_MINT);
    m.star3 = b.s - 2.0;

    m.cp4 = b.s + 0.3;
    b.straight(8.0, -3.0, "smooth", COL_LILAC);
    m.boost2 = b.s + 0.6;
    b.straight(5.4, -0.4, "linear", COL_TEAL);
    b.arc(-40, 5.4, -0.3, "linear", COL_MINT);
    m.star4 = b.s + 1.6;

    m.finishS = b.s + 5.6;
    b.straight(12.0, -0.3, "linear", COL_CREAM);

    return { geo: b.build("cloudbreak"), marks: m };
}

export function buildFrostpeakGeometry(): { geo: TrackGeometry; marks: Record<string, number> } {
    const b = new GeometryBuilder(18);
    const m: Record<string, number> = {};
    m.startS = 1.2;

    b.straight(5.2, 0, "linear", COL_CREAM);
    m.ice0s = b.s;
    m.star0 = b.s + 3.2;
    b.arc(65, 6.4, -1.4, "smooth", COL_TEAL);
    m.ice0e = b.s;

    m.boost1 = b.s + 0.35;
    b.straight(4.2, -0.25, "linear", COL_MINT);
    b.straight(2.6, 0.65, "late", COL_SUN);
    m.ring0 = b.s + 1.8;
    m.star1 = b.s + 1.8;
    b.gap(3.6, -0.55);

    m.jp0 = b.s + 1.9;
    b.straight(6.6, -1.0, "early", COL_CREAM);
    m.cp1 = b.s + 0.3;
    m.jp1 = b.s + 2.4;
    b.straight(5.8, -0.7, "linear", COL_MINT);
    m.cp2 = b.s + 0.25;

    m.helixStart = b.s;
    m.bumper0 = b.s + 10.5;
    m.bumper1 = b.s + 22.0;
    m.star2 = b.s + 16.5;
    b.arc(-450, 4.4, -3.5, "smooth", COL_TEAL);
    b.lowCeiling(m.helixStart - 0.6, b.s + 0.4);

    m.cp3 = b.s + 0.5;
    m.ice1s = b.s + 0.8;
    m.sw0 = b.s + 2.6;
    b.straight(5.4, -0.5, "linear", COL_CREAM);
    b.arc(38, 5.4, -0.4, "linear", COL_MINT);
    m.bumper2 = b.s + 2.2;
    b.straight(5.0, -0.5, "linear", COL_TEAL);
    m.sw1 = b.s + 2.2;
    m.star3 = b.s + 3.4;
    b.arc(-38, 5.4, -0.4, "linear", COL_MINT);
    m.ice1e = b.s;

    m.cp4 = b.s + 0.2;
    b.straight(8.0, -3.4, "smooth", COL_TEAL);
    m.boost2 = b.s + 0.6;
    b.straight(4.6, -0.3, "linear", COL_MINT);
    b.straight(2.4, 0.45, "late", COL_SUN);
    m.ring1 = b.s + 1.4;
    m.star4 = b.s + 1.4;
    b.gap(2.8, -0.5);

    m.finishS = b.s + 5.8;
    b.straight(12.5, -0.3, "linear", COL_CREAM);

    return { geo: b.build("frostpeak"), marks: m };
}

export function buildLanternGeometry(): { geo: TrackGeometry; marks: Record<string, number> } {
    const b = new GeometryBuilder(16);
    const m: Record<string, number> = {};
    m.startS = 1.2;

    b.straight(5.4, 0, "linear", COL_CREAM);
    b.arc(-50, 6.2, -0.9, "smooth", COL_CORAL);
    m.bumper0 = b.s - 2.6;
    m.boost1 = b.s + 0.35;
    b.straight(4.2, -0.2, "linear", COL_SUN);
    m.star0 = b.s + 1.5;
    m.plat0 = b.s + 2.0;
    b.gap(4.0, -0.15);

    b.straight(5.6, -0.7, "early", COL_CREAM);
    m.cp1 = b.s + 0.3;
    b.arc(45, 5.8, -0.6, "linear", COL_SUN);
    m.cp2 = b.s + 0.25;

    m.helixStart = b.s;
    m.bumper1 = b.s + 10.5;
    m.star1 = b.s + 14.5;
    b.arc(360, 4.4, -3.2, "smooth", COL_LILAC);
    b.lowCeiling(m.helixStart - 0.6, b.s + 0.4);

    m.cp3 = b.s + 0.5;
    m.jp0 = b.s + 1.8;
    b.straight(4.4, -0.2, "linear", COL_CORAL);
    b.straight(2.4, 0.55, "late", COL_SUN);
    m.ring0 = b.s + 1.7;
    m.star2 = b.s + 1.7;
    b.gap(3.4, -0.5);

    b.straight(6.0, -0.9, "early", COL_CREAM);
    m.ice0s = b.s;
    m.sw0 = b.s + 2.2;
    b.straight(5.2, -0.6, "linear", COL_SUN);
    m.sw1 = b.s + 2.4;
    m.star3 = b.s + 3.2;
    b.straight(5.4, -0.6, "linear", COL_CORAL);
    m.ice0e = b.s;

    m.cp4 = b.s + 0.2;
    b.straight(8.0, -3.2, "smooth", COL_LILAC);
    m.boost2 = b.s + 0.6;
    b.straight(5.2, -0.4, "linear", COL_SUN);
    m.star4 = b.s + 1.8;
    m.finishS = b.s + 5.6;
    b.straight(12.2, -0.3, "linear", COL_CREAM);

    return { geo: b.build("lantern"), marks: m };
}

export function buildStormfrontGeometry(): { geo: TrackGeometry; marks: Record<string, number> } {
    const b = new GeometryBuilder(17);
    const m: Record<string, number> = {};
    m.startS = 1.2;

    b.straight(5.2, 0, "linear", COL_TEAL);
    m.ice0s = b.s;
    m.star0 = b.s + 3.0;
    b.straight(7.2, -2.0, "smooth", COL_LILAC);
    m.ice0e = b.s;

    m.boost1 = b.s + 0.35;
    b.straight(4.2, -0.2, "linear", COL_TEAL);
    b.straight(2.6, 0.6, "late", COL_MINT);
    m.ring0 = b.s + 1.8;
    m.star1 = b.s + 1.8;
    b.gap(3.6, -0.5);

    b.straight(5.2, -0.6, "early", COL_CREAM);
    m.cp1 = b.s + 0.3;
    m.plat0 = b.s + 2.1;
    b.gap(4.2, -0.2);

    b.straight(5.8, -0.7, "early", COL_TEAL);
    m.cp2 = b.s + 0.3;
    b.arc(-44, 5.4, -0.45, "linear", COL_MINT);
    m.bumper0 = b.s + 2.0;
    b.straight(4.6, -0.6, "linear", COL_TEAL);
    m.bumper1 = b.s + 2.0;
    b.arc(44, 5.4, -0.45, "linear", COL_LILAC);

    m.helixStart = b.s;
    m.bumper2 = b.s + 10.0;
    m.star2 = b.s + 14.0;
    b.arc(-360, 4.3, -3.3, "smooth", COL_TEAL);
    b.lowCeiling(m.helixStart - 0.6, b.s + 0.4);

    m.cp3 = b.s + 0.5;
    m.ice1s = b.s + 0.6;
    m.sw0 = b.s + 2.2;
    b.straight(5.4, -0.5, "linear", COL_MINT);
    m.sw1 = b.s + 2.6;
    m.star3 = b.s + 3.2;
    b.straight(5.6, -0.6, "linear", COL_TEAL);
    m.ice1e = b.s;

    m.cp4 = b.s + 0.25;
    b.straight(8.2, -3.4, "smooth", COL_LILAC);
    m.boost2 = b.s + 0.6;
    b.straight(4.4, -0.3, "linear", COL_TEAL);
    b.straight(2.4, 0.45, "late", COL_MINT);
    m.ring1 = b.s + 1.4;
    m.star4 = b.s + 1.4;
    b.gap(2.8, -0.45);

    m.finishS = b.s + 5.6;
    b.straight(12.4, -0.3, "linear", COL_CREAM);

    return { geo: b.build("stormfront"), marks: m };
}

export function buildWindworksGeometry(): { geo: TrackGeometry; marks: Record<string, number> } {
    const b = new GeometryBuilder(16);
    const m: Record<string, number> = {};
    m.startS = 1.2;

    // Launch into Updraft Canyon (Bubble floats straight through Turbo Ring 0 + Star 0).
    b.straight(5.4, 0, "linear", COL_CREAM);
    b.arc(-45, 6.0, -0.8, "smooth", COL_SUN);
    m.boost1 = b.s + 0.3;
    b.straight(4.2, -0.2, "linear", COL_CORAL);
    b.straight(2.6, 0.65, "late", COL_SUN);
    m.updraft0 = b.s + 2.1;
    m.ring0 = b.s + 2.2;
    m.star0 = b.s + 2.2;
    b.gap(4.2, -0.25);

    // Landing into full-width Smash Gate 1 (Lead shatters cleanly into Star 1).
    m.smash0 = b.s + 3.0;
    m.star1 = b.s + 4.4;
    b.straight(7.0, -0.85, "early", COL_CREAM);
    m.cp1 = b.s + 0.3;

    // Crosswind Viaduct (Lead holds line effortlessly; Bubble drifts wide).
    m.wind0s = b.s + 0.4;
    m.bumper0 = b.s + 3.4;
    b.straight(6.5, -0.5, "linear", COL_TEAL);
    m.wind0e = b.s;
    m.wind1s = b.s;
    b.arc(36, 6.2, -0.5, "smooth", COL_SUN);
    m.bumper1 = b.s + 2.8;
    b.straight(6.4, -0.6, "linear", COL_TEAL);
    m.wind1e = b.s;
    m.cp2 = b.s + 0.3;

    // Plunge-to-Soar Drop: dive heavy as Lead, swap to Bubble off the lip.
    b.straight(8.5, -3.5, "smooth", COL_CORAL);
    b.straight(2.6, 0.7, "late", COL_SUN);
    m.updraft1 = b.s + 2.2;
    m.ring1 = b.s + 2.2;
    m.star2 = b.s + 2.2;
    b.gap(4.4, -0.35);

    b.straight(6.2, -0.85, "early", COL_CREAM);
    m.cp3 = b.s + 0.3;

    // Brass-and-sky Helix.
    m.helixStart = b.s;
    m.bumper2 = b.s + 10.5;
    m.star3 = b.s + 14.5;
    b.arc(360, 4.4, -3.3, "smooth", COL_SUN);
    b.lowCeiling(m.helixStart - 0.6, b.s + 0.4);

    m.cp4 = b.s + 0.4;
    // Ice strip into full-width Smash Gate 2 & boost pad.
    m.ice0s = b.s + 0.6;
    m.sw0 = b.s + 2.4;
    m.smash1 = b.s + 5.2;
    b.straight(6.8, -0.65, "linear", COL_TEAL);
    m.ice0e = b.s;
    m.boost2 = b.s + 0.5;
    b.straight(4.6, -0.3, "linear", COL_CORAL);

    // Moving bridge in crosswind into the finish arch.
    m.wind2s = b.s - 0.4;
    m.plat0 = b.s + 2.0;
    b.gap(4.0, -0.2);
    m.wind2e = b.s + 2.2;
    b.straight(5.4, -0.5, "early", COL_CREAM);
    m.star4 = b.s - 2.0;

    m.finishS = b.s + 5.6;
    b.straight(12.5, -0.3, "linear", COL_CREAM);

    return { geo: b.build("windworks"), marks: m };
}
