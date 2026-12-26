const DAILY_STORE_KEY = "skyrail.daily.v1";

export type DailyBest = { time: number; stars: number };

type DailyStore = {
  bestByDate: Record<string, DailyBest>;
  streak: number;
  lastCompletedDate: string;
};

const DAILY_THEME_IDS = ["skyrail", "sunspire", "cloudbreak", "frostpeak", "lantern", "stormfront", "windworks"] as const;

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
  return DAILY_THEME_IDS[idx];
}

export function formatDailyCountdown(now: Date = new Date()): string {
  const nextUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
  const diffSec = Math.max(0, Math.floor((nextUtc - now.getTime()) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
}

function previousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 1, d - 1));
  return getDailyDateKey(prev);
}

function readStore(): DailyStore {
  try {
    const raw = localStorage.getItem(DAILY_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DailyStore>;
      return {
        bestByDate: parsed.bestByDate && typeof parsed.bestByDate === "object" ? parsed.bestByDate : {},
        streak: Math.max(0, Math.floor(Number(parsed.streak) || 0)),
        lastCompletedDate: typeof parsed.lastCompletedDate === "string" ? parsed.lastCompletedDate : "",
      };
    }
  } catch {
    /* ignore */
  }
  return { bestByDate: {}, streak: 0, lastCompletedDate: "" };
}

function writeStore(store: DailyStore): void {
  try {
    const keys = Object.keys(store.bestByDate).sort();
    while (keys.length > 14) {
      const oldest = keys.shift();
      if (oldest) delete store.bestByDate[oldest];
    }
    localStorage.setItem(DAILY_STORE_KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}

export function getDailyBest(dateKey: string = getDailyDateKey()): DailyBest {
  const store = readStore();
  return store.bestByDate[dateKey] ?? { time: 0, stars: 0 };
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
  const prevBest = store.bestByDate[dateKey];
  const newBest = !prevBest || prevBest.time === 0 || time < prevBest.time;
  if (newBest) {
    store.bestByDate[dateKey] = { time, stars };
  }

  let streakIncreased = false;
  if (store.lastCompletedDate !== dateKey) {
    const yesterday = previousDateKey(dateKey);
    store.streak = store.lastCompletedDate === yesterday ? store.streak + 1 : 1;
    store.lastCompletedDate = dateKey;
    streakIncreased = true;
  }

  writeStore(store);
  return {
    newBest,
    best: store.bestByDate[dateKey],
    streak: store.streak,
    streakIncreased,
  };
}
