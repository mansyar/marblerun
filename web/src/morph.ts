export type MorphForm = "glass" | "lead" | "bubble";

export type MorphProfile = {
  id: MorphForm;
  label: string;
  short: string;
  gravityScale: number;
  linearDamping: number;
  accelMult: number;
  jumpMult: number;
  bumperResist: number;
  particleFrom: number;
  particleTo: number;
  swatch: string;
  /** Uniform overrides when not using the player's Garage Glass skin. */
  colors?: {
    deepA: number;
    deepB: number;
    swirl: number;
    stripe: number;
    accent: number;
  };
};

export const MORPH_ORDER: MorphForm[] = ["glass", "lead", "bubble"];

export const MORPH_PROFILES: Record<MorphForm, MorphProfile> = {
  glass: {
    id: "glass",
    label: "GLASS",
    short: "G",
    gravityScale: 1.0,
    linearDamping: 0.03,
    accelMult: 1.0,
    jumpMult: 1.0,
    bumperResist: 1.0,
    particleFrom: 0x9fe8ff,
    particleTo: 0xffffff,
    swatch: "linear-gradient(135deg, #24c7ff, #ffffff)",
  },
  lead: {
    id: "lead",
    label: "LEAD",
    short: "L",
    gravityScale: 2.35,
    linearDamping: 0.008,
    accelMult: 0.94,
    jumpMult: 0.56,
    bumperResist: 0.2,
    particleFrom: 0xd0dce8,
    particleTo: 0x4b586a,
    swatch: "linear-gradient(135deg, #1b222e, #bcc9d8)",
    colors: {
      deepA: 0x161b24,
      deepB: 0x455163,
      swirl: 0xbecad8,
      stripe: 0xf4f8ff,
      accent: 0x7fd8ff,
    },
  },
  bubble: {
    id: "bubble",
    label: "BUBBLE",
    short: "B",
    gravityScale: 0.42,
    linearDamping: 0.08,
    accelMult: 1.16,
    jumpMult: 1.24,
    bumperResist: 1.38,
    particleFrom: 0x7cf5ff,
    particleTo: 0xffb8f6,
    swatch: "linear-gradient(135deg, #62efff, #ffb8f6)",
    colors: {
      deepA: 0x1d6896,
      deepB: 0x56c8f5,
      swirl: 0xd6fbff,
      stripe: 0xffffff,
      accent: 0xffa8f2,
    },
  },
};

export function nextMorphForm(cur: MorphForm): MorphForm {
  const idx = MORPH_ORDER.indexOf(cur);
  return MORPH_ORDER[(idx + 1) % MORPH_ORDER.length];
}
