export type DriveInput = {
  forward: number;
  steer: number;
  jumpPressed: boolean;
  respawnPressed: boolean;
  confirmPressed: boolean;
  pausePressed: boolean;
  mutePressed: boolean;
};

export const drive: DriveInput = {
  forward: 0,
  steer: 0,
  jumpPressed: false,
  respawnPressed: false,
  confirmPressed: false,
  pausePressed: false,
  mutePressed: false,
};

export const touchState = {
  left: false,
  right: false,
  gas: false,
  brake: false,
  autoAccel: true,
};

const held = new Set<string>();
const justPressed = new Set<string>();

window.addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
    e.preventDefault();
  }
  if (!held.has(e.code)) justPressed.add(e.code);
  held.add(e.code);
});

window.addEventListener("keyup", (e) => {
  held.delete(e.code);
});

window.addEventListener("blur", () => {
  held.clear();
  touchState.left = false;
  touchState.right = false;
  touchState.gas = false;
  touchState.brake = false;
});

function consume(code: string): boolean {
  if (justPressed.has(code)) {
    justPressed.delete(code);
    return true;
  }
  return false;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export let isTouchDevice = window.matchMedia?.("(pointer: coarse)").matches ?? false;
const touchListeners: Array<() => void> = [];

export function onTouchDetected(cb: () => void): void {
  if (isTouchDevice) {
    cb();
    return;
  }
  touchListeners.push(cb);
}

window.addEventListener(
  "touchstart",
  () => {
    if (isTouchDevice) return;
    isTouchDevice = true;
    for (const cb of touchListeners) cb();
    touchListeners.length = 0;
  },
  { once: true, passive: true },
);

let prevPadJump = false;
let prevPadRespawn = false;
let prevPadStart = false;

export function pollInput(running: boolean): void {
  let forward = 0;
  let steer = 0;
  if (held.has("KeyW") || held.has("ArrowUp")) forward += 1;
  if (held.has("KeyS") || held.has("ArrowDown")) forward -= 1;
  if (held.has("KeyD") || held.has("ArrowRight")) steer += 1;
  if (held.has("KeyA") || held.has("ArrowLeft")) steer -= 1;

  if (touchState.left) steer -= 1;
  if (touchState.right) steer += 1;
  if (touchState.brake) forward -= 1;
  else if (touchState.gas || (isTouchDevice && touchState.autoAccel && running && forward === 0)) forward += 1;

  if (consume("Space")) drive.jumpPressed = true;
  if (consume("KeyR")) drive.respawnPressed = true;
  if (consume("Enter") || consume("NumpadEnter")) drive.confirmPressed = true;
  if (consume("Escape") || consume("KeyP")) drive.pausePressed = true;
  if (consume("KeyM")) drive.mutePressed = true;
  justPressed.clear();

  const pads = navigator.getGamepads?.();
  const pad = pads && pads[0] ? pads[0] : null;
  if (pad) {
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    if (Math.abs(ax) > 0.16) steer += ax;
    if (Math.abs(ay) > 0.16) forward += -ay;
    const j = Boolean(pad.buttons[0]?.pressed);
    if (j && !prevPadJump) drive.jumpPressed = true;
    prevPadJump = j;
    const r = Boolean(pad.buttons[3]?.pressed);
    if (r && !prevPadRespawn) drive.respawnPressed = true;
    prevPadRespawn = r;
    const st = Boolean(pad.buttons[9]?.pressed);
    if (st && !prevPadStart) drive.confirmPressed = true;
    prevPadStart = st;
  }

  drive.forward = clamp(forward, -1, 1);
  drive.steer = clamp(steer, -1, 1);
}
