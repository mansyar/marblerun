import { MathUtils, Vector3 } from "three";
import { storage } from "clay";
import { QueryFilterFlags, world } from "clay/physics";
import { COURSES, currentCourse, setCourse, sampleAt, flatForwardAt, flatRightAt, COURSE_STEP } from "../track/course";
import { activateCourseWorld, hideAllCourseWorlds } from "../world/world";
import { applyCourseMood, setLightningFlash, setStormFogOverride, skyDome } from "../world/environment";
import { applyLandmarkMood } from "../world/landmarks";
import { setWeather, updateWeather } from "../world/weather";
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
import { pollInput, drive, setMirrorInput } from "./input";
import { getMarbleMorph, getMarbleSkin, marbleBody, marbleCollider, marblePosition, marbleRoot, placeMarble, holdMarble, setMarbleGravityMult, setMarbleMorph, setMarbleSkin, syncMarbleSun, tickMarbleScale } from "./marble";
import { getMorphProfile, MorphForm, nextMorphForm } from "./morph";
import { bestKey, GameMode } from "./modes";
import { getProgressStats, getActiveTrail, isSkinUnlocked, medalForTime, setActiveTrail, styleTierLabel } from "./progression";
import { checkProgressAchievements, onAchievementUnlocked, unlockAchievement } from "./achievements";
import { dailyCourseId, getDailyBest, getDailyDateKey, getDailyStreak, getDailyThemeId, recordDailyCompletion } from "./daily";
import { addFlowEvent, consumeCleanSwap, getFlowSnapshot, noteFlowMorph, readBestStyle, resetFlow, saveFlowBest, tickIceDriftFlow, updateFlow } from "./flow";
import { computeMutatorPhysics, hasMutator, MutatorId, toggleMutatorId } from "../shared/mutators";
import { buildPaceGhost, nextPacePreference, pacePreferenceLabel } from "../shared/pace";
import {
    checkEndlessMorphProps,
    checkEndlessPickups,
    clearEndless,
    dailyCheckpoints,
    dailyFinishS,
    endlessCourse,
    initDaily,
    initEndless,
    markDailyCheckpoint,
    queryEndlessSurface,
    resetDailyFeatures,
    resetEndlessMorphProps,
    updateEndless,
} from "./endless";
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

let activeMode: GameMode = "classic";
let activeMutators: MutatorId[] = [];
let mutPhys = computeMutatorPhysics(activeMutators);
let replaying = false;
let replayT = 0;
let replayS = 1.2;
const REPLAY_POS = new Vector3();
const ENDLESS_BEST_KEY = "skyrail.endless.best.v1";
let endlessBestDist = Math.max(0, storage.get<number>(ENDLESS_BEST_KEY, 0));
let endlessMoodIdx = -1;
let activeDailyDateKey = getDailyDateKey();
let activeDailyThemeId = "skyrail";
let activeDailyStarsTotal = 5;
let starBlockCooldown = 0;

function readBestFor(courseId: string, mode: GameMode = activeMode): BestRecord {
    const stored = storage.get<BestRecord>(bestKey(courseId, mode), { time: 0, stars: 0 });
    return { time: Number(stored.time) || 0, stars: Number(stored.stars) || 0 };
}

function writeEndlessBest(dist: number): void {
    endlessBestDist = dist;
    storage.set<number>(ENDLESS_BEST_KEY, dist);
}

function applyModeEffects(): void {
    setMirrorInput(activeMode === "mirror");
}

function refreshActiveTrail(): void {
    const tr = getActiveTrail();
    fx.setTrailStyle(tr.from, tr.to, tr.rainbow);
}

function refreshPaceGhostsForCourse(): void {
    if (activeMode === "endless" || activeMode === "daily") {
        ghost.clearPaceGhosts();
        return;
    }
    const c = currentCourse();
    const gold = buildPaceGhost(c, c.startS, c.finishS, c.medal.gold, MARBLE_RADIUS);
    const plat = buildPaceGhost(c, c.startS, c.finishS, c.medal.platinum, MARBLE_RADIUS);
    ghost.setPaceGhosts(gold, plat);
}

function applyMutatorEnvironment(): void {
    mutPhys = computeMutatorPhysics(activeMutators);
    setMarbleGravityMult(mutPhys.gravityMult);
    setStormFogOverride(mutPhys.stormFog);
    if (mutPhys.stormFog) {
        setWeather("rain");
    } else if (activeMode === "endless") {
        const mc = COURSES[Math.max(0, endlessMoodIdx) % COURSES.length]!;
        setWeather(mc.weather);
    } else if (activeMode === "daily") {
        const tc = COURSES.find((item) => item.id === activeDailyThemeId) ?? COURSES[0]!;
        setWeather(tc.weather);
    } else {
        setWeather(currentCourse().weather);
    }
}

function stopReplay(): void {
    if (!replaying) {
        return;
    }
    replaying = false;
    replayT = 0;
    ghost.hideGhost();
    marbleRoot.visible = true;
    setCameraMode("finish", true);
    hud.hideReplayOverlay();
}

function startReplay(): void {
    if (game.phase !== "finished" || !ghost.hasReplay()) {
        return;
    }
    sfx.click();
    replaying = true;
    replayT = 0;
    replayS = activeMode === "daily" ? 1.2 : currentCourse().startS;
    marbleRoot.visible = false;
    hud.showReplayOverlay();
    setCameraMode("replay", true);
}

