import type { BestRecord } from "../../src/game/state";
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
} from "../../src/shared/progression";

export {
  isSkinUnlocked,
  isTrailUnlocked,
  medalForTime,
  styleTierLabel,
  TRAIL_STYLES,
} from "../../src/shared/progression";
export type { ProgressStats, TrailDef, TrailId } from "../../src/shared/progression";

const ENDLESS_BEST_KEY = "skyrail.endless.best.v1";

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

export function getProgressStats(): ProgressStats {
  let bestEndless = 0;
  try {
    bestEndless = Math.max(0, Number(localStorage.getItem(ENDLESS_BEST_KEY)) || 0);
  } catch {
    /* ignore */
  }
  return computeProgressStats(readBestFor, getDailyStreak(), bestEndless);
}

function readSavedTrail(): TrailId {
  try {
    const raw = localStorage.getItem(TRAIL_KEY);
    if (raw) return findTrail(raw).id;
  } catch {
    /* ignore */
  }
  return "spark";
}

let activeTrail: TrailId = readSavedTrail();

export function getActiveTrail(): TrailDef {
  const stats = getProgressStats();
  const def = findTrail(activeTrail);
  return isTrailUnlocked(def.id, stats) ? def : TRAIL_STYLES[0];
}

export function setActiveTrail(id: TrailId): { ok: boolean; def: TrailDef; reason?: string } {
  const def = findTrail(id);
  const stats = getProgressStats();
  if (!isTrailUnlocked(def.id, stats)) {
    return { ok: false, def, reason: def.unlockLabel || "Locked" };
  }
  activeTrail = def.id;
  try {
    localStorage.setItem(TRAIL_KEY, def.id);
  } catch {
    /* ignore */
  }
  return { ok: true, def };
}
