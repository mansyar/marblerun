import {
  BUBBLE_PROFILE,
  getMorphProfile,
  GLASS_PROFILE,
  LEAD_PROFILE,
  MORPH_ORDER,
  nextMorphForm,
} from "../../src/shared/morph";
import type { MorphColors, MorphForm, MorphProfile } from "../../src/shared/morph";

export { getMorphProfile, MORPH_ORDER, nextMorphForm };
export type { MorphColors, MorphForm, MorphProfile };

export const MORPH_PROFILES: Record<MorphForm, MorphProfile> = {
  glass: GLASS_PROFILE,
  lead: LEAD_PROFILE,
  bubble: BUBBLE_PROFILE,
};
