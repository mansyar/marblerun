import type { BestRecord, MedalKind } from "../../src/game/state";
import { COURSES } from "../../src/track/course";
import { bestKey, GAME_MODES } from "./modes";

export type TrailId = "spark" | "gold" | "prism" | "nova";

export type TrailDef = {
  id: TrailId;
  name: string;
  swatch: string;
  from: number;
  to: number;
  rainbow?: boolean;
  unlockLabel?: string;
  isUnlocked: (stats: ProgressStats) => boolean;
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
  try {
    const raw = localStorage.getItem(bestKey(courseId, mode));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BestRecord>;
      return { time: Number(parsed.time) || 0, stars: Number(parsed.stars) || 0 };
    }
  } catch {
    /* ignore */
  }
  return { time: 0, stars: 0 };
}

export function medalForTime(courseId: string, time: number): MedalKind {
  if (time <= 0) return "none";
  const c = COURSES.find((i) => i.id === courseId);
  if (!c) return "none";
  if (time <= c.medal.platinum) return "platinum";
  if (time <= c.medal.gold) return "gold";
  if (time <= c.medal.silver) return "silver";
  if (time <= c.medal.bronze) return "bronze";
  return "none";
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
    const rank: Record<MedalKind, number> = { none: 0, bronze: 1, silver: 2, gold: 3, platinum: 4 };

    for (const m of GAME_MODES) {
      if (m.id === "endless" || m.id === "daily") continue;
      const rec = readBestFor(c.id, m.id);
      if (rec.stars > bestCourseStars) bestCourseStars = rec.stars;
      const md = medalForTime(c.id, rec.time);
      if (rank[md] > rank[bestCourseMedal]) bestCourseMedal = md;
    }

    totalStars += bestCourseStars;
    if (bestCourseMedal !== "none") medals += 1;
    if (bestCourseMedal === "gold" || bestCourseMedal === "platinum") golds += 1;
    if (bestCourseMedal === "platinum") platinums += 1;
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
    isUnlocked: () => true,
  },
  {
    id: "gold",
    name: "Comet",
    swatch: "linear-gradient(135deg, #ff9914, #fff099)",
    from: 0xffc842,
    to: 0xfff6c9,
    unlockLabel: "1 Gold medal",
    isUnlocked: (s) => s.golds >= 1,
  },
  {
    id: "prism",
    name: "Prism",
    swatch: "linear-gradient(135deg, #ff5f8a, #ffd84a 35%, #48ffbc 68%, #63a4ff)",
    from: 0xff6b9e,
    to: 0x48ffbc,
    rainbow: true,
    unlockLabel: "10 total stars",
    isUnlocked: (s) => s.totalStars >= 10,
  },
  {
    id: "nova",
    name: "Nova",
    swatch: "linear-gradient(135deg, #ff4fd8, #44f2ff)",
    from: 0xff4fd8,
    to: 0x44f2ff,
    unlockLabel: "1 Platinum or 4 Gold",
    isUnlocked: (s) => s.platinums >= 1 || s.golds >= 4,
  },
];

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

function readSavedTrail(): TrailId {
  try {
    const raw = localStorage.getItem(TRAIL_KEY);
    if (raw === "gold" || raw === "prism" || raw === "nova" || raw === "spark") return raw;
  } catch {
    /* ignore */
  }
  return "spark";
}

let activeTrail: TrailId = readSavedTrail();

export function getActiveTrail(): TrailDef {
  const stats = getProgressStats();
  const def = TRAIL_STYLES.find((t) => t.id === activeTrail) ?? TRAIL_STYLES[0];
  return def.isUnlocked(stats) ? def : TRAIL_STYLES[0];
}

export function setActiveTrail(id: TrailId): { ok: boolean; def: TrailDef; reason?: string } {
  const def = TRAIL_STYLES.find((t) => t.id === id) ?? TRAIL_STYLES[0];
  const stats = getProgressStats();
  if (!def.isUnlocked(stats)) {
    return { ok: false, def, reason: def.unlockLabel ?? "Locked" };
  }
  activeTrail = def.id;
  try {
    localStorage.setItem(TRAIL_KEY, def.id);
  } catch {
    /* ignore */
  }
  return { ok: true, def };
}
