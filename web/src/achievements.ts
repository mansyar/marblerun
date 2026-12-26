import { getProgressStats } from "./progression";
import {
  AchievementDef,
  ACHIEVEMENTS_KEY,
  findAchievement,
  progressAchievementsFor,
} from "../../src/shared/achievements";

export { ACHIEVEMENTS } from "../../src/shared/achievements";
export type { AchievementDef } from "../../src/shared/achievements";

function readSet(): Set<string> {
  try {
    const raw = localStorage.getItem(ACHIEVEMENTS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr.filter((x): x is string => typeof x === "string"));
    }
  } catch {
    /* ignore */
  }
  return new Set();
}

const unlocked = readSet();
let notifyCb: ((def: AchievementDef) => void) | null = null;

function save(): void {
  try {
    localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify(Array.from(unlocked)));
  } catch {
    /* ignore */
  }
}

export function onAchievementUnlocked(cb: (def: AchievementDef) => void): void {
  notifyCb = cb;
}

export function isAchievementUnlocked(id: string): boolean {
  return unlocked.has(id);
}

export function getUnlockedCount(): number {
  return unlocked.size;
}

export function unlockAchievement(id: string): boolean {
  if (unlocked.has(id)) return false;
  const def = findAchievement(id);
  if (!def) return false;
  unlocked.add(id);
  save();
  notifyCb?.(def);
  return true;
}

export function checkProgressAchievements(): void {
  for (const id of progressAchievementsFor(getProgressStats())) {
    unlockAchievement(id);
  }
}
