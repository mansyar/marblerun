import { input } from "clay";

export type DriveInput = {
    forward: number;
    steer: number;
    jumpPressed: boolean;
    jumpHeld: boolean;
    respawnPressed: boolean;
    confirmPressed: boolean;
    pausePressed: boolean;
    mutePressed: boolean;
    morphPressed: boolean;
    morphTarget: "glass" | "lead" | "bubble" | undefined;
};

export const drive: DriveInput = {
    forward: 0,
    steer: 0,
    jumpPressed: false,
    jumpHeld: false,
    respawnPressed: false,
    confirmPressed: false,
    pausePressed: false,
    mutePressed: false,
    morphPressed: false,
    morphTarget: undefined,
};

let mirrorInput = false;

export function setMirrorInput(on: boolean): void {
    mirrorInput = on;
}

function clamp(value: number, lo: number, hi: number): number {
    return value < lo ? lo : value > hi ? hi : value;
}

/** Reads keyboard and gamepad once per frame. Jump press is latched until consumed by the physics step. */
export function pollInput(): void {
    let forward = 0;
    let steer = 0;
    if (input.keyboard.isDown("KeyW") || input.keyboard.isDown("ArrowUp")) {
        forward += 1;
    }
    if (input.keyboard.isDown("KeyS") || input.keyboard.isDown("ArrowDown")) {
        forward -= 1;
    }
    if (input.keyboard.isDown("KeyD") || input.keyboard.isDown("ArrowRight")) {
        steer += 1;
    }
    if (input.keyboard.isDown("KeyA") || input.keyboard.isDown("ArrowLeft")) {
        steer -= 1;
    }
    let jumpHeld = input.keyboard.isDown("Space");
    if (input.keyboard.justPressed("Space")) {
        drive.jumpPressed = true;
    }
    if (input.keyboard.justPressed("KeyR")) {
        drive.respawnPressed = true;
    }
    if (input.keyboard.justPressed("Enter") || input.keyboard.justPressed("NumpadEnter")) {
        drive.confirmPressed = true;
    }
    if (input.keyboard.justPressed("Escape") || input.keyboard.justPressed("KeyP")) {
        drive.pausePressed = true;
    }
    if (input.keyboard.justPressed("KeyM")) {
        drive.mutePressed = true;
    }
    if (input.keyboard.justPressed("KeyQ") || input.keyboard.justPressed("ShiftLeft") || input.keyboard.justPressed("ShiftRight")) {
        drive.morphPressed = true;
    }
    if (input.keyboard.justPressed("Digit1")) {
        drive.morphTarget = "glass";
    }
    if (input.keyboard.justPressed("Digit2")) {
        drive.morphTarget = "lead";
    }
    if (input.keyboard.justPressed("Digit3")) {
        drive.morphTarget = "bubble";
    }

    const pad = input.gamepads.length > 0 ? input.gamepads[0] : undefined;
    if (pad !== undefined) {
        const ax = pad.axes[0] ?? 0;
        const ay = pad.axes[1] ?? 0;
        if (Math.abs(ax) > 0.16) {
            steer += ax;
        }
        if (Math.abs(ay) > 0.16) {
            forward += -ay;
        }
        const jump = pad.buttons[0];
        if (jump !== undefined) {
            if (jump.justPressed) {
                drive.jumpPressed = true;
            }
            if (jump.pressed) {
                jumpHeld = true;
            }
        }
        const respawn = pad.buttons[3];
        if (respawn !== undefined && respawn.justPressed) {
            drive.respawnPressed = true;
        }
        const start = pad.buttons[9];
        if (start !== undefined && start.justPressed) {
            drive.confirmPressed = true;
        }
        const lb = pad.buttons[4];
        const rb = pad.buttons[5];
        if ((lb !== undefined && lb.justPressed) || (rb !== undefined && rb.justPressed)) {
            drive.morphPressed = true;
        }
    }
    drive.forward = clamp(forward, -1, 1);
    drive.steer = clamp(mirrorInput ? -steer : steer, -1, 1);
    drive.jumpHeld = jumpHeld;
}