function applyDailyEnvironment(dateKey: string): void {
    activeDailyDateKey = dateKey;
    activeDailyThemeId = getDailyThemeId(dateKey);
    const themeCourse = COURSES.find((item) => item.id === activeDailyThemeId) ?? COURSES[0]!;
    applyCourseMood(themeCourse.mood);
    applyLandmarkMood(themeCourse.mood);
    setWeather(themeCourse.weather);
    sfx.setMusicTheme(sfx.themeForCourse(themeCourse.id));
    syncMarbleSun();
    ghost.syncGhostSun();
}

function triggerFlowReward(points: number, label: string, bumpCombo: boolean = true, withChime: boolean = false): void {
    const res = addFlowEvent(points, label, bumpCombo);
    if (res.combo >= 5) {
        unlockAchievement("flow_x5");
    }
    if (withChime) {
        sfx.flowChime(res.combo);
    }
}

if (!isSkinUnlocked(getMarbleSkin(), getProgressStats()).unlocked) {
    setMarbleSkin("cobalt");
}
refreshActiveTrail();
onAchievementUnlocked((def) => {
    sfx.achievement();
    hud.toast(`TROPHY: ${def.title.toUpperCase()}`, "good");
});
setWeather(currentCourse().weather);
sfx.setMusicTheme(sfx.themeForCourse(currentCourse().id));

let best: BestRecord = readBestFor(currentCourse().id, activeMode);
refreshPaceGhostsForCourse();
ghost.loadGhost(currentCourse().id, activeMode, currentCourse().samples, currentCourse().finishS);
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
let onIceNow = false;
let airTime = 0;
let jumpBuffer = 0;
let padLatch = -1;
let jumpPadLatch = -1;
let boostFlash = 0;
let landedImpact = 0;
let landedAirTime = 0;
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
let bumperNearMissCd: number[] = currentCourse().bumpers.map(() => 0);
let sweeperNearMissCd: number[] = currentCourse().sweepers.map(() => 0);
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
    storage.set<BestRecord>(bestKey(currentCourse().id, activeMode), record);
}

function snapshotBest(): void {
    game.bestTime = best.time;
    game.bestStars = best.stars;
}

