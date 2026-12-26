import {
  applyDailyCompletion,
  DAILY_STORE_KEY,
  DailyBest,
  DailyEntry,
  DailyStore,
  getDailyBestFromStore,
  getDailyDateKey,
  getDailyStreakFromStore,
  trimDailyEntries,
} from "../../src/shared/daily";

export {
  dailyCourseId,
  formatDailyCountdown,
  getDailyDateKey,
  getDailyThemeId,
  hashSeed,
  mulberry32,
} from "../../src/shared/daily";
export type { DailyBest, DailyEntry } from "../../src/shared/daily";

type LegacyDailyStore = {
  entries?: DailyEntry[];
  bestByDate?: Record<string, DailyBest>;
  streak?: number;
  lastCompletedDate?: string;
};

function readStore(): DailyStore {
  try {
    const raw = localStorage.getItem(DAILY_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LegacyDailyStore;
      let entries: DailyEntry[] = [];
      if (Array.isArray(parsed.entries)) {
        entries = parsed.entries.filter(
          (e): e is DailyEntry =>
            typeof e === "object" &&
            e !== null &&
            typeof e.date === "string" &&
            typeof e.time === "number" &&
            typeof e.stars === "number",
        );
      } else if (parsed.bestByDate && typeof parsed.bestByDate === "object") {
        // One-time migration from legacy bestByDate map to shared entries array.
        for (const date of Object.keys(parsed.bestByDate).sort()) {
          const rec = parsed.bestByDate[date];
          if (rec && typeof rec.time === "number") {
            entries.push({ date, time: rec.time, stars: Number(rec.stars) || 0 });
          }
        }
      }
      return {
        entries,
        streak: Math.max(0, Math.floor(Number(parsed.streak) || 0)),
        lastCompletedDate: typeof parsed.lastCompletedDate === "string" ? parsed.lastCompletedDate : "",
      };
    }
  } catch {
    /* ignore */
  }
  return { entries: [], streak: 0, lastCompletedDate: "" };
}

function writeStore(store: DailyStore): void {
  try {
    localStorage.setItem(DAILY_STORE_KEY, JSON.stringify(trimDailyEntries(store)));
  } catch {
    /* ignore */
  }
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
