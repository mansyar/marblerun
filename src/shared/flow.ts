import type { MorphForm } from "./morph";

export const FLOW_DURATION = 3.8;
export const MAX_COMBO = 5;
export const STYLE_KEY_PREFIX = "skyrail.style.v1.";

export type FlowSnapshot = {
    score: number;
    combo: number;
    gauge: number;
    label: string;
    labelSeq: number;
    bestScore: number;
};

export type FlowState = {
    score: number;
    combo: number;
    comboTimer: number;
    lastLabel: string;
    labelSeq: number;
    bestScore: number;
    driftAcc: number;
    lastMorphAt: number;
    lastMorphForm: MorphForm;
    cleanSwapLockAt: number;
    simClock: number;
};

export function createFlowState(): FlowState {
    return {
        score: 0,
        combo: 1,
        comboTimer: 0,
        lastLabel: "",
        labelSeq: 0,
        bestScore: 0,
        driftAcc: 0,
        lastMorphAt: -99,
        lastMorphForm: "glass",
        cleanSwapLockAt: -99,
        simClock: 0,
    };
}

export function flowStyleKey(courseId: string, mode: string): string {
    return `${STYLE_KEY_PREFIX}${courseId}.${mode}`;
}

export function resetFlowState(state: FlowState, bestScore: number): void {
    state.score = 0;
    state.combo = 1;
    state.comboTimer = 0;
    state.lastLabel = "";
    state.driftAcc = 0;
    state.lastMorphAt = -99;
    state.lastMorphForm = "glass";
    state.cleanSwapLockAt = -99;
    state.simClock = 0;
    state.bestScore = Math.max(0, Math.floor(bestScore));
}

export function noteFlowMorphState(state: FlowState, form: MorphForm): void {
    state.lastMorphForm = form;
    state.lastMorphAt = state.simClock;
}

/** Checks if the player swapped into `expected` right before an obstacle interaction. */
export function consumeCleanSwapState(state: FlowState, expected: MorphForm, windowSec: number = 1.4): boolean {
    if (
        state.lastMorphForm === expected &&
        state.simClock - state.lastMorphAt <= windowSec &&
        state.simClock - state.cleanSwapLockAt > 0.65
    ) {
        state.cleanSwapLockAt = state.simClock;
        state.lastMorphAt = -99;
        return true;
    }
    return false;
}

export function addFlowEventState(
    state: FlowState,
    points: number,
    label: string,
    bumpCombo: boolean = true,
): { combo: number; gained: number; bumped: boolean } {
    const prevCombo = state.combo;
    if (bumpCombo) {
        state.combo = state.comboTimer > 0 ? Math.min(MAX_COMBO, state.combo + 1) : 1;
    }
    state.comboTimer = FLOW_DURATION;
    const gained = Math.round(points * state.combo);
    state.score += gained;
    state.lastLabel = label;
    state.labelSeq += 1;
    return { combo: state.combo, gained, bumped: state.combo > prevCombo };
}

export function tickIceDriftFlowState(
    state: FlowState,
    dt: number,
    active: boolean,
    speed: number,
): { gained: number; combo: number } | undefined {
    if (!active || speed < 8.2) {
        state.driftAcc = Math.max(0, state.driftAcc - dt * 0.5);
        return undefined;
    }
    state.driftAcc += dt;
    if (state.comboTimer > 0) {
        state.comboTimer = Math.max(state.comboTimer, 1.35);
    }
    if (state.driftAcc >= 0.45) {
        state.driftAcc = 0;
        const res = addFlowEventState(state, 65, "ICE DRIFT", false);
        return { gained: res.gained, combo: res.combo };
    }
    return undefined;
}

export function updateFlowState(state: FlowState, dt: number): void {
    state.simClock += dt;
    if (state.comboTimer > 0) {
        state.comboTimer = Math.max(0, state.comboTimer - dt);
        if (state.comboTimer <= 0) {
            state.combo = 1;
        }
    }
}

export function snapshotFlowState(state: FlowState): FlowSnapshot {
    return {
        score: state.score,
        combo: state.combo,
        gauge: state.comboTimer > 0 ? state.comboTimer / FLOW_DURATION : 0,
        label: state.lastLabel,
        labelSeq: state.labelSeq,
        bestScore: state.bestScore,
    };
}
