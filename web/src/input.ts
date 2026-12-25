export type DriveInput = {
  forward: number;
  steer: number;
  jumpPressed: boolean;
  respawnPressed: boolean;
  confirmPressed: boolean;
  pausePressed: boolean;
  mutePressed: boolean;
  morphPressed: boolean;
  morphTarget: "glass" | "lead" | "bubble" | null;
};

export const drive: DriveInput = {
  forward: 0,
  steer: 0,
  jumpPressed: false,
  respawnPressed: false,
  confirmPressed: false,
  pausePressed: false,
  mutePressed: false,
  morphPressed: false,
  morphTarget: null,
};

export const touchState = {
  left: false,
  right: false,
  analogSteer: 0,
  padActive: false,
  gas: false,
  brake: false,
  autoAccel: true,
};

const STEER_MODE_KEY = "skyrail.steerMode.v1";
export type SteerMode = "pad" | "tilt";

function readSteerMode(): SteerMode {
  try {
    return localStorage.getItem(STEER_MODE_KEY) === "tilt" ? "tilt" : "pad";
  } catch {
    return "pad";
  }
}

let steerMode: SteerMode = readSteerMode();
let tiltRaw = 0;
let tiltNeutral = 0;
let tiltListening = false;
let tiltSupported = typeof window !== "undefined" && "DeviceOrientationEvent" in window;

function handleOrientation(e: DeviceOrientationEvent): void {
  const isLandscape = window.innerWidth >= window.innerHeight;
  let val = 0;
  if (isLandscape) {
    const angle = (window.screen?.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 90);
    const beta = typeof e.beta === "number" ? e.beta : 0;
    val = angle === 270 || angle === -90 ? -beta : beta;
  } else {
    val = typeof e.gamma === "number" ? e.gamma : 0;
  }
  tiltRaw = val;
}

function startTiltListener(): void {
  if (tiltListening || !tiltSupported) return;
  tiltListening = true;
  window.addEventListener("deviceorientation", handleOrientation, { passive: true });
}

export function calibrateTilt(): void {
  tiltNeutral = tiltRaw;
}

export function getSteerMode(): SteerMode {
  return steerMode;
}

export function isTiltSupported(): boolean {
  return tiltSupported;
}

export async function setSteerMode(next: SteerMode): Promise<SteerMode> {
  if (next === "tilt" && tiltSupported) {
    const dev = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<"granted" | "denied"> };
    if (typeof dev.requestPermission === "function") {
      try {
        const res = await dev.requestPermission();
        if (res !== "granted") {
          next = "pad";
        }
      } catch {
        next = "pad";
      }
    }
    if (next === "tilt") {
      startTiltListener();
      calibrateTilt();
    }
  }
  steerMode = next;
  try {
    localStorage.setItem(STEER_MODE_KEY, steerMode);
  } catch {
    /* ignore */
  }
  return steerMode;
}

export function toggleAutoAccel(): boolean {
  touchState.autoAccel = !touchState.autoAccel;
  return touchState.autoAccel;
}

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
  touchState.analogSteer = 0;
  touchState.padActive = false;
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

if (steerMode === "tilt" && isTouchDevice) {
  startTiltListener();
}

let prevPadJump = false;
let prevPadRespawn = false;
let prevPadStart = false;
let mirrorInput = false;

export function setMirrorInput(on: boolean): void {
  mirrorInput = on;
}

export function pollInput(running: boolean): void {
  let forward = 0;
  let steer = 0;
  if (held.has("KeyW") || held.has("ArrowUp")) forward += 1;
  if (held.has("KeyS") || held.has("ArrowDown")) forward -= 1;
  if (held.has("KeyD") || held.has("ArrowRight")) steer += 1;
  if (held.has("KeyA") || held.has("ArrowLeft")) steer -= 1;

  if (touchState.padActive) {
    steer += touchState.analogSteer;
  } else {
    if (touchState.left) steer -= 1;
    if (touchState.right) steer += 1;
    if (isTouchDevice && steerMode === "tilt" && running && Math.abs(steer) < 0.05) {
      const delta = tiltRaw - tiltNeutral;
      if (Math.abs(delta) > 2.2) {
        steer += clamp(delta / 20, -1, 1);
      }
    }
  }

  if (touchState.brake) forward -= 1;
  else if (touchState.gas || (isTouchDevice && touchState.autoAccel && running && forward === 0)) forward += 1;

  if (consume("Space")) drive.jumpPressed = true;
  if (consume("KeyR")) drive.respawnPressed = true;
  if (consume("Enter") || consume("NumpadEnter")) drive.confirmPressed = true;
  if (consume("Escape") || consume("KeyP")) drive.pausePressed = true;
  if (consume("KeyM")) drive.mutePressed = true;
  if (consume("KeyQ") || consume("ShiftLeft") || consume("ShiftRight")) drive.morphPressed = true;
  if (consume("Digit1")) drive.morphTarget = "glass";
  if (consume("Digit2")) drive.morphTarget = "lead";
  if (consume("Digit3")) drive.morphTarget = "bubble";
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
  drive.steer = clamp(mirrorInput ? -steer : steer, -1, 1);
}
