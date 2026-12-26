import type { ProgressStats } from "./progression";

export type AchievementDef = {
    id: string;
    title: string;
    desc: string;
};

export const ACHIEVEMENTS_KEY = "skyrail.achievements.v1";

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
    { id: "star_master", title: "Star Master", desc: "Collect 25 total stars" },
    { id: "gold_legend", title: "Golden Run", desc: "Earn 5 Gold medals" },
    { id: "endless_300", title: "Sky Nomad", desc: "Reach 300 m in Endless" },
    { id: "streak_7", title: "Dedicated", desc: "Hit a 7-day Daily streak" },
];

export function findAchievement(id: string): AchievementDef | undefined {
    for (const a of ACHIEVEMENTS) {
        if (a.id === id) {
            return a;
        }
    }
    return undefined;
}

export function progressAchievementsFor(stats: ProgressStats): string[] {
    const ids: string[] = [];
    if (stats.golds >= 3) {
        ids.push("gold_rush");
    }
    if (stats.golds >= 5) {
        ids.push("gold_legend");
    }
    if (stats.platinums >= 1) {
        ids.push("platinum_ace");
    }
    if (stats.totalStars >= 25) {
        ids.push("star_master");
    }
    if (stats.bestEndlessDist >= 300) {
        ids.push("endless_300");
    }
    if (stats.bestStreak >= 7) {
        ids.push("streak_7");
    }
    return ids;
}
