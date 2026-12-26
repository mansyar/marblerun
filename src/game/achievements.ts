import { storage } from "clay";
import { getProgressStats } from "./progression";
import {
    AchievementDef,
    ACHIEVEMENTS_KEY,
    findAchievement,
    progressAchievementsFor,
} from "../shared/achievements";

export { ACHIEVEMENTS } from "../shared/achievements";
export type { AchievementDef } from "../shared/achievements";

const initialArr = storage.get<string[]>(ACHIEVEMENTS_KEY, []);
const unlocked = new Set<string>(Array.isArray(initialArr) ? initialArr : []);
let notifyCb: ((def: AchievementDef) => void) | undefined = undefined;

function save(): void {
    storage.set<string[]>(ACHIEVEMENTS_KEY, Array.from(unlocked));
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
    if (unlocked.has(id)) {
        return false;
    }
    const def = findAchievement(id);
    if (def === undefined) {
        return false;
    }
    unlocked.add(id);
    save();
    if (notifyCb !== undefined) {
        notifyCb(def);
    }
    return true;
}

export function checkProgressAchievements(): void {
    for (const id of progressAchievementsFor(getProgressStats())) {
        unlockAchievement(id);
    }
}
