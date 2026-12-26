import { MathUtils, Vector3 } from "three";
import { storage } from "clay";
import { QueryFilterFlags, world } from "clay/physics";
import { COURSES, currentCourse, setCourse, sampleAt, flatForwardAt, flatRightAt, COURSE_STEP } from "../track/course";
import { activateCourseWorld } from "../world/world";
import { applyCourseMood, skyDome } from "../world/environment";
import { applyLandmarkMood } from "../world/landmarks";
import {
    ACCEL,
    AIR_ACCEL,
    BOOST_IMPULSE,
    BRAKE_DECEL,
    COYOTE_TIME,
    FALL_DEPTH,
    JUMP_SPEED,
    MARBLE_MASS,
    MARBLE_RADIUS,
    MAX_SPEED,
    STEER_ACCEL,
    STEER_DAMPING,
} from "../settings";
import { game, BestRecord, MedalKind } from "./state";
import { pollInput, drive } from "./input";
import { getMarbleMorph, marbleBody, marbleCollider, marblePosition, marbleRoot, placeMarble, holdMarble, setMarbleMorph, setMarbleSkin, syncMarbleSun, tickMarbleScale } from "./marble";
import { getMorphProfile, MorphForm, nextMorphForm } from "./morph";
import { addCameraShake, addFovKick, gameCamera, setCameraMode, updateCamera, snapCamera } from "./camera";
import * as hud from "../ui/hud";
import * as sfx from "./audio";
import * as fx from "./features";
import * as ghost from "./ghost";

const STAR_RADIUS = 0.78;
const COUNTDOWN_STEP = 0.8;
const COUNTDOWN_FROM = 2.4;

const FWD = new Vector3();
const RIGHT = new Vector3();
const POS = new Vector3();
const VEL = new Vector3();
const TMP_PAD = new Vector3();

function bestKeyFor(courseId: string): string {
    return `${courseId}.best.v1`;
}

function readBestFor(courseId: string): BestRecord {
    const stored = storage.get<BestRecord>(bestKeyFor(courseId), { time: 0, stars: 0 });
    return { time: stored.time, stars: stored.stars };
}

function medalForTime(courseId: string, time: number): MedalKind {
    if (time <= 0) {
        return "none";
    }
    const c = COURSES.find((item) => item.id === courseId) ?? currentCourse();
    if (time <= c.medal.platinum) {
        return "platinum";
    }
    if (time <= c.medal.gold) {
        return "gold";
    }
    if (time <= c.medal.silver) {
        return "silver";
    }
    if (time <= c.medal.bronze) {
        return "bronze";
    }
    return "none";
}

let best: BestRecord = readBestFor(currentCourse().id);
ghost.loadGhost(currentCourse().id);
game.courseId = currentCourse().id;
game.courseTitle = currentCourse().title;
game.starsTotal = currentCourse().stars.length;
game.checkpointsTotal = currentCourse().checkpoints.length;
game.bestTime = best.time;
game.bestStars = best.stars;
let progressS = currentCourse().startS;
let checkpointIdx = 0;
let countdownT = 0;
let countdownNumber = 0;
let grounded = true;
let airTime = 0;
let jumpBuffer = 0;
let padLatch = -1;
let jumpPadLatch = -1;
let boostFlash = 0;
let landedImpact = 0;
let respawnGrace = 0;
let finishHold = 0;
let steerSmooth = 0;
let lowBlend = 0;
let hitstopT = 0;
let inUpdraftNow = false;
let updraftBlend = 0;
let morphCooldown = 0;
let smashWarnCooldown = 0;
let shadowDist: number | undefined = undefined;
const shadowNormal = new Vector3(0, 1, 0);
const TMP_FWD = new Vector3();
const TMP_RIGHT = new Vector3();
let runPhaseTime = 0;
let lastRunTime = 0;
let bumperCooldown: number[] = currentCourse().bumpers.map(() => 0);
let sweeperCooldown: number[] = currentCourse().sweepers.map(() => 0);
let ringUsed: boolean[] = currentCourse().boostRings.map(() => false);
let smashBroken: boolean[] = currentCourse().smashWalls.map(() => false);
let pausedPos = new Vector3();
let pausedVel = new Vector3();
let pausedAngVel = new Vector3();
let hasPausedPose = false;

function setPaused(next: boolean): void {
    if (game.paused === next) {
        return;
    }
    if (next && game.phase !== "running") {
        return;
    }
    game.paused = next;
    if (next) {
        marblePosition(pausedPos);
        const v = marbleBody.linvel();
        const w = marbleBody.angvel();
        pausedVel.set(v.x, v.y, v.z);
        pausedAngVel.set(w.x, w.y, w.z);
        hasPausedPose = true;
        marbleBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        marbleBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
        marbleBody.resetForces(true);
        hud.showPause();
    } else {
        if (hasPausedPose) {
            marbleBody.setTranslation({ x: pausedPos.x, y: pausedPos.y, z: pausedPos.z }, true);
            marbleBody.setLinvel({ x: pausedVel.x, y: pausedVel.y, z: pausedVel.z }, true);
            marbleBody.setAngvel({ x: pausedAngVel.x, y: pausedAngVel.y, z: pausedAngVel.z }, true);
            hasPausedPose = false;
        }
        hud.hidePause();
    }
}