function applyMorph(form: MorphForm, silent: boolean = false): void {
    if (!silent && mutPhys.glassOnly && form !== "glass") {
        if (smashWarnCooldown <= 0) {
            smashWarnCooldown = 0.8;
            sfx.bonk();
            hud.toast("GLASS ONLY", "warn");
        }
        return;
    }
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
    noteFlowMorph(form);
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
    setWeather(c.weather);
    sfx.setMusicTheme(sfx.themeForCourse(c.id));
    syncMarbleSun();
    ghost.syncGhostSun();
    fx.rebuildCourseFeatures();
    bumperCooldown = c.bumpers.map(() => 0);
    sweeperCooldown = c.sweepers.map(() => 0);
    bumperNearMissCd = c.bumpers.map(() => 0);
    sweeperNearMissCd = c.sweepers.map(() => 0);
    ringUsed = c.boostRings.map(() => false);
    smashBroken = c.smashWalls.map(() => false);
    best = readBestFor(c.id, activeMode);
    refreshPaceGhostsForCourse();
    ghost.loadGhost(c.id, activeMode, c.samples, c.finishS);
    applyModeEffects();
    applyMutatorEnvironment();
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

function updateProgress(pos: Vector3): void {
    const isProc = activeMode === "endless" || activeMode === "daily";
    const samples = isProc ? endlessCourse.samples : currentCourse().samples;
    const maxLen = isProc ? endlessCourse.length : currentCourse().length;
    if (samples.length === 0) {
        return;
    }
    const last = samples.length - 1;
    const rawIdx = Math.round((progressS - samples[0]!.s) / COURSE_STEP);
    const center = Math.max(0, Math.min(last, rawIdx));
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
    progressS = Math.max(0, Math.min(maxLen, sm.s + MathUtils.clamp(ds, -COURSE_STEP, COURSE_STEP)));
}

function respawnPoint(): number {
    if (activeMode === "daily") {
        if (checkpointIdx === 0) {
            return 1.2;
        }
        const cp = dailyCheckpoints[checkpointIdx - 1];
        return cp !== undefined ? cp.s : 1.2;
    }
    const c = currentCourse();
    return checkpointIdx === 0 ? c.startS : c.checkpoints[checkpointIdx - 1]!.s;
}

function doRespawn(fell: boolean): void {
    const isDaily = activeMode === "daily";
    const s = respawnPoint();
    progressS = s;
    placeMarble(s, 1.7, MARBLE_RADIUS + 0.07, isDaily ? endlessCourse : undefined);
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
    if (isDaily) {
        resetEndlessMorphProps();
    } else {
        fx.resetBoostRings();
        fx.resetSmashWalls();
    }
    applyMorph("glass", true);
    if (fell) {
        game.falls += 1;
        sfx.fall();
        if (!isDaily) {
            fx.respawnFx(s);
        }
        hud.flashVeil();
        hud.toast("FELL — BACK TO CHECKPOINT", "warn");
    } else {
        sfx.respawn();
        if (!isDaily) {
            fx.respawnFx(s);
        }
    }
}

function beginCountdown(): void {
    const c = currentCourse();
    const isEndless = activeMode === "endless";
    const isDaily = activeMode === "daily";
    const isProc = isEndless || isDaily;
    stopReplay();
    if (isDaily) {
        activeDailyDateKey = getDailyDateKey();
    }
    const dBest = isDaily ? getDailyBest(activeDailyDateKey) : { time: 0, stars: 0 };
    game.phase = "countdown";
    game.time = 0;
    game.stars = 0;
    game.starsTotal = isEndless ? 0 : isDaily ? activeDailyStarsTotal : c.stars.length;
    game.falls = 0;
    game.checkpoint = 0;
    game.boosting = false;
    game.finalTime = 0;
    game.newBest = false;
    game.medal = "none";
    game.progress = 0;
    game.bestTime = isEndless ? endlessBestDist : isDaily ? dBest.time : best.time;
    game.bestStars = isDaily ? dBest.stars : best.stars;
    game.paused = false;
    hasPausedPose = false;
    hud.hidePause();
    checkpointIdx = 0;
    progressS = isProc ? 1.2 : c.startS;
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
    for (let i = 0; i < bumperNearMissCd.length; i += 1) {
        bumperNearMissCd[i] = 0;
    }
    for (let i = 0; i < sweeperNearMissCd.length; i += 1) {
        sweeperNearMissCd[i] = 0;
    }
    for (let i = 0; i < ringUsed.length; i += 1) {
        ringUsed[i] = false;
    }
    for (let i = 0; i < smashBroken.length; i += 1) {
        smashBroken[i] = false;
    }
    smashWarnCooldown = 0;
    starBlockCooldown = 0;
    endlessMoodIdx = -1;
    resetFlow(isEndless ? "endless" : isDaily ? dailyCourseId(activeDailyDateKey) : c.id, activeMode);
    applyMorph("glass", true);
    applyMutatorEnvironment();
    boostFlash = 0;
    hitstopT = 0;
    landedImpact = 0;
    landedAirTime = 0;
    inUpdraftNow = false;
    updraftBlend = 0;
    jumpBuffer = 0;
    airTime = 0;
    grounded = true;
    respawnGrace = 0;
    finishHold = 0;
    lowBlend = 0;
    runPhaseTime = 0;
    if (isEndless) {
        hideAllCourseWorlds();
        fx.clearCourseFeatures();
        initEndless();
        applyCourseMood(COURSES[0]!.mood);
        applyLandmarkMood(COURSES[0]!.mood);
        setWeather("none");
        sfx.setMusicTheme("day");
        syncMarbleSun();
        ghost.syncGhostSun();
        holdMarble(1.2, POS, endlessCourse);
    } else if (isDaily) {
        hideAllCourseWorlds();
        fx.clearCourseFeatures();
        const info = initDaily(activeDailyDateKey);
        activeDailyStarsTotal = info.starsTotal;
        game.starsTotal = info.starsTotal;
        applyDailyEnvironment(activeDailyDateKey);
        resetDailyFeatures();
        ghost.loadGhost(dailyCourseId(activeDailyDateKey), "daily", endlessCourse.samples, Math.max(1, dailyFinishS));
        holdMarble(1.2, POS, endlessCourse);
    } else {
        snapshotBest();
        fx.resetFeatures();
        holdMarble(c.startS, POS);
    }
    ghost.hideGhost();
    hud.hideScreens();
    hud.clearToast();
    setCameraMode("chase", false);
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
    stopReplay();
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
    if (activeMode === "endless") {
        initEndless();
        applyCourseMood(COURSES[0]!.mood);
        applyLandmarkMood(COURSES[0]!.mood);
        setWeather("none");
        sfx.setMusicTheme("day");
        syncMarbleSun();
        ghost.syncGhostSun();
        progressS = 1.2;
        holdMarble(1.2, POS, endlessCourse);
    } else if (activeMode === "daily") {
        initDaily(activeDailyDateKey);
        resetDailyFeatures();
        progressS = 1.2;
        holdMarble(1.2, POS, endlessCourse);
    } else {
        holdMarble(c.startS, POS);
    }
}

function finishEndlessRun(): void {
    const dist = Math.floor(Math.max(0, progressS - 1.2));
    const unranked = activeMutators.length > 0;
    game.phase = "finished";
    game.finalTime = dist;
    finishHold = 0;
    game.medal = "none";
    game.newBest = !unranked && dist > endlessBestDist;
    if (game.newBest) {
        writeEndlessBest(dist);
    }
    game.bestTime = endlessBestDist;
    game.progress = 1;
    if (!unranked) {
        saveFlowBest("endless", "endless");
        checkProgressAchievements();
    }
    setCameraMode("finish", false);
    sfx.finish(game.newBest ? "gold" : "none");
    hud.showResults();
}

function finishDailyRun(): void {
    const dateKey = activeDailyDateKey;
    const courseKey = dailyCourseId(dateKey);
    const unranked = activeMutators.length > 0;
    game.phase = "finished";
    game.finalTime = game.time;
    finishHold = 0;
    game.medal = "none";
    marblePosition(POS);
    ghost.saveLastRun(POS, marbleRoot.quaternion);
    if (!unranked) {
        const rec = recordDailyCompletion(game.finalTime, game.stars, dateKey);
        game.newBest = rec.newBest;
        if (rec.newBest || !ghost.hasPbGhost()) {
            ghost.saveGhostBest(courseKey, POS, marbleRoot.quaternion, "daily", endlessCourse.samples, Math.max(1, dailyFinishS));
        }
        game.bestTime = rec.best.time;
        game.bestStars = rec.best.stars;
        saveFlowBest(courseKey, "daily");
        unlockAchievement("first_finish");
        unlockAchievement("daily_runner");
        if (rec.streak >= 3) {
            unlockAchievement("streak_3");
        }
        if (game.falls === 0) {
            unlockAchievement("no_fall");
        }
        if (game.stars >= activeDailyStarsTotal) {
            unlockAchievement("star_collector");
        }
        checkProgressAchievements();
    } else {
        const dBest = getDailyBest(dateKey);
        game.newBest = false;
        game.bestTime = dBest.time;
        game.bestStars = dBest.stars;
    }
    ghost.hideGhost();
    game.progress = 1;
    setCameraMode("finish", false);
    sfx.finish(game.newBest ? "gold" : "silver");
    hud.showResults();
}

function finishRun(): void {
    const c = currentCourse();
    const unranked = activeMutators.length > 0;
    game.phase = "finished";
    game.finalTime = game.time;
    finishHold = 0;
    const medal = unranked ? "none" : medalForTime(c.id, game.finalTime);
    game.medal = medal;
    marblePosition(POS);
    ghost.saveLastRun(POS, marbleRoot.quaternion);
    game.newBest = !unranked && (best.time === 0 || game.finalTime < best.time);
    if (!unranked) {
        if (game.newBest) {
            writeBest({ time: game.finalTime, stars: game.stars });
        }
        if (game.newBest || !ghost.hasPbGhost()) {
            ghost.saveGhostBest(c.id, POS, marbleRoot.quaternion, activeMode, c.samples, c.finishS);
        }
        saveFlowBest(c.id, activeMode);
        unlockAchievement("first_finish");
        if (game.falls === 0) {
            unlockAchievement("no_fall");
        }
        if (game.stars >= c.stars.length) {
            unlockAchievement("star_collector");
        }
        if (c.id === "windworks") {
            unlockAchievement("windmaster");
        }
        if (activeMode === "mirror") {
            unlockAchievement("mirror_win");
        }
        if (activeMode === "stars") {
            unlockAchievement("star_attack_win");
        }
        checkProgressAchievements();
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
        if (activeMode === "endless" || activeMode === "daily") {
            clearEndless();
            activeMode = "classic";
            applyModeEffects();
        }
        selectCourse(id);
    }
};
hud.hudActions.onSelectMode = (mode: GameMode) => {
    if (game.phase === "title" && activeMode !== mode) {
        sfx.click();
        const wasProc = activeMode === "endless" || activeMode === "daily";
        activeMode = mode;
        if (mode === "endless") {
            hideAllCourseWorlds();
            fx.clearCourseFeatures();
            initEndless();
            endlessBestDist = Math.max(0, storage.get<number>(ENDLESS_BEST_KEY, 0));
            game.bestTime = endlessBestDist;
            game.starsTotal = 0;
            ghost.clearPaceGhosts();
            ghost.hideGhost();
            progressS = 1.2;
            applyModeEffects();
            applyCourseMood(COURSES[0]!.mood);
            applyLandmarkMood(COURSES[0]!.mood);
            setWeather("none");
            sfx.setMusicTheme("day");
            syncMarbleSun();
            ghost.syncGhostSun();
            applyMutatorEnvironment();
            holdMarble(1.2, POS, endlessCourse);
            snapCamera();
        } else if (mode === "daily") {
            activeDailyDateKey = getDailyDateKey();
            hideAllCourseWorlds();
            fx.clearCourseFeatures();
            const info = initDaily(activeDailyDateKey);
            activeDailyStarsTotal = info.starsTotal;
            const dBest = getDailyBest(activeDailyDateKey);
            game.bestTime = dBest.time;
            game.bestStars = dBest.stars;
            game.starsTotal = info.starsTotal;
            ghost.clearPaceGhosts();
            ghost.loadGhost(dailyCourseId(activeDailyDateKey), "daily", endlessCourse.samples, Math.max(1, dailyFinishS));
            progressS = 1.2;
            applyModeEffects();
            applyDailyEnvironment(activeDailyDateKey);
            applyMutatorEnvironment();
            holdMarble(1.2, POS, endlessCourse);
            snapCamera();
        } else {
            if (wasProc) {
                clearEndless();
                selectCourse(currentCourse().id);
            }
            best = readBestFor(currentCourse().id, activeMode);
            refreshPaceGhostsForCourse();
            ghost.loadGhost(currentCourse().id, activeMode, currentCourse().samples, currentCourse().finishS);
            snapshotBest();
            applyModeEffects();
            applyMutatorEnvironment();
        }
        hud.refreshTrackSelection();
    }
};
hud.hudActions.onNextCourse = () => {
    if (game.phase === "finished") {
        nextCourse();
    }
};
hud.hudActions.onSelectSkin = (id: string) => {
    if (game.phase !== "title") {
        return;
    }
    const check = isSkinUnlocked(id, getProgressStats());
    if (!check.unlocked) {
        sfx.bonk();
        hud.toast(`UNLOCK: ${check.reason}`, "warn");
        return;
    }
    sfx.click();
    setMarbleSkin(id);
    hud.refreshSkinSelection();
};
hud.hudActions.onSelectTrail = (id) => {
    if (game.phase !== "title") {
        return;
    }
    const res = setActiveTrail(id);
    if (!res.ok) {
        sfx.bonk();
        hud.toast(`UNLOCK: ${res.reason}`, "warn");
        return;
    }
    sfx.click();
    refreshActiveTrail();
    hud.refreshSkinSelection();
};
hud.hudActions.getActiveMode = () => activeMode;
hud.hudActions.getDailyDateKey = () => activeDailyDateKey;
hud.hudActions.getDailyStreak = () => getDailyStreak();
hud.hudActions.getFlow = () => getFlowSnapshot();
hud.hudActions.getCourseMedal = (id: string) => medalForTime(id, readBestFor(id, activeMode).time);
hud.hudActions.getStyleBadge = (id: string) => styleTierLabel(readBestStyle(id, activeMode));
hud.hudActions.getRivalProgress = () => ({
    progress: game.phase === "running" && activeMode !== "endless" ? ghost.getGhostProgress(game.time) : -1,
    kind: ghost.getActiveGhostKind(),
});
hud.hudActions.hasMutator = (id: MutatorId) => hasMutator(activeMutators, id);
hud.hudActions.hasActiveMutators = () => activeMutators.length > 0;
hud.hudActions.onToggleMutator = (id: MutatorId) => {
    if (game.phase !== "title") {
        return;
    }
    sfx.click();
    activeMutators = toggleMutatorId(activeMutators, id);
    applyMutatorEnvironment();
    hud.refreshTrackSelection();
};
hud.hudActions.getPaceLabel = () => pacePreferenceLabel(ghost.getPacePreference());
hud.hudActions.onCyclePace = () => {
    sfx.click();
    ghost.setPacePreference(nextPacePreference(ghost.getPacePreference()));
    if (ghost.getActiveGhostKind() === "none") {
        ghost.hideGhost();
    }
    hud.refreshMute();
};
hud.hudActions.hasReplay = () => activeMode !== "endless" && ghost.hasReplay();
hud.hudActions.onReplay = startReplay;
hud.hudActions.onExitReplay = stopReplay;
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

    const isEndless = activeMode === "endless";
    const isDaily = activeMode === "daily";
    const isProc = isEndless || isDaily;
    updateFlow(dt);
    const c = currentCourse();
    const track = isProc ? endlessCourse : c;
    const pos = marblePosition(POS);
    flatForwardAt(track, progressS, FWD);
    flatRightAt(track, progressS, RIGHT);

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
            landedAirTime = airTime;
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
        if (fwdSpeed < MAX_SPEED * mutPhys.maxSpeedMult) {
            const a = ACCEL * mp.accelMult * mutPhys.accelMult * forward * (grounded ? 1 : AIR_ACCEL / ACCEL);
            fxForce += FWD.x * a;
            fzForce += FWD.z * a;
        }
    } else if (forward < 0) {
        if (fwdSpeed > 0.5) {
            const a = BRAKE_DECEL * forward * (grounded ? 1 : 0.12);
            fxForce += FWD.x * a;
            fzForce += FWD.z * a;
        } else {
            const a = ACCEL * mp.accelMult * mutPhys.accelMult * 0.55 * forward * (grounded ? 1 : 0.4);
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
        let onIce = mutPhys.allIce;
        if (!onIce) {
            if (isProc) {
                onIce = queryEndlessSurface(progressS).onIce;
            } else {
                for (const iz of c.iceZones) {
                    if (progressS >= iz.s0 && progressS <= iz.s1) {
                        onIce = true;
                        break;
                    }
                }
            }
        }
        onIceNow = onIce;
        const grip = STEER_DAMPING * (steer === 0 ? 1.35 : 1) * (onIce ? 0.22 : 1);
        fxForce -= RIGHT.x * sideSpeed * grip;
        fzForce -= RIGHT.z * sideSpeed * grip;
    } else {
        onIceNow = false;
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

    // --- Procedural Endless / Daily obstacles ---
    if (isProc) {
        const surf = queryEndlessSurface(progressS);
        const onPad = surf.inBoost ? surf.boostId : -1;
        if (onPad >= 0 && onPad !== padLatch && respawnGrace <= 0) {
            const sm = sampleAt(endlessCourse, progressS);
            const curV = body.linvel();
            const curFlat = Math.hypot(curV.x, curV.z);
            const dv = Math.max(0, Math.min(BOOST_IMPULSE, 12.8 + mutPhys.boostCapAdd - curFlat));
            if (dv > 0) {
                body.applyImpulse({ x: sm.tx * dv * MARBLE_MASS, y: 0, z: sm.tz * dv * MARBLE_MASS }, true);
            }
            const bv = body.linvel();
            body.setAngvel({ x: bv.z / MARBLE_RADIUS, y: 0, z: -bv.x / MARBLE_RADIUS }, true);
            boostFlash = 0.55;
            sfx.boost();
            addCameraShake(0.08);
            addFovKick(3.2);
            fx.boostFx();
            triggerFlowReward(90, "BOOST");
        }
        padLatch = onPad;

        checkEndlessPickups(
            pos,
            MARBLE_RADIUS,
            () => {
                game.stars += 1;
                sfx.star(game.stars);
                triggerFlowReward(120, "STAR");
            },
            (nx, nz, push) => {
                body.setTranslation({ x: pos.x + nx * push, y: pos.y, z: pos.z + nz * push }, true);
                const cv = body.linvel();
                const vn = cv.x * nx + cv.z * nz;
                const dv = Math.max(4.6, -vn * 1.15) * mp.bumperResist - vn;
                body.setLinvel({ x: cv.x + nx * dv, y: Math.max(cv.y, 0.35), z: cv.z + nz * dv }, true);
                sfx.bumper();
                addCameraShake(0.15);
            },
            (rgS) => {
                const sm = sampleAt(endlessCourse, rgS);
                const cv = body.linvel();
                const dv = Math.max(0, Math.min(BOOST_IMPULSE * 1.15, 14.0 + mutPhys.boostCapAdd - Math.hypot(cv.x, cv.z)));
                const flatLen = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
                body.setLinvel({ x: cv.x + (sm.tx / flatLen) * dv, y: Math.max(cv.y, 1.8), z: cv.z + (sm.tz / flatLen) * dv }, true);
                const bv = body.linvel();
                body.setAngvel({ x: bv.z / MARBLE_RADIUS, y: 0, z: -bv.x / MARBLE_RADIUS }, true);
                boostFlash = 0.65;
                sfx.ring();
                addCameraShake(0.14);
                addFovKick(5.2);
                hud.toast("TURBO RING", "good");
                triggerFlowReward(200, "TURBO RING", true, true);
                unlockAchievement("ring_master");
            },
        );

        inUpdraftNow = false;
        const pUpMult = activeForm === "bubble" ? 1.08 : activeForm === "glass" ? 0.24 : 0.03;
        const pWindMult = activeForm === "bubble" ? 1.55 : activeForm === "glass" ? 0.5 : 0.08;
        if (smashWarnCooldown > 0) {
            smashWarnCooldown = Math.max(0, smashWarnCooldown - dt);
        }
        checkEndlessMorphProps(
            pos,
            progressS,
            activeForm,
            MARBLE_RADIUS,
            (liftForce) => {
                inUpdraftNow = true;
                body.addForce({ x: 0, y: liftForce * pUpMult * MARBLE_MASS, z: 0 }, true);
                if (activeForm === "bubble") {
                    unlockAchievement("sky_soarer");
                    const cv = body.linvel();
                    if (cv.y < 3.4) {
                        body.setLinvel({ x: cv.x, y: cv.y + 4.8 * dt, z: cv.z }, true);
                    }
                    if (consumeCleanSwap("bubble")) {
                        triggerFlowReward(180, "CLEAN SWAP", true, true);
                        hud.toast("CLEAN SWAP!", "good");
                    }
                }
            },
            (dir, strength) => {
                const f = dir * strength * pWindMult * MARBLE_MASS;
                body.addForce({ x: RIGHT.x * f, y: 0, z: RIGHT.z * f }, true);
            },
            (ws) => {
                hitstopT = 0.045;
                sfx.smash();
                addCameraShake(0.24);
                addFovKick(5.2);
                flatForwardAt(endlessCourse, ws, TMP_FWD);
                const cv = body.linvel();
                const boost = Math.max(0, Math.min(2.0, 14.2 - Math.hypot(cv.x, cv.z)));
                body.setLinvel({ x: cv.x + TMP_FWD.x * boost, y: cv.y, z: cv.z + TMP_FWD.z * boost }, true);
                if (consumeCleanSwap("lead")) {
                    triggerFlowReward(240, "CLEAN SWAP", true, true);
                    hud.toast("CLEAN SMASH!", "good");
                } else {
                    triggerFlowReward(160, "SMASHED", true, false);
                    hud.toast("SMASHED!", "good");
                }
                unlockAchievement("crystal_breaker");
            },
            (ws, wx, _wy, wz) => {
                flatForwardAt(endlessCourse, ws, TMP_FWD);
                const along = (pos.x - wx) * TMP_FWD.x + (pos.z - wz) * TMP_FWD.z;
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
            },
        );
        return;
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
        const dv = Math.max(0, Math.min(BOOST_IMPULSE, 12.8 + mutPhys.boostCapAdd - curFlat));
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
        triggerFlowReward(90, "BOOST");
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
            const dv = Math.max(0, Math.min(BOOST_IMPULSE * 1.15, 14.0 + mutPhys.boostCapAdd - curFlat));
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
            triggerFlowReward(200, "TURBO RING", true, true);
            unlockAchievement("ring_master");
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
                unlockAchievement("sky_soarer");
                const cv = body.linvel();
                if (cv.y < 3.4) {
                    body.setLinvel({ x: cv.x, y: cv.y + 4.8 * dt, z: cv.z }, true);
                }
                if (consumeCleanSwap("bubble")) {
                    triggerFlowReward(180, "CLEAN SWAP", true, true);
                    hud.toast("CLEAN SWAP!", "good");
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
                if (consumeCleanSwap("lead")) {
                    triggerFlowReward(240, "CLEAN SWAP", true, true);
                    hud.toast("CLEAN SMASH!", "good");
                } else {
                    triggerFlowReward(160, "SMASHED", true, false);
                    hud.toast("SMASHED!", "good");
                }
                unlockAchievement("crystal_breaker");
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
        const nmCd = (bumperNearMissCd[i] ?? 0) - dt;
        bumperNearMissCd[i] = nmCd > 0 ? nmCd : 0;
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
        } else if (nmCd <= 0 && cd <= 0 && Math.hypot(v.x, v.z) > 6.5 && pos.y - bm.y > -0.1 && pos.y - bm.y < 0.56) {
            const nearD = minD + 0.42;
            if (distSq < nearD * nearD) {
                bumperNearMissCd[i] = 1.2;
                triggerFlowReward(140, "NEAR MISS", true, true);
            }
        }
    }

    // Swinging pendulum sweepers: bias knockback along the paddle's live swing tangent.
    for (let i = 0; i < c.sweepers.length; i += 1) {
        const cd = (sweeperCooldown[i] ?? 0) - dt;
        sweeperCooldown[i] = cd > 0 ? cd : 0;
        const nmCd = (sweeperNearMissCd[i] ?? 0) - dt;
        sweeperNearMissCd[i] = nmCd > 0 ? nmCd : 0;
        const angVel = fx.getSweeperPaddle(i, TMP_PAD);
        const dx = pos.x - TMP_PAD.x;
        const dy = pos.y - TMP_PAD.y;
        const dz = pos.z - TMP_PAD.z;
        const minD = MARBLE_RADIUS + 0.18;
        const d2 = dx * dx + dz * dz;
        if (Math.abs(dy) < 0.34 && d2 < minD * minD) {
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
        } else if (nmCd <= 0 && cd <= 0 && Math.abs(dy) < 0.4 && Math.hypot(v.x, v.z) > 6.5) {
            const nearD = minD + 0.44;
            if (d2 < nearD * nearD) {
                sweeperNearMissCd[i] = 1.2;
                triggerFlowReward(170, "NEAR MISS", true, true);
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
    const isEndless = activeMode === "endless";
    const isDaily = activeMode === "daily";
    const isProc = isEndless || isDaily;
    if (game.phase === "title") {
        progressS = isProc ? 1.2 : c.startS;
        holdMarble(progressS, POS, isProc ? endlessCourse : undefined);
        if (isProc) {
            updateEndless(progressS, dt);
        }
        if (drive.confirmPressed) {
            beginCountdown();
        }
    } else if (game.phase === "countdown") {
        holdMarble(isProc ? 1.2 : c.startS, POS, isProc ? endlessCourse : undefined);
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
            placeMarble(isProc ? 1.2 : c.startS, 1.3, MARBLE_RADIUS + 0.05, isProc ? endlessCourse : undefined);
            progressS = isProc ? 1.2 : c.startS;
            if (!isEndless) {
                ghost.startGhostRun();
            }
        }
    } else if (game.phase === "running") {
        updateRunning(dt);
    } else if (game.phase === "finished") {
        if (replaying) {
            replayT += dt;
            if (!ghost.stepReplay(replayT, REPLAY_POS) || drive.confirmPressed || drive.pausePressed) {
                drive.pausePressed = false;
                stopReplay();
            } else {
                const dur = Math.max(0.1, ghost.getReplayDuration());
                const maxS = isDaily ? Math.max(1.2, dailyFinishS) : c.finishS;
                replayS = MathUtils.lerp(isProc ? 1.2 : c.startS, maxS, Math.min(1, replayT / dur));
                game.speed = 0;
            }
        } else {
            finishHold += dt;
            marblePosition(POS);
            updateProgress(POS);
            const v = marbleBody.linvel();
            game.speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
            if (drive.confirmPressed && finishHold > 0.9) {
                beginCountdown();
            }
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
    const isEndless = activeMode === "endless";
    const isDaily = activeMode === "daily";
    const isProc = isEndless || isDaily;
    const track = isProc ? endlessCourse : c;
    const pos = marblePosition(POS);
    updateProgress(pos);
    if (isEndless) {
        game.time = Math.max(0, progressS - 1.2);
        updateEndless(progressS, dt);
        const moodIdx = Math.floor(game.time / 180) % COURSES.length;
        if (moodIdx !== endlessMoodIdx) {
            endlessMoodIdx = moodIdx;
            const mc = COURSES[moodIdx]!;
            applyCourseMood(mc.mood);
            applyLandmarkMood(mc.mood);
            setWeather(mutPhys.stormFog ? "rain" : mc.weather);
            sfx.setMusicTheme(sfx.themeForCourse(mc.id));
            syncMarbleSun();
            ghost.syncGhostSun();
        }
    } else {
        game.time += dt;
        if (isDaily) {
            updateEndless(progressS, dt);
        }
        ghost.stepGhost(game.time, pos, marbleRoot.quaternion);
    }
    if (respawnGrace > 0) {
        respawnGrace -= dt;
    }
    if (boostFlash > 0) {
        boostFlash -= dt;
    }

    const v = marbleBody.linvel();
    game.speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    if (game.speed >= 13.5) {
        unlockAchievement("speed_demon");
    }
    if (onIceNow && grounded && game.speed >= 10.0) {
        unlockAchievement("ice_drifter");
    }
    const driftRes = tickIceDriftFlow(dt, onIceNow && grounded && Math.abs(drive.steer) > 0.15, game.speed);
    if (driftRes !== undefined && driftRes.combo >= 5) {
        unlockAchievement("flow_x5");
    }
    game.grounded = grounded;
    game.boosting = boostFlash > 0;
    game.progress = isEndless
        ? (game.time % 200) / 200
        : isDaily
          ? MathUtils.clamp(progressS / Math.max(1, dailyFinishS), 0, 1)
          : MathUtils.clamp(progressS / c.finishS, 0, 1);

    // Landing effect (set during the physics step).
    if (landedImpact > 0) {
        const form = getMarbleMorph();
        const landSample = sampleAt(track, progressS);
        if (form === "lead") {
            const heavy = Math.min(1, landedImpact * 1.35);
            if (landedAirTime > 0.22 && landSample.ty < -0.05) {
                const fl = Math.max(1e-6, Math.hypot(landSample.tx, landSample.tz));
                const bonus = Math.min(3.2, 1.4 + landedAirTime * 2.4);
                marbleBody.setLinvel(
                    { x: v.x + (landSample.tx / fl) * bonus, y: v.y, z: v.z + (landSample.tz / fl) * bonus },
                    true,
                );
                boostFlash = Math.max(boostFlash, 0.45);
                sfx.slam();
                addCameraShake(0.2 + landedImpact * 0.12);
                addFovKick(3.8);
                fx.boostFx();
                const clean = consumeCleanSwap("lead");
                triggerFlowReward(clean ? 260 : 190, clean ? "CLEAN SLAM" : "SLOPE SLAM", true, true);
                hud.toast(clean ? "CLEAN SLOPE SLAM!" : "SLOPE SLAM!", "good");
                unlockAchievement("slope_slammer");
            } else {
                sfx.land(heavy);
                addCameraShake(0.11 + landedImpact * 0.16);
                if (landedImpact > 0.35) {
                    addFovKick(2.2);
                }
                fx.landFx(pos.x, pos.y - MARBLE_RADIUS, pos.z, heavy);
            }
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
        if (landedAirTime >= 0.72) {
            triggerFlowReward(Math.min(320, Math.round(landedAirTime * 160)), "AIR TIME", true, true);
        }
        landedImpact = 0;
        landedAirTime = 0;
    }

    // Falling off the run or manual reset.
    const here = sampleAt(track, progressS);
    const fell = pos.y < here.y - FALL_DEPTH || pos.y < -30;
    if (fell) {
        if (isEndless) {
            finishEndlessRun();
        } else {
            doRespawn(true);
        }
    } else if (!isEndless && drive.respawnPressed && respawnGrace <= 0) {
        doRespawn(false);
    }

    if (isDaily) {
        for (const cp of dailyCheckpoints) {
            if (cp.index > checkpointIdx && progressS >= cp.s) {
                checkpointIdx = cp.index;
                game.checkpoint = cp.index;
                const delta = ghost.recordSplit(cp.index - 1, game.time);
                sfx.checkpoint();
                markDailyCheckpoint(cp.index);
                if (delta !== undefined) {
                    const sign = delta <= 0 ? "" : "+";
                    hud.toastSplit("CHECKPOINT", `${sign}${delta.toFixed(2)}s`, delta <= 0 ? "ahead" : "behind");
                } else {
                    hud.toast("CHECKPOINT", "good");
                }
            }
        }
        if (dailyFinishS > 0 && progressS >= dailyFinishS) {
            finishDailyRun();
        }
    } else if (!isEndless) {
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
                triggerFlowReward(120, "STAR");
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

        // Finish line (with Star Attack barrier).
        if (starBlockCooldown > 0) {
            starBlockCooldown -= dt;
        }
        if (progressS >= c.finishS) {
            if (activeMode === "stars" && game.stars < c.stars.length) {
                if (starBlockCooldown <= 0) {
                    starBlockCooldown = 1.1;
                    const lv = marbleBody.linvel();
                    flatForwardAt(c, c.finishS, FWD);
                    const back = Math.max(4.5, Math.hypot(lv.x, lv.z) * 0.55);
                    marbleBody.setLinvel({ x: -FWD.x * back, y: Math.max(1.2, lv.y), z: -FWD.z * back }, true);
                    sfx.bonk();
                    addCameraShake(0.14);
                    hud.toast(`NEED ALL ${c.stars.length} STARS (${game.stars}/${c.stars.length})`, "warn");
                }
            } else {
                finishRun();
            }
        }
    }
}

/** Chase camera, sky dome and stagger animation. Runs after physics and animations. */
export function lateUpdate(dt: number): void {
    marblePosition(POS);
    const useProc = activeMode === "endless" || activeMode === "daily";
    updateCamera(
        dt,
        replaying ? REPLAY_POS : POS,
        replaying ? replayS : progressS,
        game.speed,
        game.phase === "running" ? steerSmooth : 0,
        replaying ? 0 : lowBlend,
        useProc ? { samples: endlessCourse.samples, startS: 1.2 } : undefined,
    );
    const flash = updateWeather(dt, gameCamera.position);
    setLightningFlash(flash);
    skyDome.position.copy(gameCamera.position);
}
