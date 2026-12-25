import { Object3D, Vector2, Vector3 } from "three";
import { task } from "clay";
import * as s from "clay/modeling";
import type { TrackGeometry } from "../src/track/geometry";

// Palette indexes shared with course.ts (COL_CREAM, COL_CORAL, COL_TEAL, COL_SUN, COL_MINT, COL_LILAC).
const TRACK_PALETTE: number[] = [0xf7ecd4, 0xf0805c, 0x36a9bd, 0xf6c453, 0x8fd3a2, 0xb79ae8];

/** World (three, Y up) -> model space (Z up). */
function toModel(p: Vector3): Vector3 {
    return new Vector3(p.x, -p.z, p.y);
}

/** Open ceramic flume cross-section: floor at y = 0, inward lip at +-0.50 narrows the top. */
function channelProfile(): s.Profile {
    const F = 0.46;
    const W = 0.6;
    const R = 0.7;
    const TX = 0.36;
    const OX = 0.42;
    const LIP = 0.5;
    const B = 0.48;
    const U = -0.12;
    const pts: Vector2[] = [
        new Vector2(-F, 0),
        new Vector2(-(F + 0.05), 0.07),
        new Vector2(-(W - 0.005), 0.22),
        new Vector2(-W, TX),
        new Vector2(-LIP, OX - 0.02),
        new Vector2(-R, OX),
        new Vector2(-(R - 0.025), 0.24),
        new Vector2(-(B + 0.09), 0.03),
        new Vector2(-B, U),
        new Vector2(B, U),
        new Vector2(B + 0.09, 0.03),
        new Vector2(R - 0.025, 0.24),
        new Vector2(R, OX),
        new Vector2(LIP, OX - 0.02),
        new Vector2(W, TX),
        new Vector2(W - 0.005, 0.22),
        new Vector2(F + 0.05, 0.07),
        new Vector2(F, 0),
    ];
    return s.poly(pts);
}

/** Deep half-pipe trough used for spiral sections (same point count so lofts blend cleanly). */
function troughProfile(): s.Profile {
    const F = 0.46;
    const B = 0.48;
    const U = -0.12;
    const pts: Vector2[] = [
        new Vector2(-F, 0),
        new Vector2(-(F + 0.05), 0.08),
        new Vector2(-0.63, 0.24),
        new Vector2(-0.77, 0.64),
        new Vector2(-0.52, 0.95),
        new Vector2(-0.9, 0.78),
        new Vector2(-0.83, 0.38),
        new Vector2(-0.62, 0.03),
        new Vector2(-B, U),
        new Vector2(B, U),
        new Vector2(0.62, 0.03),
        new Vector2(0.83, 0.38),
        new Vector2(0.9, 0.78),
        new Vector2(0.52, 0.95),
        new Vector2(0.77, 0.64),
        new Vector2(0.63, 0.24),
        new Vector2(F + 0.05, 0.08),
        new Vector2(F, 0),
    ];
    return s.poly(pts);
}

/** Slim brass keel below the flume. */
function keelProfile(): s.Profile {
    const pts: Vector2[] = [
        new Vector2(-0.34, -0.1),
        new Vector2(0.34, -0.1),
        new Vector2(0.3, -0.2),
        new Vector2(0.07, -0.34),
        new Vector2(-0.07, -0.34),
        new Vector2(-0.3, -0.2),
    ];
    return s.poly(pts);
}

function frameAt(points: Vector3[], j: number): s.Frame {
    const a = points[Math.max(0, j - 1)]!;
    const b = points[Math.min(points.length - 1, j + 1)]!;
    const t = toModel(b.clone().sub(a));
    if (t.lengthSq() < 1e-9) {
        t.set(1, 0, 0);
    } else {
        t.normalize();
    }
    return new s.Frame(toModel(points[j]!), t, new Vector3(0, 0, 1));
}

const SLICE_POINTS = 64;