export function togglePause(): void {
    setPaused(!game.paused);
}

export function toggleMute(): void {
    game.muted = sfx.toggleMute();
    hud.refreshMute();
}

function writeBest(record: BestRecord): void {
    best = { time: record.time, stars: record.stars };
    storage.set<BestRecord>(bestKeyFor(currentCourse().id), record);
}

function snapshotBest(): void {
    game.bestTime = best.time;
    game.bestStars = best.stars;
}

function applyMorph(form: MorphForm, silent: boolean = false): void {
    if (!silent && (morphCooldown > 0 || form === getMarbleMorph())) {
        return;
    }
    setMarbleMorph(form);
    hud.refreshMorphBadge(form);
    if (silent) {
        morphCooldown = 0;
        return;
    }
    morphCooldown = 0.22;
    marblePosition(POS);
    fx.morphBurstFx(POS.x, POS.y, POS.z);
    sfx.morph(form);
    addCameraShake(form === "lead" ? 0.08 : 0.04);
}

/** Switches active course: swaps baked track, collider, sky mood, props, bests and camera. */
export function selectCourse(id: string): void {
    const c = setCourse(id);
    activateCourseWorld(c.id);
    applyCourseMood(c.mood);
    applyLandmarkMood(c.mood);
    syncMarbleSun();
    fx.rebuildCourseFeatures();
    bumperCooldown = c.bumpers.map(() => 0);
    sweeperCooldown = c.sweepers.map(() => 0);
    ringUsed = c.boostRings.map(() => false);
    smashBroken = c.smashWalls.map(() => false);
    best = readBestFor(c.id);
    ghost.loadGhost(c.id);
    game.courseId = c.id;
    game.courseTitle = c.title;
    game.starsTotal = c.stars.length;
    game.checkpointsTotal = c.checkpoints.length;
    progressS = c.startS;
    checkpointIdx = 0;
    snapshotBest();
    holdMarble(c.startS, POS);
    snapCamera();
    hud.refreshTrackSelection();
}

/** Advances to the next course (wraps back to first) and starts a run immediately. */
export function nextCourse(): void {
    const idx = COURSES.findIndex((item) => item.id === currentCourse().id);
    const next = COURSES[(idx + 1) % COURSES.length]!;
    sfx.click();
    selectCourse(next.id);
    beginCountdown();
}

function sampleIndexFor(s: number): number {
    const samples = currentCourse().samples;
    const idx = Math.round((s - samples[0]!.s) / COURSE_STEP);
    return Math.max(0, Math.min(samples.length - 1, idx));
}

function updateProgress(pos: Vector3): void {
    const c = currentCourse();
    const samples = c.samples;
    const last = samples.length - 1;
    const center = sampleIndexFor(progressS);
    let bestI = center;
    let bestD = Infinity;
    const lo = Math.max(0, center - 56);
    const hi = Math.min(last, center + 56);
    for (let i = lo; i <= hi; i += 1) {
        const sm = samples[i]!;
        const dx = pos.x - sm.x;
        const dy = pos.y - sm.y;
        const dz = pos.z - sm.z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bestD) {
            bestD = d;
            bestI = i;
        }
    }
    if (bestD > 9) {
        bestD = Infinity;
        for (let i = 0; i <= last; i += 1) {
            const sm = samples[i]!;
            const dx = pos.x - sm.x;
            const dy = pos.y - sm.y;
            const dz = pos.z - sm.z;
            const d = dx * dx + dy * dy + dz * dz;
            if (d < bestD) {
                bestD = d;
                bestI = i;
            }
        }
    }
    const sm = samples[bestI]!;
    const fl = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
    const ds = ((pos.x - sm.x) * sm.tx + (pos.z - sm.z) * sm.tz) / fl;
    progressS = Math.max(0, Math.min(c.length, sm.s + MathUtils.clamp(ds, -COURSE_STEP, COURSE_STEP)));
}

function respawnPoint(): number {
    const c = currentCourse();
    return checkpointIdx === 0 ? c.startS : c.checkpoints[checkpointIdx - 1]!.s;
}

