const KEY = "skyrail.haptics.v1";

function readEnabled(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    return v === null ? true : v === "1";
  } catch {
    return true;
  }
}

let enabled = readEnabled();
const supported = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

function buzz(pattern: number | number[]): void {
  if (!enabled || !supported) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* ignore blocked vibration */
  }
}

export function isHapticsEnabled(): boolean {
  return enabled;
}

export function toggleHaptics(): boolean {
  enabled = !enabled;
  try {
    localStorage.setItem(KEY, enabled ? "1" : "0");
  } catch {
    /* ignore */
  }
  if (enabled) buzz(14);
  return enabled;
}

export const haptics = {
  tap: () => buzz(10),
  jump: () => buzz(14),
  star: () => buzz(18),
  checkpoint: () => buzz([15, 25, 15]),
  boost: () => buzz([22, 18, 36]),
  ring: () => buzz([26, 16, 26, 16, 40]),
  hit: () => buzz([36, 18, 24]),
  land: (strength: number) => buzz(Math.round(10 + Math.min(1, strength) * 24)),
  fall: () => buzz([55, 35, 55]),
  finish: (newBest: boolean) => buzz(newBest ? [25, 28, 25, 28, 65] : [30, 24, 30]),
};