/** Bakes one Course into a single glTF root with hidden `col_*` collider runs and coloured visual pieces. */
export async function bakeCourse(course: TrackGeometry): Promise<Object3D> {
    s.units("m");
    s.detail(10);
    const base = channelProfile();
    const trough = troughProfile();
    const keel = keelProfile();

    // Find the spiral piece (if any) whose middle falls inside lowCeiling.
    let helixId = -1;
    let helixS0 = 0;
    let helixS1 = 0;
    for (const piece of course.pieces) {
        const mid = (piece.s0 + piece.s1) * 0.5;
        for (const span of course.lowCeiling) {
            if (mid > span.s0 && mid < span.s1) {
                helixId = piece.id;
                helixS0 = piece.s0;
                helixS1 = piece.s1;
            }
        }
    }
    const inSpiral = (sPos: number): boolean => helixId >= 0 && sPos >= helixS0 && sPos <= helixS1;

    const chunks: s.Part[] = [];
    let pending: s.Part[] = [];
    let chunkIndex = 0;

    async function flush(): Promise<void> {
        if (pending.length === 0) {
            return;
        }
        chunks.push(s.group(`chunk_${chunkIndex}`, ...pending));
        chunkIndex += 1;
        pending = [];
        await task.wait(0.01);
    }

    async function loftInSlices(namePrefix: string, points: Vector3[], profiles: s.Profile[], brass: boolean, color: number, metallic: number): Promise<void> {
        let slice = 0;
        let start = 0;
        while (start < points.length - 1) {
            const end = Math.min(points.length - 1, start + SLICE_POINTS);
            const sections: s.Profile[] = [];
            for (let j = start; j <= end; j += 1) {
                sections.push(s.atProfile(profiles[j]!, { on: frameAt(points, j) }));
            }
            const part = s.loft(`${namePrefix}_s${slice}`, sections);
            if (brass) {
                s.material(part, "metal", { color, roughness: 0.34, metallic, repeat: 0.5 });
            } else {
                s.material(part, "ceramic", { color, roughness: 0.32, repeat: 0.45 });
            }
            pending.push(part);
            await flush();
            slice += 1;
            start = end;
        }
    }

    // 1) Continuous collider runs across joints.
    const runs: Vector3[][] = [];
    const runCoords: number[][] = [];
    let run: Vector3[] = [];
    let coords: number[] = [];
    for (const piece of course.pieces) {
        const pts = piece.points;
        if (pts.length < 2) {
            continue;
        }
        const local: number[] = [];
        let acc = piece.s0;
        for (let j = 0; j < pts.length; j += 1) {
            if (j > 0) {
                acc += pts[j]!.distanceTo(pts[j - 1]!);
            }
            local.push(acc);
        }
        if (run.length === 0) {
            run = pts.slice();
            coords = local.slice();
        } else if (run[run.length - 1]!.distanceTo(pts[0]!) < 1e-3) {
            for (let j = 1; j < pts.length; j += 1) {
                run.push(pts[j]!);
                coords.push(local[j]!);
            }
        } else {
            runs.push(run);
            runCoords.push(coords);
            run = pts.slice();
            coords = local.slice();
        }
    }
    if (run.length > 0) {
        runs.push(run);
        runCoords.push(coords);
    }
    for (let r = 0; r < runs.length; r += 1) {
        const runPts = runs[r]!;
        const runS = runCoords[r]!;
        const profiles: s.Profile[] = [];
        for (let f = 0; f < runPts.length; f += 1) {
            profiles.push(inSpiral(runS[f]!) ? trough : base);
        }
        await loftInSlices(`col_r${r}`, runPts, profiles, false, 0xf7ecd4, 0);
    }

    // 2) Visual coloured flumes & brass keels.
    for (const piece of course.pieces) {
        const pts = piece.points;
        if (pts.length < 2) {
            continue;
        }
        const color = TRACK_PALETTE[piece.colorIndex] ?? 0xf7ecd4;
        const bodyProfile = piece.id === helixId ? trough : base;
        const bodyProfiles: s.Profile[] = [];
        const keelProfiles: s.Profile[] = [];
        for (let j = 0; j < pts.length; j += 1) {
            bodyProfiles.push(bodyProfile);
            keelProfiles.push(keel);
        }
        await loftInSlices(`vis_p${piece.id}`, pts, bodyProfiles, false, color, 0);
        await loftInSlices(`keel_p${piece.id}`, pts, keelProfiles, true, 0xe0a94b, 0.28);
    }
    await flush();
    return s.group(course.id, ...chunks).mesh;
}
