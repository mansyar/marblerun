export type GameMode = "classic" | "stars" | "mirror" | "endless" | "daily";

export type ModeDef = {
    id: GameMode;
    label: string;
    shortHint: string;
};

export const GAME_MODES: ModeDef[] = [
    { id: "classic", label: "Classic", shortHint: "Fastest time wins" },
    { id: "daily", label: "Daily", shortHint: "Same seeded track for everyone today" },
    { id: "stars", label: "Star Attack", shortHint: "Collect all 5 stars to finish" },
    { id: "mirror", label: "Mirror", shortHint: "Left ↔ right flipped course" },
    { id: "endless", label: "Endless", shortHint: "Infinite skyrail — survive as far as you can" },
];

export function bestKey(courseId: string, mode: GameMode): string {
    if (mode === "classic") {
        return `${courseId}.best.v1`;
    }
    return `${courseId}.${mode}.best.v1`;
}

export function ghostKey(courseId: string, mode: GameMode): string {
    if (mode === "classic") {
        return `${courseId}.ghost.v1`;
    }
    return `${courseId}.${mode}.ghost.v1`;
}
