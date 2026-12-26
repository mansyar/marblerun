import { storage } from "clay";
import type { MorphForm } from "./morph";

const FLOW_DURATION = 3.8;
const MAX_COMBO = 5;
const STYLE_KEY_PREFIX = "skyrail.style.v1.";

export type FlowSnapshot = {
    score: number;
    combo: number;
    gauge: number;
    label: string;
    labelSeq: number;
    bestScore: number;
};

let score = 0;
let combo = 1;
let comboTimer = 0;
let lastLabel = "";
let labelSeq = 0;
let bestScore = 0;
let driftAcc = 0;
let lastMorphAt = -99;
let lastMorphForm: MorphForm = "glass";
let cleanSwapLockAt = -99;
let simClock = 0;

function keyFor(courseId: string, mode: string): string {
    return `${STYLE_KEY_PREFIX}${courseId}.${mode}`;
}

export function resetFlow(courseId: string, mode: string): void {
    score = 0;
    combo = 1;
    comboTimer = 0;
    lastLabel = "";
    driftAcc = 0;
    lastMorphAt = -99;
    lastMorphForm = "glass";
    cleanSwapLockAt = -99;
    simClock = 0;
    bestScore = Math.max(0, Math.floor(storage.get<number>(keyFor(courseId, mode), 0)));
}

export function saveFlowBest(courseId: string, mode: string): boolean {
    if (score <= bestScore) {
        return false;
    }
    bestScore = score;
    storage.set<number>(keyFor(courseId, mode), bestScore);
    return true;
}

export function noteFlowMorph(form: MorphForm): void {
    lastMorphForm = form;
    lastMorphAt = simClock;
}

export function consumeCleanSwap(expected: MorphForm, windowSec: number = 1.4): boolean {
    if (lastMorphForm === expected && simClock - lastMorphAt <= windowSec && simClock - cleanSwapLockAt > 0.65) {
        cleanSwapLockAt = simClock;
        lastMorphAt = -99;
        return true;
    }
    return false;
}

export function addFlowEvent(
    points: number,
    label: string,
    bumpCombo: boolean = true,
): { combo: number; gained: number; bumped: boolean } {
    const prevCombo = combo;
    if (bumpCombo) {
        combo = comboTimer > 0 ? Math.min(MAX_COMBO, combo + 1) : 1;
    }
    comboTimer = FLOW_DURATION;
    const gained = Math.round(points * combo);
    score += gained;
    lastLabel = label;
    labelSeq += 1;
    return { combo, gained, bumped: combo > prevCombo };
}

export function tickIceDriftFlow(
    dt: number,
    active: boolean,
    speed: number,
): { gained: number; combo: number } | undefined {
    if (!active || speed < 8.2) {
        driftAcc = Math.max(0, driftAcc - dt * 0.5);
        return undefined;
    }
    driftAcc += dt;
    if (comboTimer > 0) {
        comboTimer = Math.max(comboTimer, 1.35);
    }
    if (driftAcc >= 0.45) {
        driftAcc = 0;
        const res = addFlowEvent(65, "ICE DRIFT", false);
        return { gained: res.gained, combo: res.combo };
    }
    return undefined;
}

export function updateFlow(dt: number): void {
    simClock += dt;
    if (comboTimer > 0) {
        comboTimer = Math.max(0, comboTimer - dt);
        if (comboTimer <= 0) {
            combo = 1;
        }
    }
}

export function getFlowSnapshot(): FlowSnapshot {
    return {
        score,
        combo,
        gauge: comboTimer > 0 ? comboTimer / FLOW_DURATION : 0,
        label: lastLabel,
        labelSeq,
        bestScore,
    };
}