function doRespawn(fell: boolean): void {
    const s = respawnPoint();
    progressS = s;
    placeMarble(s, 1.7, MARBLE_RADIUS + 0.07);
    snapCamera();
    respawnGrace = 0.35;
    hitstopT = 0;
    inUpdraftNow = false;
    updraftBlend = 0;
    jumpBuffer = 0;
    airTime = 0;
    for (let i = 0; i < ringUsed.length; i += 1) {
        ringUsed[i] = false;
    }
    for (let i = 0; i < smashBroken.length; i += 1) {
        smashBroken[i] = false;
    }
    fx.resetBoostRings();
    fx.resetSmashWalls();
    applyMorph("glass", true);
    if (fell) {
        game.falls += 1;
        sfx.fall();
        fx.respawnFx(s);
        hud.flashVeil();
        hud.toast("FELL — BACK TO CHECKPOINT", "warn");
    } else {
        sfx.respawn();
        fx.respawnFx(s);
    }
}

function beginCountdown(): void {
    game.phase = "countdown";
    game.time = 0;
    game.stars = 0;
    game.falls = 0;
    game.checkpoint = 0;
    game.boosting = false;
    game.finalTime = 0;
    game.newBest = false;
    game.medal = "none";
    game.progress = 0;
    const c = currentCourse();
    game.paused = false;
    hasPausedPose = false;
    hud.hidePause();
    checkpointIdx = 0;
    progressS = c.startS;
    countdownT = COUNTDOWN_FROM;
    countdownNumber = 0;
    padLatch = -1;
    jumpPadLatch = -1;
    for (let i = 0; i < bumperCooldown.length; i += 1) {
        bumperCooldown[i] = 0;
    }
    for (let i = 0; i < sweeperCooldown.length; i += 1) {
        sweeperCooldown[i] = 0;
    }
    for (let i = 0; i < ringUsed.length; i += 1) {
        ringUsed[i] = false;
    }
    for (let i = 0; i < smashBroken.length; i += 1) {
        smashBroken[i] = false;
    }
    smashWarnCooldown = 0;
    applyMorph("glass", true);
    boostFlash = 0;
    hitstopT = 0;
    inUpdraftNow = false;
    updraftBlend = 0;
    jumpBuffer = 0;
    airTime = 0;
    grounded = true;
    respawnGrace = 0;
    finishHold = 0;
    lowBlend = 0;
    runPhaseTime = 0;
    snapshotBest();
    fx.resetFeatures();
    ghost.hideGhost();
    hud.hideScreens();
    hud.clearToast();
    setCameraMode("chase", false);
    holdMarble(c.startS, POS);
}

/** Start a run from the title screen. */
export function startRun(): void {
    if (game.phase !== "title") {
        return;
    }
    sfx.click();
    beginCountdown();
}

/** Race again from the results screen. */
export function restartRun(): void {
    if (game.phase !== "finished" && !game.paused) {
        return;
    }
    sfx.click();
    beginCountdown();
}

/** Return to the title orbit (used after finishing or pausing). */
export function returnToTitle(): void {
    const c = currentCourse();
    game.paused = false;
    hasPausedPose = false;
    hud.hidePause();
    game.phase = "title";
    hitstopT = 0;
    inUpdraftNow = false;
    updraftBlend = 0;
    applyMorph("glass", true);
    fx.resetFeatures();
    ghost.hideGhost();
    hud.hideScreens();
    hud.showTitle();
    hud.clearToast();
    setCameraMode("title", false);
    holdMarble(c.startS, POS);
}

function finishRun(): void {
    const c = currentCourse();
    game.phase = "finished";
    game.finalTime = game.time;
    finishHold = 0;
    const medal = medalForTime(c.id, game.finalTime);
    game.medal = medal;
    game.newBest = best.time === 0 || game.finalTime < best.time;
    if (game.newBest) {
        writeBest({ time: game.finalTime, stars: game.stars });
    }
    if (game.newBest || !ghost.hasGhost()) {
        marblePosition(POS);
        ghost.saveGhostBest(c.id, POS, marbleRoot.quaternion);
    }
    ghost.hideGhost();
    snapshotBest();
    game.progress = 1;
    setCameraMode("finish", false);
    sfx.finish(medal);
    fx.finishFx();
    hud.showResults();
}

hud.hudActions.onStart = startRun;
hud.hudActions.onRestart = restartRun;
hud.hudActions.onTitle = () => {
    if (game.phase === "finished" || game.paused) {
        returnToTitle();
    }
};
hud.hudActions.onResume = () => {
    if (game.paused) {
        sfx.click();
        setPaused(false);
    }
};
hud.hudActions.onToggleMute = () => {
    toggleMute();
};
hud.hudActions.onSelectCourse = (id: string) => {
    if (game.phase === "title") {
        sfx.click();
        selectCourse(id);
    }
};
hud.hudActions.onNextCourse = () => {
    if (game.phase === "finished") {
        nextCourse();
    }
};
hud.hudActions.onSelectSkin = (id: string) => {
    if (game.phase === "title") {
        sfx.click();
        setMarbleSkin(id);
        hud.refreshSkinSelection();
    }
};
hud.hudActions.getCourseMedal = (id: string) => medalForTime(id, readBestFor(id).time);
hud.refreshTrackSelection();

