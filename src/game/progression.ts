import { storage } from "clay";
import type { BestRecord } from "./state";
import { bestKey } from "./modes";
import { getDailyStreak } from "./daily";
import {
    computeProgressStats,
    findTrail,
    isTrailUnlocked,
    ProgressStats,
    TRAIL_KEY,
    TRAIL_STYLES,
    TrailDef,
    TrailId,
} from "../shared/progression";

export {
    isSkinUnlocked,
    isTrailUnlocked,
    medalForTime,
    styleTierLabel,
    TRAIL_STYLES,
} from "../shared/progression";
export type { ProgressStats, TrailDef, TrailId } from "../shared/progression";

const ENDLESS_BEST_KEY = "skyrail.endless.best.v1";

function readBestFor(courseId: string, mode: "classic" | "stars" | "mirror"): BestRecord {
    const stored = storage.get<BestRecord>(bestKey(courseId, mode), { time: 0, stars: 0 });
    return { time: Number(stored.time) || 0, stars: Number(stored.stars) || 0 };
}

export function getProgressStats(): ProgressStats {
    const bestEndless = Math.max(0, storage.get<number>(ENDLESS_BEST_KEY, 0));
    return computeProgressStats(readBestFor, getDailyStreak(), bestEndless);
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
