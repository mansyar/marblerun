import { storage } from "clay";
import type { BestRecord, MedalKind } from "./state";
import { COURSES } from "../track/course";
import { bestKey, GAME_MODES } from "./modes";

export type TrailId = "spark" | "gold" | "prism" | "nova";

export type TrailDef = {
    id: TrailId;
    name: string;
    swatch: string;
    from: number;
    to: number;
    rainbow: boolean;
    unlockLabel: string;
};

export type ProgressStats = {
    medals: number;
    golds: number;
    platinums: number;
    totalStars: number;
    maxPossibleStars: number;
};

const TRAIL_KEY = "skyrail.trail.v1";

function readBestFor(courseId: string, mode: "classic" | "stars" | "mirror"): BestRecord {
    const stored = storage.get<BestRecord>(bestKey(courseId, mode), { time: 0, stars: 0 });
    return { time: Number(stored.time) || 0, stars: Number(stored.stars) || 0 };
}

export function medalForTime(courseId: string, time: number): MedalKind {
    if (time <= 0) {
        return "none";
    }
    const c = COURSES.find((item) => item.id === courseId);
    if (c === undefined) {
        return "none";
    }
    if (time <= c.medal.platinum) {
        return "platinum";
    }
    if (time <= c.medal.gold) {
        return "gold";
    }
    if (time <= c.medal.silver) {
        return "silver";
    }
    if (time <= c.medal.bronze) {
        return "bronze";
    }
    return "none";
}

function medalRank(medal: MedalKind): number {
    switch (medal) {
        case "platinum":
            return 4;
        case "gold":
            return 3;
        case "silver":
            return 2;
        case "bronze":
            return 1;
        default:
            return 0;
    }
}

export function getProgressStats(): ProgressStats {
    let medals = 0;
    let golds = 0;
    let platinums = 0;
    let totalStars = 0;
    let maxPossibleStars = 0;

    for (const c of COURSES) {
        maxPossibleStars += c.stars.length;
        let bestCourseStars = 0;
        let bestCourseMedal: MedalKind = "none";

        for (const m of GAME_MODES) {
            if (m.id === "endless" || m.id === "daily") {
                continue;
            }
            const rec = readBestFor(c.id, m.id);
            if (rec.stars > bestCourseStars) {
                bestCourseStars = rec.stars;
            }
            const md = medalForTime(c.id, rec.time);
            if (medalRank(md) > medalRank(bestCourseMedal)) {
                bestCourseMedal = md;
            }
        }

        totalStars += bestCourseStars;
        if (bestCourseMedal !== "none") {
            medals += 1;
        }
        if (bestCourseMedal === "gold" || bestCourseMedal === "platinum") {
            golds += 1;
        }
        if (bestCourseMedal === "platinum") {
            platinums += 1;
        }
    }

    return { medals, golds, platinums, totalStars, maxPossibleStars };
}

export const TRAIL_STYLES: TrailDef[] = [
    {
        id: "spark",
        name: "Spark",
        swatch: "linear-gradient(135deg, #52d8ff, #ffffff)",
        from: 0x9fe8ff,
        to: 0xffffff,
        rainbow: false,
        unlockLabel: "",
    },
    {
        id: "gold",
        name: "Comet",
        swatch: "linear-gradient(135deg, #ff9914, #fff099)",
        from: 0xffc842,
        to: 0xfff6c9,
        rainbow: false,
        unlockLabel: "1 Gold medal",
    },
    {
        id: "prism",
        name: "Prism",
        swatch: "linear-gradient(135deg, #ff5f8a, #ffd84a 35%, #48ffbc 68%, #63a4ff)",
        from: 0xff6b9e,
        to: 0x48ffbc,
        rainbow: true,
        unlockLabel: "10 total stars",
    },
    {
        id: "nova",
        name: "Nova",
        swatch: "linear-gradient(135deg, #ff4fd8, #44f2ff)",
        from: 0xff4fd8,
        to: 0x44f2ff,
        rainbow: false,
        unlockLabel: "1 Platinum or 4 Gold",
    },
];

export function isTrailUnlocked(id: TrailId, stats: ProgressStats): boolean {
    switch (id) {
        case "gold":
            return stats.golds >= 1;
        case "prism":
            return stats.totalStars >= 10;
        case "nova":
            return stats.platinums >= 1 || stats.golds >= 4;
        default:
            return true;
    }
}

export function isSkinUnlocked(skinId: string, stats: ProgressStats): { unlocked: boolean; reason: string } {
    if (skinId === "solar") {
        return {
            unlocked: stats.golds >= 2,
            reason: `2 Gold medals (${stats.golds}/2)`,
        };
    }
    if (skinId === "aurora") {
        return {
            unlocked: stats.platinums >= 2 || stats.totalStars >= 16,
            reason: `2 Platinum or 16 stars (${stats.totalStars}/16)`,
        };
    }
    return { unlocked: true, reason: "" };
}

function findTrail(id: string): TrailDef {
    for (const t of TRAIL_STYLES) {
        if (t.id === id) {
            return t;
        }
    }
    return TRAIL_STYLES[0]!;
}

let activeTrail: TrailId = findTrail(storage.get<string>(TRAIL_KEY, "spark")).id;

export function getActiveTrail(): TrailDef {
    const stats = getProgressStats();
    const def = findTrail(activeTrail);
    return isTrailUnlocked(def.id, stats) ? def : TRAIL_STYLES[0]!;
}

export function setActiveTrail(id: TrailId): { ok: boolean; def: TrailDef; reason: string } {
    const def = findTrail(id);
    const stats = getProgressStats();
    if (!isTrailUnlocked(def.id, stats)) {
        return { ok: false, def, reason: def.unlockLabel !== "" ? def.unlockLabel : "Locked" };
    }
    activeTrail = def.id;
    storage.set<string>(TRAIL_KEY, def.id);
    return { ok: true, def, reason: "" };
}
