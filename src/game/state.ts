export type Phase = "title" | "countdown" | "running" | "finished";
export type MedalKind = "platinum" | "gold" | "silver" | "bronze" | "none";

export type BestRecord = {
    time: number;
    stars: number;
};

/** Mutable snapshot the HUD reads every frame. */
export type GameState = {
    phase: Phase;
    paused: boolean;
    muted: boolean;
    courseId: string;
    courseTitle: string;
    /** Live run timer in seconds (counts only while running). */
    time: number;
    countdown: number;
    stars: number;
    starsTotal: number;
    falls: number;
    speed: number;
    grounded: boolean;
    boosting: boolean;
    /** 0..1 along the course. */
    progress: number;
    bestTime: number;
    bestStars: number;
    /** Result data filled when a run finishes. */
    finalTime: number;
    newBest: boolean;
    medal: MedalKind;
    checkpoint: number;
    checkpointsTotal: number;
};

export const game: GameState = {
    phase: "title",
    paused: false,
    muted: false,
    courseId: "skyrail",
    courseTitle: "Skyrail",
    time: 0,
    countdown: 0,
    stars: 0,
    starsTotal: 0,
    falls: 0,
    speed: 0,
    grounded: true,
    boosting: false,
    progress: 0,
    bestTime: 0,
    bestStars: 0,
    finalTime: 0,
    newBest: false,
    medal: "none",
    checkpoint: 0,
    checkpointsTotal: 0,
};
