import { getProgressStats } from "./progression";

export type AchievementDef = {
  id: string;
  title: string;
  desc: string;
};

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "first_finish", title: "First Roll", desc: "Finish any course" },
  { id: "no_fall", title: "Flawless", desc: "Finish with 0 falls" },
  { id: "star_collector", title: "Stargazer", desc: "Collect 5/5 stars in a run" },
  { id: "ring_master", title: "Ring Master", desc: "Fly through a turbo ring" },
  { id: "ice_drifter", title: "Ice Drifter", desc: "Hit 10 m/s on an ice zone" },
  { id: "speed_demon", title: "Warp Speed", desc: "Reach 13.5 m/s" },
  { id: "mirror_win", title: "Through Glass", desc: "Finish in Mirror Mode" },
  { id: "star_attack_win", title: "All Aligned", desc: "Finish Star Attack mode" },
  { id: "crystal_breaker", title: "Crystal Breaker", desc: "Shatter a smash wall as Lead" },
  { id: "sky_soarer", title: "Sky Soarer", desc: "Ride an updraft as Bubble" },
  { id: "windmaster", title: "Windmaster", desc: "Finish Windworks" },
  { id: "daily_runner", title: "Daily Spark", desc: "Finish a Daily Challenge" },
  { id: "streak_3", title: "On A Roll", desc: "Hit a 3-day Daily streak" },
  { id: "flow_x5", title: "In The Zone", desc: "Reach a x5 Flow combo" },
  { id: "slope_slammer", title: "Heavy Drop", desc: "Land a Lead Slope Slam" },
  { id: "gold_rush", title: "Gold Rush", desc: "Earn 3 Gold medals" },
  { id: "platinum_ace", title: "Skyrail Legend", desc: "Earn a Platinum medal" },
];

const KEY = "skyrail.achievements.v1";

function readSet(): Set<string> {
  try {
    const raw = localStorage.getItem(KEY);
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
    localStorage.setItem(KEY, JSON.stringify(Array.from(unlocked)));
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
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return false;
  unlocked.add(id);
  save();
  notifyCb?.(def);
  return true;
}

export function checkProgressAchievements(): void {
  const stats = getProgressStats();
  if (stats.golds >= 3) unlockAchievement("gold_rush");
  if (stats.platinums >= 1) unlockAchievement("platinum_ace");
}
