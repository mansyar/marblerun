import type { BestRecord, MedalKind } from "../game/state";
import { COURSES } from "../track/course";
import { GAME_MODES } from "./modes";

export type TrailId = "spark" | "gold" | "prism" | "nova" | "eclipse";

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
    bestStreak: number;
    bestEndlessDist: number;
};

export const TRAIL_KEY = "skyrail.trail.v1";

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

export function medalRank(medal: MedalKind): number {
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

export function computeProgressStats(
    readBestFor: (courseId: string, mode: "classic" | "stars" | "mirror") => BestRecord,
    bestStreak: number = 0,
    bestEndlessDist: number = 0,
): ProgressStats {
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

    return { medals, golds, platinums, totalStars, maxPossibleStars, bestStreak, bestEndlessDist };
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
    {
        id: "eclipse",
        name: "Eclipse",
        swatch: "linear-gradient(135deg, #ffd15c, #4b2d9e)",
        from: 0xffd15c,
        to: 0x5c3bc2,
        rainbow: false,
        unlockLabel: "300 m Endless or 5d streak",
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
        case "eclipse":
            return stats.bestEndlessDist >= 300 || stats.bestStreak >= 5;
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
    if (skinId === "celestial") {
        return {
            unlocked: stats.totalStars >= 25,
            reason: `25 stars (${stats.totalStars}/25)`,
        };
    }
    if (skinId === "prism_crown") {
        return {
            unlocked: stats.golds >= 5 || stats.platinums >= 3,
            reason: `5 Gold (${stats.golds}/5) or 3 Plat`,
        };
    }
    return { unlocked: true, reason: "" };
}

export function styleTierLabel(score: number): string {
    if (score >= 4500) {
        return "S+";
    }
    if (score >= 2800) {
        return "S";
    }
    if (score >= 1600) {
        return "A";
    }
    if (score >= 800) {
        return "B";
    }
    if (score > 0) {
        return "C";
    }
    return "";
}

export function findTrail(id: string): TrailDef {
    for (const t of TRAIL_STYLES) {
        if (t.id === id) {
            return t;
        }
    }
    return TRAIL_STYLES[0]!;
}
