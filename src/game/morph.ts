export type MorphForm = "glass" | "lead" | "bubble";

export type MorphColors = {
    deepA: number;
    deepB: number;
    swirl: number;
    stripe: number;
    accent: number;
};

export type MorphProfile = {
    id: MorphForm;
    label: string;
    gravityScale: number;
    linearDamping: number;
    accelMult: number;
    jumpMult: number;
    bumperResist: number;
    swatch: string;
    colors: MorphColors | undefined;
};

export const MORPH_ORDER: MorphForm[] = ["glass", "lead", "bubble"];

const GLASS_PROFILE: MorphProfile = {
    id: "glass",
    label: "GLASS",
    gravityScale: 1.0,
    linearDamping: 0.03,
    accelMult: 1.0,
    jumpMult: 1.0,
    bumperResist: 1.0,
    swatch: "linear-gradient(135deg, #24c7ff, #ffffff)",
    colors: undefined,
};

const LEAD_PROFILE: MorphProfile = {
    id: "lead",
    label: "LEAD",
    gravityScale: 2.35,
    linearDamping: 0.008,
    accelMult: 0.94,
    jumpMult: 0.56,
    bumperResist: 0.2,
    swatch: "linear-gradient(135deg, #1b222e, #bcc9d8)",
    colors: {
        deepA: 0x161b24,
        deepB: 0x455163,
        swirl: 0xbecad8,
        stripe: 0xf4f8ff,
        accent: 0x7fd8ff,
    },
};

const BUBBLE_PROFILE: MorphProfile = {
    id: "bubble",
    label: "BUBBLE",
    gravityScale: 0.42,
    linearDamping: 0.08,
    accelMult: 1.16,
    jumpMult: 1.24,
    bumperResist: 1.38,
    swatch: "linear-gradient(135deg, #62efff, #ffb8f6)",
    colors: {
        deepA: 0x1d6896,
        deepB: 0x56c8f5,
        swirl: 0xd6fbff,
        stripe: 0xffffff,
        accent: 0xffa8f2,
    },
};

export function getMorphProfile(form: MorphForm): MorphProfile {
    switch (form) {
        case "lead":
            return LEAD_PROFILE;
        case "bubble":
            return BUBBLE_PROFILE;
        default:
            return GLASS_PROFILE;
    }
}

export function nextMorphForm(cur: MorphForm): MorphForm {
    const idx = MORPH_ORDER.indexOf(cur);
    return MORPH_ORDER[(idx + 1) % MORPH_ORDER.length] ?? "glass";
}