/** Called by Clay after each physics step. Drives the marble with forces for that step. */
export function fixedUpdate(dt: number): void {
    const body = marbleBody;
    if (game.phase === "finished") {
        body.resetForces(true);
        const v = body.linvel();
        const damp = grounded ? 2.6 : 0.4;
        body.addForce({ x: -v.x * damp, y: 0, z: -v.z * damp }, true);
        return;
    }
    if (game.phase !== "running" || game.paused) {
        if (game.paused && hasPausedPose) {
            body.resetForces(true);
            body.setTranslation({ x: pausedPos.x, y: pausedPos.y, z: pausedPos.z }, true);
            body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
        return;
    }
    if (hitstopT > 0) {
        hitstopT = Math.max(0, hitstopT - dt);
        return;
    }
    body.resetForces(true);

    const c = currentCourse();
    const pos = marblePosition(POS);
    flatForwardAt(c, progressS, FWD);
    flatRightAt(c, progressS, RIGHT);

    // Ground probe: straight down plus angled left/right rays so banking on curved walls
    // (like the half-pipe spiral) still registers true rolling contact.
    const rayLen = MARBLE_RADIUS + 0.14;
    const hitDownInfo = world.castRayAndGetNormal(
        { origin: { x: pos.x, y: pos.y, z: pos.z }, dir: { x: 0, y: -1, z: 0 } },
        7.5,
        true,
        QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        marbleCollider,
    );
    const hitDown = hitDownInfo !== undefined && hitDownInfo.timeOfImpact <= rayLen;
    if (hitDownInfo !== undefined) {
        shadowDist = hitDownInfo.timeOfImpact;
        shadowNormal.set(hitDownInfo.normal.x, hitDownInfo.normal.y, hitDownInfo.normal.z);
    } else {
        shadowDist = undefined;
        shadowNormal.set(0, 1, 0);
    }
    const hitLeft = !hitDown
        ? world.castRay(
              { origin: { x: pos.x, y: pos.y, z: pos.z }, dir: { x: -RIGHT.x * 0.6, y: -0.8, z: -RIGHT.z * 0.6 } },
              rayLen,
              true,
              QueryFilterFlags.EXCLUDE_SENSORS,
              undefined,
              marbleCollider,
          )
        : undefined;
    const hitRight = !hitDown && hitLeft === undefined
        ? world.castRay(
              { origin: { x: pos.x, y: pos.y, z: pos.z }, dir: { x: RIGHT.x * 0.6, y: -0.8, z: RIGHT.z * 0.6 } },
              rayLen,
              true,
              QueryFilterFlags.EXCLUDE_SENSORS,
              undefined,
              marbleCollider,
          )
        : undefined;
    const wasGrounded = grounded;
    grounded = hitDown || hitLeft !== undefined || hitRight !== undefined;
    if (grounded) {
        if (!wasGrounded && airTime > 0.16) {
            landedImpact = Math.min(1, airTime / 0.5);
        }
        airTime = 0;
    } else {
        airTime += dt;
    }

    const activeForm = getMarbleMorph();
    const mp = getMorphProfile(activeForm);
    const v = body.linvel();
    const fwdSpeed = v.x * FWD.x + v.z * FWD.z;
    const sideSpeed = v.x * RIGHT.x + v.z * RIGHT.z;
    let fxForce = 0;
    let fzForce = 0;

    const control = respawnGrace > 0 ? 0.25 : 1;
    const forward = drive.forward * control;
    const steer = drive.steer * control;

    // Throttle and brake.
    if (forward > 0) {
        if (fwdSpeed < MAX_SPEED) {
            const a = ACCEL * mp.accelMult * forward * (grounded ? 1 : AIR_ACCEL / ACCEL);
            fxForce += FWD.x * a;
            fzForce += FWD.z * a;
        }
    } else if (forward < 0) {
        if (fwdSpeed > 0.5) {
            const a = BRAKE_DECEL * forward * (grounded ? 1 : 0.12);
            fxForce += FWD.x * a;
            fzForce += FWD.z * a;
        } else {
            const a = ACCEL * mp.accelMult * 0.55 * forward * (grounded ? 1 : 0.4);
            fxForce += FWD.x * a;
            fzForce += FWD.z * a;
        }
    }

    // Steering and lateral grip so the marble carves rather than drifts.
    if (steer !== 0) {
        const a = STEER_ACCEL * steer * (grounded ? 1 : 0.42);
        fxForce += RIGHT.x * a;
        fzForce += RIGHT.z * a;
    }
    if (grounded) {
        let onIce = false;
        for (const iz of c.iceZones) {
            if (progressS >= iz.s0 && progressS <= iz.s1) {
                onIce = true;
                break;
            }
        }
        const grip = STEER_DAMPING * (steer === 0 ? 1.35 : 1) * (onIce ? 0.22 : 1);
        fxForce -= RIGHT.x * sideSpeed * grip;
        fzForce -= RIGHT.z * sideSpeed * grip;
    }

    // Slightly stronger pull on the way down so drops feel fast.
    body.addForce({ x: fxForce * MARBLE_MASS, y: 0, z: fzForce * MARBLE_MASS }, true);

    // Jump with coyote window and input buffer.
    jumpBuffer -= dt;
    if (drive.jumpPressed) {
        jumpBuffer = 0.16;
        drive.jumpPressed = false;
    }
    const canJump = grounded || airTime <= COYOTE_TIME;
    if (jumpBuffer > 0 && canJump && respawnGrace <= 0) {
        const vy = v.y;
        const newVy = (vy > 0 ? vy * 0.4 : 0) + JUMP_SPEED * mp.jumpMult;
        body.setLinvel({ x: v.x + FWD.x * 0.45, y: newVy, z: v.z + FWD.z * 0.45 }, true);
        jumpBuffer = 0;
        grounded = false;
        airTime = COYOTE_TIME + 0.05;
        sfx.jump();
        fx.jumpFx(pos.x, pos.y, pos.z);
    }

    // --- Deterministic per-physics-step obstacles ---
    // Boost pads: exactly one impulse per crossing via padLatch.
    let onPad = -1;
    for (let b = 0; b < c.boosts.length; b += 1) {
        const pad = c.boosts[b]!;
        if (progressS >= pad.s0 && progressS <= pad.s1) {
            onPad = b;
        }
    }
    if (onPad >= 0 && onPad !== padLatch && respawnGrace <= 0) {
        const sm = sampleAt(c, progressS);
        const curV = body.linvel();
        const curFlat = Math.hypot(curV.x, curV.z);
        const dv = Math.max(0, Math.min(BOOST_IMPULSE, 12.8 - curFlat));
        if (dv > 0) {
            body.applyImpulse({ x: sm.tx * dv * MARBLE_MASS, y: 0, z: sm.tz * dv * MARBLE_MASS }, true);
        }
        const bv = body.linvel();
        body.setAngvel({ x: bv.z / MARBLE_RADIUS, y: 0, z: -bv.x / MARBLE_RADIUS }, true);
        boostFlash = 0.55;
        sfx.boost();
        addCameraShake(0.08);
        addFovKick(3.5);
        fx.boostFx();
    }
    padLatch = onPad;

    // Spring jump pads: one crisp upward bounce per crossing.
    let onJumpPad = -1;
    for (let j = 0; j < c.jumpPads.length; j += 1) {
        const jp = c.jumpPads[j]!;
        const dx = pos.x - jp.x;
        const dz = pos.z - jp.z;
        if (dx * dx + dz * dz < 0.38 * 0.38 && pos.y - jp.y > -0.1 && pos.y - jp.y < 0.52) {
            onJumpPad = j;
        }
    }
    if (onJumpPad >= 0 && onJumpPad !== jumpPadLatch && respawnGrace <= 0) {
        const jp = c.jumpPads[onJumpPad]!;
        const curV = body.linvel();
        body.setLinvel({ x: curV.x, y: Math.max(curV.y, jp.power), z: curV.z }, true);
        grounded = false;
        airTime = COYOTE_TIME + 0.05;
        sfx.spring();
        fx.triggerJumpPadFx(onJumpPad);
    }
    jumpPadLatch = onJumpPad;

    // Aerial turbo boost rings: mid-air speed burst + slight upward lift.
    for (let r = 0; r < c.boostRings.length; r += 1) {
        if (ringUsed[r]) {
            continue;
        }
        const rg = c.boostRings[r]!;
        const dx = pos.x - rg.x;
        const dy = pos.y - rg.y;
        const dz = pos.z - rg.z;
        if (dx * dx + dy * dy + dz * dz < rg.radius * rg.radius && respawnGrace <= 0) {
            ringUsed[r] = true;
            const sm = sampleAt(c, rg.s);
            const cv = body.linvel();
            const curFlat = Math.hypot(cv.x, cv.z);
            const dv = Math.max(0, Math.min(BOOST_IMPULSE * 1.15, 14.0 - curFlat));
            const flatLen = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
            body.setLinvel(
                {
                    x: cv.x + (sm.tx / flatLen) * dv,
                    y: Math.max(cv.y, 1.8),
                    z: cv.z + (sm.tz / flatLen) * dv,
                },
                true,
            );
            const bv = body.linvel();
            body.setAngvel({ x: bv.z / MARBLE_RADIUS, y: 0, z: -bv.x / MARBLE_RADIUS }, true);
            boostFlash = 0.65;
            sfx.ring();
            addCameraShake(0.14);
            addFovKick(5.5);
            fx.triggerBoostRingFx(r);
            hud.toast("TURBO RING", "good");
        }
    }

    // Updraft columns: strongly lift Bubble, gently float Glass, barely affect Lead.
    inUpdraftNow = false;
    const updraftMult = activeForm === "bubble" ? 1.08 : activeForm === "glass" ? 0.24 : 0.03;
    for (let u = 0; u < c.updrafts.length; u += 1) {
        const up = c.updrafts[u]!;
        const dx = pos.x - up.x;
        const dz = pos.z - up.z;
        if (dx * dx + dz * dz < up.radius * up.radius && pos.y >= up.y - 0.5 && pos.y <= up.y + up.height) {
            inUpdraftNow = true;
            body.addForce({ x: 0, y: up.liftForce * updraftMult * MARBLE_MASS, z: 0 }, true);
            if (activeForm === "bubble") {
                const cv = body.linvel();
                if (cv.y < 3.4) {
                    body.setLinvel({ x: cv.x, y: cv.y + 4.8 * dt, z: cv.z }, true);
                }
            }
        }
    }

    // Crosswinds: push Bubble sideways, nudge Glass, Lead slices straight through.
    const windMult = activeForm === "bubble" ? 1.55 : activeForm === "glass" ? 0.5 : 0.08;
    for (let w = 0; w < c.crosswinds.length; w += 1) {
        const cw = c.crosswinds[w]!;
        if (progressS >= cw.s0 && progressS <= cw.s1) {
            const f = cw.dir * cw.strength * windMult * MARBLE_MASS;
            body.addForce({ x: RIGHT.x * f, y: 0, z: RIGHT.z * f }, true);
        }
    }

    // Breakable crystal smash walls: Lead shatters right through, Glass/Bubble bounce back.
    if (smashWarnCooldown > 0) {
        smashWarnCooldown = Math.max(0, smashWarnCooldown - dt);
    }
    for (let i = 0; i < c.smashWalls.length; i += 1) {
        if (smashBroken[i]) {
            continue;
        }
        const wall = c.smashWalls[i]!;
        flatForwardAt(c, wall.s, TMP_FWD);
        flatRightAt(c, wall.s, TMP_RIGHT);
        const dx = pos.x - wall.x;
        const dy = pos.y - wall.y;
        const dz = pos.z - wall.z;
        const along = dx * TMP_FWD.x + dz * TMP_FWD.z;
        const across = dx * TMP_RIGHT.x + dz * TMP_RIGHT.z;
        if (Math.abs(along) < MARBLE_RADIUS + 0.09 && Math.abs(across) < wall.width * 0.5 + MARBLE_RADIUS * 0.6 && dy > -0.1 && dy < wall.height) {
            if (activeForm === "lead" && respawnGrace <= 0) {
                smashBroken[i] = true;
                hitstopT = 0.045;
                fx.triggerSmashWallFx(i);
                sfx.smash();
                addCameraShake(0.24);
                addFovKick(5.2);
                const cv = body.linvel();
                const boost = Math.max(0, Math.min(2.0, 14.2 - Math.hypot(cv.x, cv.z)));
                body.setLinvel({ x: cv.x + TMP_FWD.x * boost, y: cv.y, z: cv.z + TMP_FWD.z * boost }, true);
                hud.toast("SMASHED!", "good");
            } else {
                const side = along >= 0 ? 1 : -1;
                const push = MARBLE_RADIUS + 0.11 - Math.abs(along);
                if (push > 0) {
                    body.setTranslation({ x: pos.x + TMP_FWD.x * side * push, y: pos.y, z: pos.z + TMP_FWD.z * side * push }, true);
                }
                const cv = body.linvel();
                const vn = cv.x * TMP_FWD.x + cv.z * TMP_FWD.z;
                if (vn * side < 0) {
                    const bounce = Math.max(3.6, -vn * side * 0.75);
                    body.setLinvel({ x: cv.x + TMP_FWD.x * (side * bounce - vn), y: Math.max(cv.y, 0.25), z: cv.z + TMP_FWD.z * (side * bounce - vn) }, true);
                }
                if (smashWarnCooldown <= 0) {
                    smashWarnCooldown = 1.0;
                    sfx.bonk();
                    addCameraShake(0.12);
                    hud.toast("SWITCH TO LEAD", "warn");
                }
            }
        }
    }

    // Pinball bumpers: crisp horizontal knockback with push-out so the marble never clips or sticks.
    for (let i = 0; i < c.bumpers.length; i += 1) {
        const cd = (bumperCooldown[i] ?? 0) - dt;
        bumperCooldown[i] = cd > 0 ? cd : 0;
        const bm = c.bumpers[i]!;
        const dx = pos.x - bm.x;
        const dz = pos.z - bm.z;
        const minD = MARBLE_RADIUS + bm.radius;
        const distSq = dx * dx + dz * dz;
        if (distSq < minD * minD && pos.y - bm.y > -0.12 && pos.y - bm.y < 0.56) {
            const dist = Math.max(1e-4, Math.sqrt(distSq));
            const nx = dx / dist;
            const nz = dz / dist;
            const push = minD - dist + 0.015;
            body.setTranslation({ x: pos.x + nx * push, y: pos.y, z: pos.z + nz * push }, true);
            if (cd <= 0) {
                const cv = body.linvel();
                const vn = cv.x * nx + cv.z * nz;
                const kick = Math.max(4.6, -vn * 1.15) * mp.bumperResist;
                const dv = kick - vn;
                body.setLinvel({ x: cv.x + nx * dv, y: Math.max(cv.y, 0.35), z: cv.z + nz * dv }, true);
                bumperCooldown[i] = 0.14;
                sfx.bumper();
                addCameraShake(0.16);
                fx.hitBumperFx(i);
            }
        }
    }

    // Swinging pendulum sweepers: bias knockback along the paddle's live swing tangent.
    for (let i = 0; i < c.sweepers.length; i += 1) {
        const cd = (sweeperCooldown[i] ?? 0) - dt;
        sweeperCooldown[i] = cd > 0 ? cd : 0;
        const angVel = fx.getSweeperPaddle(i, TMP_PAD);
        const dx = pos.x - TMP_PAD.x;
        const dy = pos.y - TMP_PAD.y;
        const dz = pos.z - TMP_PAD.z;
        const minD = MARBLE_RADIUS + 0.18;
        if (Math.abs(dy) < 0.34 && dx * dx + dz * dz < minD * minD) {
            const dist = Math.max(1e-4, Math.hypot(dx, dz));
            let nx = dx / dist;
            let nz = dz / dist;
            const push = minD - dist + 0.02;
            body.setTranslation({ x: pos.x + nx * push, y: pos.y, z: pos.z + nz * push }, true);
            if (cd <= 0) {
                const sw = c.sweepers[i]!;
                flatRightAt(c, sw.s, VEL);
                const swingDir = angVel >= 0 ? 1 : -1;
                // Blend radial normal with the pendulum's tangential sweep direction.
                nx = nx * 0.45 + VEL.x * swingDir * 0.55;
                nz = nz * 0.45 + VEL.z * swingDir * 0.55;
                const nl = Math.max(1e-4, Math.hypot(nx, nz));
                nx /= nl;
                nz /= nl;
                const cv = body.linvel();
                const kick = (4.2 + Math.abs(angVel) * 0.9) * mp.bumperResist;
                body.setLinvel({ x: cv.x + nx * kick, y: Math.max(cv.y, 0.25), z: cv.z + nz * kick }, true);
                sweeperCooldown[i] = 0.2;
                sfx.bonk();
                addCameraShake(0.18);
                fx.hitSweeperFx(TMP_PAD.x, TMP_PAD.y, TMP_PAD.z);
            }
        }
    }
}

/** Main per-frame game logic. */
export function update(dt: number): void {
    pollInput();
    if (drive.mutePressed) {
        drive.mutePressed = false;
        toggleMute();
    }
    if (drive.pausePressed) {
        drive.pausePressed = false;
        if (game.phase === "running") {
            togglePause();
        }
    }
    if (game.paused) {
        drive.confirmPressed = false;
        drive.respawnPressed = false;
        drive.morphPressed = false;
        drive.morphTarget = undefined;
        sfx.setRoll(0, false, lowBlend);
        hud.syncHud(dt);
        return;
    }
    if (morphCooldown > 0) {
        morphCooldown = Math.max(0, morphCooldown - dt);
    }
    runPhaseTime += dt;

    const c = currentCourse();
    if (game.phase === "title") {
        progressS = c.startS;
        holdMarble(c.startS, POS);
        if (drive.confirmPressed) {
            beginCountdown();
        }
    } else if (game.phase === "countdown") {
        holdMarble(c.startS, POS);
        countdownT -= dt;
        const num = Math.ceil(countdownT / COUNTDOWN_STEP);
        if (num !== countdownNumber && num >= 1) {
            countdownNumber = num;
            hud.showCountdown(String(num));
            sfx.beep(num);
        }
        if (countdownT <= 0) {
            game.phase = "running";
            game.time = 0;
            lastRunTime = 0;
            hud.showCountdown("GO!");
            sfx.go();
            placeMarble(c.startS, 1.3, MARBLE_RADIUS + 0.05);
            progressS = c.startS;
            ghost.startGhostRun();
        }
    } else if (game.phase === "running") {
        updateRunning(dt);
    } else if (game.phase === "finished") {
        finishHold += dt;
        marblePosition(POS);
        updateProgress(POS);
        const v = marbleBody.linvel();
        game.speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
        if (drive.confirmPressed && finishHold > 0.9) {
            beginCountdown();
        }
    }

    // Low-ceiling blend for the camera (spiral section).
    let lowTarget = 0;
    if (game.phase === "running" || game.phase === "finished") {
        // Start tucking down before the spiral and hold the low camera until clear of the coil.
        for (const span of c.lowCeiling) {
            if (progressS > span.s0 - 3.0 && progressS < span.s1 + 5.0) {
                lowTarget = 1;
            }
        }
    }
    lowBlend = MathUtils.damp(lowBlend, lowTarget, 4.0, dt);
    updraftBlend = MathUtils.damp(updraftBlend, game.phase === "running" && inUpdraftNow ? 1 : 0, 8.0, dt);
    steerSmooth = MathUtils.damp(steerSmooth, drive.steer, 9, dt);

    drive.confirmPressed = false;
    drive.respawnPressed = false;
    drive.morphPressed = false;
    drive.morphTarget = undefined;

    tickMarbleScale(dt);
    fx.updateFeatures(dt, game.phase === "running" ? game.speed : 0, grounded);
    if (game.phase === "running" || game.phase === "countdown") {
        marblePosition(POS);
        fx.updateContactShadow(
            POS.x,
            POS.y,
            POS.z,
            shadowDist,
            true,
            shadowNormal.x,
            shadowNormal.y,
            shadowNormal.z,
        );
    } else {
        fx.updateContactShadow(0, 0, 0, undefined, false);
    }
    sfx.setRoll(game.phase === "running" ? game.speed : 0, grounded, lowBlend, updraftBlend);
    hud.syncHud(dt);
}

function updateRunning(dt: number): void {
    if (drive.morphTarget !== undefined) {
        applyMorph(drive.morphTarget);
    } else if (drive.morphPressed) {
        applyMorph(nextMorphForm(getMarbleMorph()));
    }
    const c = currentCourse();
    const pos = marblePosition(POS);
    updateProgress(pos);
    game.time += dt;
    ghost.stepGhost(game.time, pos, marbleRoot.quaternion);
    if (respawnGrace > 0) {
        respawnGrace -= dt;
    }
    if (boostFlash > 0) {
        boostFlash -= dt;
    }

    const v = marbleBody.linvel();
    game.speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    game.grounded = grounded;
    game.boosting = boostFlash > 0;
    game.progress = MathUtils.clamp(progressS / c.finishS, 0, 1);

    // Landing effect (set during the physics step).
    if (landedImpact > 0) {
        const form = getMarbleMorph();
        if (form === "lead") {
            const heavy = Math.min(1, landedImpact * 1.35);
            sfx.land(heavy);
            addCameraShake(0.11 + landedImpact * 0.16);
            if (landedImpact > 0.35) {
                addFovKick(2.2);
            }
            fx.landFx(pos.x, pos.y - MARBLE_RADIUS, pos.z, heavy);
        } else if (form === "bubble") {
            const soft = landedImpact * 0.32;
            sfx.land(soft);
            addCameraShake(0.02 + landedImpact * 0.03);
            fx.landFx(pos.x, pos.y - MARBLE_RADIUS, pos.z, soft);
        } else {
            sfx.land(landedImpact);
            addCameraShake(0.05 + landedImpact * 0.12);
            fx.landFx(pos.x, pos.y - MARBLE_RADIUS, pos.z, landedImpact);
        }
        landedImpact = 0;
    }

    // Falling off the run or manual reset.
    const here = sampleAt(c, progressS);
    const fell = pos.y < here.y - FALL_DEPTH || pos.y < -30;
    if (fell) {
        doRespawn(true);
    } else if (drive.respawnPressed && respawnGrace <= 0) {
        doRespawn(false);
    }

    // Collectible stars.
    for (const st of c.stars) {
        if (fx.isStarTaken(st.index)) {
            continue;
        }
        const dx = pos.x - st.x;
        const dy = pos.y - st.y;
        const dz = pos.z - st.z;
        if (dx * dx + dy * dy + dz * dz < STAR_RADIUS * STAR_RADIUS) {
            game.stars += 1;
            fx.collectStar(st.index);
            sfx.star(game.stars);
        }
    }

    // Checkpoints.
    for (const cp of c.checkpoints) {
        if (cp.index > checkpointIdx && progressS >= cp.s) {
            checkpointIdx = cp.index;
            game.checkpoint = cp.index;
            const delta = ghost.recordSplit(cp.index - 1, game.time);
            sfx.checkpoint();
            fx.checkpointFx(cp.index);
            if (cp.s < c.finishS - 2) {
                if (delta !== undefined) {
                    const sign = delta <= 0 ? "" : "+";
                    hud.toastSplit("CHECKPOINT", `${sign}${delta.toFixed(2)}s`, delta <= 0 ? "ahead" : "behind");
                } else {
                    hud.toast("CHECKPOINT", "good");
                }
            }
        }
    }

    // Finish line.
    if (progressS >= c.finishS) {
        finishRun();
    }
}

/** Chase camera, sky dome and stagger animation. Runs after physics and animations. */
export function lateUpdate(dt: number): void {
    marblePosition(POS);
    updateCamera(dt, POS, progressS, game.speed, game.phase === "running" ? steerSmooth : 0, lowBlend);
    skyDome.position.copy(gameCamera.position);
}
