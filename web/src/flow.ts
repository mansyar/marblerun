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
} from "../../src/shared/flow";

export type { FlowSnapshot } from "../../src/shared/flow";

const state = createFlowState();

export function readBestStyle(courseId: string, mode: string): number {
  try {
    return Math.max(0, Math.floor(Number(localStorage.getItem(flowStyleKey(courseId, mode))) || 0));
  } catch {
    return 0;
  }
}

export function resetFlow(courseId: string, mode: string): void {
  resetFlowState(state, readBestStyle(courseId, mode));
}

export function saveFlowBest(courseId: string, mode: string): boolean {
  if (state.score <= state.bestScore) return false;
  state.bestScore = state.score;
  try {
    localStorage.setItem(flowStyleKey(courseId, mode), String(state.bestScore));
  } catch {
    /* ignore */
  }
  return true;
}

export function noteFlowMorph(form: MorphForm): void {
  noteFlowMorphState(state, form);
}

/** Checks if the player swapped into `expected` right before an obstacle interaction. */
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
