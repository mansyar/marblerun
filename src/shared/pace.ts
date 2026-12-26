import type { CenterSample } from "../track/course";
import { sampleAt } from "../track/geometry";

export const GHOST_SAMPLE_DT = 0.1;
export const GHOST_STRIDE = 7;

export type PaceKind = "gold" | "platinum";
export type PacePreference = "auto" | "gold" | "platinum" | "off";

function round3(n: number): number {
    return Math.round(n * 1000) / 1000;
}

/**
 * Generates a smooth synthetic 10 Hz ghost rolling along the course spline
 * from startS to finishS in targetTime seconds, plus matching 0..1 progress values.
 */
export function buildPaceGhost(
    course: { samples: CenterSample[] },
    startS: number,
    finishS: number,
    targetTime: number,
    marbleRadius: number,
): { frames: number[]; progress: number[] } {
    const frames: number[] = [];
    const progress: number[] = [];
    if (course.samples.length < 2 || finishS <= startS || targetTime <= 0.5) {
        return { frames, progress };
    }

    const totalDist = finishS - startS;
    const rampT = Math.min(1.4, targetTime * 0.12);
    // Integrated speed profile: linear ramp 0 -> vCruise over rampT, then constant vCruise.
    // Area = 0.5 * vCruise * rampT + vCruise * (targetTime - rampT) = totalDist
    const vCruise = totalDist / Math.max(0.2, targetTime - rampT * 0.5);

    let qx = 0;
    let qy = 0;
    let qz = 0;
    let qw = 1;
    let prevX = 0;
    let prevY = 0;
    let prevZ = 0;
    let hasPrev = false;

    const steps = Math.max(2, Math.ceil(targetTime / GHOST_SAMPLE_DT));
    for (let i = 0; i <= steps; i += 1) {
        const t = Math.min(targetTime, i * GHOST_SAMPLE_DT);
        let dist = 0;
        if (t <= rampT) {
            const frac = t / Math.max(1e-4, rampT);
            dist = 0.5 * vCruise * rampT * frac * frac;
        } else {
            dist = 0.5 * vCruise * rampT + vCruise * (t - rampT);
        }
        const s = Math.min(finishS, startS + dist);
        const sm = sampleAt(course, s);
        const x = sm.x;
        const y = sm.y + marbleRadius + 0.02;
        const z = sm.z;

        if (hasPrev) {
            const dx = x - prevX;
            const dy = y - prevY;
            const dz = z - prevZ;
            const stepDist = Math.hypot(dx, dy, dz);
            if (stepDist > 1e-4 && marbleRadius > 1e-4) {
                // Roll axis = up (0,1,0) x moveDir = (dz, 0, -dx) normalized.
                const axLen = Math.hypot(dz, dx);
                if (axLen > 1e-4) {
                    const ax = dz / axLen;
                    const az = -dx / axLen;
                    const angle = stepDist / marbleRadius;
                    const half = angle * 0.5;
                    const sn = Math.sin(half);
                    const cs = Math.cos(half);
                    // Multiply delta quaternion (ax*sn, 0, az*sn, cs) * (qx, qy, qz, qw).
                    const dqx = ax * sn;
                    const dqz = az * sn;
                    const nqx = dqx * qw + cs * qx - dqz * qy;
                    const nqy = cs * qy + dqz * qx + dqx * qz;
                    const nqz = dqz * qw + cs * qz - dqx * qy;
                    const nqw = cs * qw - dqx * qx - dqz * qz;
                    const qLen = Math.max(1e-6, Math.hypot(nqx, nqy, nqz, nqw));
                    qx = nqx / qLen;
                    qy = nqy / qLen;
                    qz = nqz / qLen;
                    qw = nqw / qLen;
                }
            }
        }
        prevX = x;
        prevY = y;
        prevZ = z;
        hasPrev = true;

        frames.push(round3(x), round3(y), round3(z), round3(qx), round3(qy), round3(qz), round3(qw));
        progress.push(Math.max(0, Math.min(1, s / Math.max(1, finishS))));
    }
    return { frames, progress };
}

/** Precomputes normalized 0..1 progress per frame of a recorded ghost against course samples. */
export function buildGhostProgressCurve(
    frames: number[],
    samples: CenterSample[],
    finishS: number,
): number[] {
    const count = Math.floor(frames.length / GHOST_STRIDE);
    const out: number[] = [];
    if (count === 0 || samples.length === 0 || finishS <= 0) {
        return out;
    }
    let lastIdx = 0;
    const lastSample = samples.length - 1;
    for (let i = 0; i < count; i += 1) {
        const o = i * GHOST_STRIDE;
        const px = frames[o]!;
        const py = frames[o + 1]!;
        const pz = frames[o + 2]!;
        const lo = Math.max(0, lastIdx - 18);
        const hi = Math.min(lastSample, lastIdx + 48);
        let bestI = lastIdx;
        let bestD = Infinity;
        for (let j = lo; j <= hi; j += 1) {
            const sm = samples[j]!;
            const dx = px - sm.x;
            const dy = py - sm.y;
            const dz = pz - sm.z;
            const d = dx * dx + dy * dy + dz * dz;
            if (d < bestD) {
                bestD = d;
                bestI = j;
            }
        }
        if (bestD > 16) {
            for (let j = 0; j <= lastSample; j += 1) {
                const sm = samples[j]!;
                const dx = px - sm.x;
                const dy = py - sm.y;
                const dz = pz - sm.z;
                const d = dx * dx + dy * dy + dz * dz;
                if (d < bestD) {
                    bestD = d;
                    bestI = j;
                }
            }
        }
        lastIdx = bestI;
        out.push(Math.max(0, Math.min(1, samples[bestI]!.s / finishS)));
    }
    return out;
}

export function nextPacePreference(cur: PacePreference): PacePreference {
    switch (cur) {
        case "auto":
            return "gold";
        case "gold":
            return "platinum";
        case "platinum":
            return "off";
        default:
            return "auto";
    }
}

export function pacePreferenceLabel(pref: PacePreference): string {
    switch (pref) {
        case "gold":
            return "PACE: GOLD";
        case "platinum":
            return "PACE: PLAT";
        case "off":
            return "GHOST: OFF";
        default:
            return "GHOST: AUTO";
    }
}
