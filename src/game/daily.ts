import { storage } from "clay";

const DAILY_STORE_KEY = "skyrail.daily.v1";

export type DailyBest = { time: number; stars: number };

export type DailyEntry = { date: string; time: number; stars: number };

type DailyStore = {
    entries: DailyEntry[];
    streak: number;
    lastCompletedDate: string;
};

const DAILY_THEME_IDS: string[] = ["skyrail", "sunspire", "cloudbreak", "frostpeak", "lantern", "stormfront", "windworks"];

export function getDailyDateKey(now: Date = new Date()): string {
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, "0");
    const d = String(now.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

export function dailyCourseId(dateKey: string = getDailyDateKey()): string {
    return `daily:${dateKey}`;
}

export function hashSeed(str: string): number {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i += 1) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
}

export function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function getDailyThemeId(dateKey: string = getDailyDateKey()): string {
    const idx = hashSeed(`theme:${dateKey}`) % DAILY_THEME_IDS.length;
    return DAILY_THEME_IDS[idx] ?? "skyrail";
}

function daysFromCivil(y: number, m: number, d: number): number {
    const yr = m <= 2 ? y - 1 : y;
    const era = Math.floor(yr / 400);
    const yoe = yr - era * 400;
    const mp = m > 2 ? m - 3 : m + 9;
    const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
    const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146097 + doe - 719468;
}

export function formatDailyCountdown(now: Date = new Date()): string {
    const nextUtc = daysFromCivil(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate() + 1) * 86400000;
    const diffSec = Math.max(0, Math.floor((nextUtc - now.getTime()) / 1000));
    const h = Math.floor(diffSec / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
}

function previousDateKey(dateKey: string): string {
    const parts = dateKey.split("-");
    const y = Number(parts[0]) || 2026;
    const m = Number(parts[1]) || 1;
    const d = Number(parts[2]) || 1;
    const prev = new Date((daysFromCivil(y, m, d) - 1) * 86400000);
    return getDailyDateKey(prev);
}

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
    while (store.entries.length > 14) {
        store.entries.shift();
    }
    storage.set<DailyStore>(DAILY_STORE_KEY, store);
}

export function getDailyBest(dateKey: string = getDailyDateKey()): DailyBest {
    const store = readStore();
    for (const entry of store.entries) {
        if (entry.date === dateKey) {
            return { time: entry.time, stars: entry.stars };
        }
    }
    return { time: 0, stars: 0 };
}

export function getDailyStreak(now: Date = new Date()): number {
    const store = readStore();
    const today = getDailyDateKey(now);
    const yesterday = previousDateKey(today);
    if (store.lastCompletedDate === today || store.lastCompletedDate === yesterday) {
        return store.streak;
    }
    return 0;
}

export function recordDailyCompletion(
    time: number,
    stars: number,
    dateKey: string = getDailyDateKey(),
): { newBest: boolean; best: DailyBest; streak: number; streakIncreased: boolean } {
    const store = readStore();
    let existing: DailyEntry | undefined = undefined;
    for (const entry of store.entries) {
        if (entry.date === dateKey) {
            existing = entry;
            break;
        }
    }
    const newBest = existing === undefined || existing.time === 0 || time < existing.time;
    if (newBest) {
        if (existing !== undefined) {
            existing.time = time;
            existing.stars = stars;
        } else {
            store.entries.push({ date: dateKey, time, stars });
        }
    }

    let streakIncreased = false;
    if (store.lastCompletedDate !== dateKey) {
        const yesterday = previousDateKey(dateKey);
        store.streak = store.lastCompletedDate === yesterday ? store.streak + 1 : 1;
        store.lastCompletedDate = dateKey;
        streakIncreased = true;
    }

    writeStore(store);
    const saved: DailyBest = existing !== undefined && !newBest ? { time: existing.time, stars: existing.stars } : { time, stars };
    return {
        newBest,
        best: saved,
        streak: store.streak,
        streakIncreased,
    };
}
