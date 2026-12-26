import { storage } from "clay";
import type { MorphForm } from "./morph";
import {
    addFlowEventState,
    consumeCleanSwapState,
    createFlowState,
    flowStyleKey,
    noteFlowMorphState,
    resetFlowState,
    snapshotFlowState,
    tickIceDriftFlowState,
    updateFlowState,
} from "../shared/flow";

export type { FlowSnapshot } from "../shared/flow";

const state = createFlowState();

export function readBestStyle(courseId: string, mode: string): number {
    return Math.max(0, Math.floor(Number(storage.get<number>(flowStyleKey(courseId, mode), 0)) || 0));
}

export function resetFlow(courseId: string, mode: string): void {
    resetFlowState(state, readBestStyle(courseId, mode));
}

export function saveFlowBest(courseId: string, mode: string): boolean {
    if (state.score <= state.bestScore) {
        return false;
    }
    state.bestScore = state.score;
    storage.set<number>(flowStyleKey(courseId, mode), state.bestScore);
    return true;
}

export function noteFlowMorph(form: MorphForm): void {
    noteFlowMorphState(state, form);
}

export function consumeCleanSwap(expected: MorphForm, windowSec: number = 1.4): boolean {
    return consumeCleanSwapState(state, expected, windowSec);
}

export function addFlowEvent(
    points: number,
    label: string,
    bumpCombo: boolean = true,
): { combo: number; gained: number; bumped: boolean } {
    return addFlowEventState(state, points, label, bumpCombo);
}

export function tickIceDriftFlow(
    dt: number,
    active: boolean,
    speed: number,
): { gained: number; combo: number } | undefined {
    return tickIceDriftFlowState(state, dt, active, speed);
}

export function updateFlow(dt: number): void {
    updateFlowState(state, dt);
}

export function getFlowSnapshot() {
    return snapshotFlowState(state);
}
