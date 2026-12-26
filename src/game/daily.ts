import { storage } from "clay";
import {
    applyDailyCompletion,
    DAILY_STORE_KEY,
    DailyBest,
    DailyStore,
    getDailyBestFromStore,
    getDailyDateKey,
    getDailyStreakFromStore,
    trimDailyEntries,
} from "../shared/daily";

export {
    dailyCourseId,
    formatDailyCountdown,
    getDailyDateKey,
    getDailyThemeId,
    hashSeed,
    mulberry32,
} from "../shared/daily";
export type { DailyBest, DailyEntry } from "../shared/daily";

function readStore(): DailyStore {
    const stored = storage.get<DailyStore>(DAILY_STORE_KEY, {
        entries: [],
        streak: 0,
        lastCompletedDate: "",
    });
    return {
        entries: Array.isArray(stored.entries) ? stored.entries : [],
        streak: Math.max(0, Math.floor(Number(stored.streak) || 0)),
        lastCompletedDate: typeof stored.lastCompletedDate === "string" ? stored.lastCompletedDate : "",
    };
}

function writeStore(store: DailyStore): void {
    storage.set<DailyStore>(DAILY_STORE_KEY, trimDailyEntries(store));
}

export function getDailyBest(dateKey: string = getDailyDateKey()): DailyBest {
    return getDailyBestFromStore(readStore(), dateKey);
}

export function getDailyStreak(now: Date = new Date()): number {
    return getDailyStreakFromStore(readStore(), now);
}

export function recordDailyCompletion(
    time: number,
    stars: number,
    dateKey: string = getDailyDateKey(),
): { newBest: boolean; best: DailyBest; streak: number; streakIncreased: boolean } {
    const store = readStore();
    const res = applyDailyCompletion(store, time, stars, dateKey);
    writeStore(store);
    return res;
}
