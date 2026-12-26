import RAPIER from "@dimforge/rapier3d-compat";
import { MathUtils, Vector3 } from "three";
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
} from "../../src/settings";
import { BestRecord, game, MedalKind } from "../../src/game/state";
import { COURSES, COURSE_STEP, currentCourse, flatForwardAt, flatRightAt, sampleAt, setCourse } from "../../src/track/course";
import { applyCourseMood, onWebGLContextState, renderer, scene, setLightningFlash, setStormFogOverride, skyDome, updateSunFollow, webglLost } from "./environment";
import { applyLandmarkMood } from "./landmarks";
import { activateCourseWorld, ensureWorldLoaded, hideAllCourseWorlds, isWorldLoaded } from "./world";
import { createMarblePhysics, getMarbleMorph, getMarbleSkin, holdMarble, marbleBody, marbleCollider, marbleMesh, marblePosition, placeMarble, setMarbleGravityMult, setMarbleMorph, setMarbleSkin, syncMarbleSun, syncMarbleVisual, tickMarbleScale } from "./marble";
import { MORPH_PROFILES, MorphForm, nextMorphForm } from "./morph";
import { addCameraShake, addFovKick, gameCamera, setCameraMode, snapCamera, updateCamera } from "./camera";
import { calibrateTilt, drive, pollInput, setMirrorInput } from "./input";
import { burst, setTrailStyle, updateParticles } from "./particles";
import { haptics } from "./haptics";
import { setWakeLockWanted } from "./wakelock";
import { bestKey, GameMode } from "./modes";
import { getActiveTrail, getProgressStats, isSkinUnlocked, medalForTime, setActiveTrail, styleTierLabel } from "./progression";
import { setWeather, updateWeather } from "./weather";
import { checkProgressAchievements, onAchievementUnlocked, unlockAchievement } from "./achievements";
import { checkEndlessMorphProps, checkEndlessPickups, clearEndless, dailyCheckpoints, dailyFinishS, endlessCourse, initDaily, initEndless, markDailyCheckpoint, queryEndlessSurface, resetDailyFeatures, resetEndlessMorphProps, updateEndless } from "./endless";
import { buildShareUrl, fetchGhost, parseShareParams, submitRun } from "./online";
import { dailyCourseId, getDailyBest, getDailyDateKey, getDailyStreak, getDailyThemeId, recordDailyCompletion } from "./daily";
import { addFlowEvent, consumeCleanSwap, getFlowSnapshot, noteFlowMorph, readBestStyle, resetFlow, saveFlowBest, tickIceDriftFlow, updateFlow } from "./flow";
import { computeMutatorPhysics, hasMutator, MutatorId, toggleMutatorId } from "../../src/shared/mutators";
import { buildPaceGhost, nextPacePreference, pacePreferenceLabel } from "../../src/shared/pace";
import * as hud from "./hud";
import * as sfx from "./audio";
import * as fx from "./features";
import * as ghost from "./ghost";
import * as swarm from "./swarm";

const STAR_RADIUS = 0.78;
const COUNTDOWN_STEP = 0.8;
const COUNTDOWN_FROM = 2.4;

const FWD = new Vector3();
const RIGHT = new Vector3();
const POS = new Vector3();
const VEL = new Vector3();
const TMP_PAD = new Vector3();
let RAY: RAPIER.Ray;

let physicsWorld: RAPIER.World;
let activeMode: GameMode = "classic";
let activeMutators: MutatorId[] = [];
let mutPhys = computeMutatorPhysics(activeMutators);
let replaying = false;
let replayT = 0;
let replayS = 1.2;
const REPLAY_POS = new Vector3();
let lastSubmittedGhostId: string | null = null;
let lastRunGhostData: { frames: number[]; splits: number[] } | null = null;
let starBlockCooldown = 0;
let best: BestRecord = { time: 0, stars: 0 };
let progressS = 1.2;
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
let slowMoT = 0;
let hitstopT = 0;
let landedImpact = 0;
let landedAirTime = 0;
let respawnGrace = 0;
let finishHold = 0;
let steerSmooth = 0;
let lowBlend = 0;
let inUpdraftNow = false;
let updraftBlend = 0;
let morphCooldown = 0;
let pendingSwarmToast = 0;
let activeDailyDateKey = getDailyDateKey();
let activeDailyThemeId = "skyrail";
let activeDailyStarsTotal = 5;
let bumperCooldown: number[] = [];
let sweeperCooldown: number[] = [];
let bumperNearMissCd: number[] = [];
let sweeperNearMissCd: number[] = [];
let ringUsed: boolean[] = [];
let smashBroken: boolean[] = [];
let smashWarnCooldown = 0;
let shadowDist: number | null = null;
const shadowNormal = new Vector3(0, 1, 0);
const TMP_FWD = new Vector3();
const TMP_RIGHT = new Vector3();
const pausedPos = new Vector3();
const pausedVel = new Vector3();
const pausedAng = new Vector3();
let hasPausedPose = false;

function readBest(courseId: string, mode: GameMode = activeMode): BestRecord {
  try {
    const raw = localStorage.getItem(bestKey(courseId, mode));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BestRecord>;
      return { time: Number(parsed.time) || 0, stars: Number(parsed.stars) || 0 };
    }
  } catch { /* ignore */ }
  return { time: 0, stars: 0 };
}

function writeBest(courseId: string, rec: BestRecord, mode: GameMode = activeMode): void {
  best = { ...rec };
  try { localStorage.setItem(bestKey(courseId, mode), JSON.stringify(rec)); } catch { /* ignore */ }
}

function medalFor(courseId: string, time: number): MedalKind {
  return medalForTime(courseId, time);
}

function applyModeEffects(): void {
  const isMirror = activeMode === "mirror";
  setMirrorInput(isMirror);
  const canvas = document.getElementById("game-canvas");
  if (canvas) canvas.classList.toggle("mirror", isMirror);
}

function refreshActiveTrail(): void {
  const tr = getActiveTrail();
  setTrailStyle(tr.from, tr.to, Boolean(tr.rainbow));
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
    const mc = COURSES[Math.max(0, endlessMoodIdx) % COURSES.length];
    setWeather(mc.weather);
  } else if (activeMode === "daily") {
    const tc = COURSES.find((item) => item.id === activeDailyThemeId) ?? COURSES[0];
    setWeather(tc.weather);
  } else {
    setWeather(currentCourse().weather);
  }
}

function stopReplay(): void {
  if (!replaying) return;
  replaying = false;
  replayT = 0;
  ghost.hideGhost();
  marbleMesh.visible = true;
  setCameraMode("finish", true);
  hud.hideReplayOverlay();
}

function startReplay(): void {
  if (game.phase !== "finished" || !ghost.hasReplay()) return;
  sfx.click();
  replaying = true;
  replayT = 0;
  replayS = activeMode === "daily" ? 1.2 : currentCourse().startS;
  marbleMesh.visible = false;
  hud.showReplayOverlay();
  setCameraMode("replay", true);
}

let courseSwitchSeq = 0;
let switchingCourse = false;

function applyLoadedCourse(id: string): void {
  const c = setCourse(id);
  activateCourseWorld(physicsWorld, c.id);
  applyCourseMood(c.mood);
  applyLandmarkMood(c.mood);
  setWeather(c.weather);
  sfx.setMusicTheme(sfx.themeForCourse(c.id));
  syncMarbleSun();
  ghost.syncGhostSun();
  fx.rebuildCourseFeatures(physicsWorld);
  bumperCooldown = c.bumpers.map(() => 0);
  sweeperCooldown = c.sweepers.map(() => 0);
  bumperNearMissCd = c.bumpers.map(() => 0);
  sweeperNearMissCd = c.sweepers.map(() => 0);
  ringUsed = c.boostRings.map(() => false);
  smashBroken = c.smashWalls.map(() => false);
  best = readBest(c.id, activeMode);
  refreshPaceGhostsForCourse();
  ghost.loadGhost(c.id, activeMode, c.samples, c.finishS);
  applyModeEffects();
  applyMutatorEnvironment();
  game.courseId = c.id;
  game.courseTitle = c.title;
  game.starsTotal = c.stars.length;
  game.checkpointsTotal = c.checkpoints.length;
  game.bestTime = best.time;
  game.bestStars = best.stars;
  progressS = c.startS;
  checkpointIdx = 0;
  holdMarble(c.startS, POS);
  snapCamera();
  hud.refreshTrackSelection();
}

async function selectCourse(id: string): Promise<void> {
  const seq = ++courseSwitchSeq;
  switchingCourse = true;
  if (!isWorldLoaded(id)) hud.toast("LOADING COURSE...", "info");
  try {
    await ensureWorldLoaded(id);
    if (seq !== courseSwitchSeq) return;
    applyLoadedCourse(id);
  } catch (err) {
    console.error(err);
    if (seq === courseSwitchSeq) hud.toast("FAILED TO LOAD COURSE", "warn");
  } finally {
    if (seq === courseSwitchSeq) switchingCourse = false;
  }
}

const ENDLESS_BEST_KEY = "skyrail.endless.best.v1";
let endlessBestDist = 0;
let endlessMoodIdx = -1;

function readEndlessBest(): number {
  try {
    return Math.max(0, Number(localStorage.getItem(ENDLESS_BEST_KEY)) || 0);
  } catch {
    return 0;
  }
}

function writeEndlessBest(dist: number): void {
  endlessBestDist = dist;
  try {
    localStorage.setItem(ENDLESS_BEST_KEY, String(dist));
  } catch {
    /* ignore */
  }
}

function applyMorph(form: MorphForm, silent: boolean = false): void {
  if (!silent && mutPhys.glassOnly && form !== "glass") {
    if (smashWarnCooldown <= 0) {
      smashWarnCooldown = 0.8;
      sfx.bonk();
      haptics.tap();
      hud.toast("GLASS ONLY", "warn");
    }
    return;
  }
  if (!silent && (morphCooldown > 0 || form === getMarbleMorph())) return;
  setMarbleMorph(form);
  hud.refreshMorphBadge(form);
  if (silent) {
    morphCooldown = 0;
    return;
  }
  noteFlowMorph(form);
  morphCooldown = 0.22;
  const prof = MORPH_PROFILES[form];
  marblePosition(POS);
  burst(
    POS.x,
    POS.y,
    POS.z,
    18,
    prof.particleFrom,
    prof.particleTo,
    1.4,
    4.2,
    0.22,
    0.45,
    0.22,
    0.0,
    form === "lead" ? -7.5 : form === "bubble" ? 2.4 : -1.5,
    2.6,
    form === "bubble" ? 0.6 : 0.0,
  );
  sfx.morph(form);
  haptics.tap();
  addCameraShake(form === "lead" ? 0.08 : 0.04);
}

function finishEndlessRun(): void {
  const dist = Math.floor(Math.max(0, progressS - 1.2));
  const unranked = activeMutators.length > 0;
  game.phase = "finished";
  game.finalTime = dist;
  finishHold = 0;
  game.medal = "none";
  game.newBest = !unranked && dist > endlessBestDist;
  lastRunGhostData = null;
  lastSubmittedGhostId = null;
  if (game.newBest) writeEndlessBest(dist);
  if (!unranked) {
    saveFlowBest("endless", "endless");
    checkProgressAchievements();
  }
  game.bestTime = endlessBestDist;
  game.progress = 1;
  swarm.hideSwarm();
  setCameraMode("finish", false);
  setWakeLockWanted(false);
  if (game.newBest) slowMoT = 0.85;
  sfx.finish(game.newBest ? "gold" : "none");
  haptics.finish(game.newBest);
  addCameraShake(0.16);
  hud.showResults();
}

function triggerFlowReward(points: number, label: string, bumpCombo: boolean = true, withChime: boolean = false): void {
  const res = addFlowEvent(points, label, bumpCombo);
  if (res.combo >= 5) unlockAchievement("flow_x5");
  if (withChime) sfx.flowChime(res.combo);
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
  ghost.saveLastRun(POS, marbleMesh.quaternion);
  lastRunGhostData = unranked ? null : ghost.getRecordedGhost(POS, marbleMesh.quaternion);
  lastSubmittedGhostId = null;
  if (!unranked) {
    const rec = recordDailyCompletion(game.finalTime, game.stars, dateKey);
    game.newBest = rec.newBest;
    if (rec.newBest || !ghost.hasPbGhost()) {
      ghost.saveGhostBest(courseKey, POS, marbleMesh.quaternion, "daily", endlessCourse.samples, Math.max(1, dailyFinishS));
    }
    game.bestTime = rec.best.time;
    game.bestStars = rec.best.stars;
    saveFlowBest(courseKey, "daily");
    unlockAchievement("first_finish");
    unlockAchievement("daily_runner");
    if (rec.streak >= 3) unlockAchievement("streak_3");
    if (game.falls === 0) unlockAchievement("no_fall");
    if (game.stars >= activeDailyStarsTotal) unlockAchievement("star_collector");
    checkProgressAchievements();
  } else {
    const dBest = getDailyBest(dateKey);
    game.newBest = false;
    game.bestTime = dBest.time;
    game.bestStars = dBest.stars;
  }
  ghost.hideGhost();
  swarm.hideSwarm();
  game.progress = 1;
  setCameraMode("finish", false);
  setWakeLockWanted(false);
  if (game.newBest) slowMoT = 0.85;
  sfx.finish(game.newBest ? "gold" : "silver");
  haptics.finish(game.newBest);
  addCameraShake(game.newBest ? 0.18 : 0.08);
  fx.finishFx();
  hud.showResults();
}

function applyDailyEnvironment(dateKey: string): void {
  activeDailyDateKey = dateKey;
  activeDailyThemeId = getDailyThemeId(dateKey);
  const themeCourse = COURSES.find((item) => item.id === activeDailyThemeId) ?? COURSES[0];
  applyCourseMood(themeCourse.mood);
  applyLandmarkMood(themeCourse.mood);
  setWeather(themeCourse.weather);
  sfx.setMusicTheme(sfx.themeForCourse(themeCourse.id));
  syncMarbleSun();
  ghost.syncGhostSun();
}

function beginCountdown(): void {
  sfx.unlockAudio();
  stopReplay();
  const c = currentCourse();
  const isEndless = activeMode === "endless";
  const isDaily = activeMode === "daily";
  const useProc = isEndless || isDaily;
  if (isDaily) activeDailyDateKey = getDailyDateKey();
  const dBest = isDaily ? getDailyBest(activeDailyDateKey) : { time: 0, stars: 0 };
  game.phase = "countdown";
  game.paused = false;
  hasPausedPose = false;
  hud.hidePause();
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
  checkpointIdx = 0;
  progressS = useProc ? 1.2 : c.startS;
  countdownT = COUNTDOWN_FROM;
  countdownNumber = 0;
  padLatch = -1;
  jumpPadLatch = -1;
  bumperCooldown.fill(0);
  sweeperCooldown.fill(0);
  bumperNearMissCd.fill(0);
  sweeperNearMissCd.fill(0);
  ringUsed.fill(false);
  smashBroken.fill(false);
  smashWarnCooldown = 0;
  boostFlash = 0;
  slowMoT = 0;
  hitstopT = 0;
  landedImpact = 0;
  landedAirTime = 0;
  jumpBuffer = 0;
  airTime = 0;
  grounded = true;
  respawnGrace = 0;
  finishHold = 0;
  lowBlend = 0;
  inUpdraftNow = false;
  updraftBlend = 0;
  endlessMoodIdx = -1;
  pendingSwarmToast = 0;
  resetFlow(isEndless ? "endless" : isDaily ? dailyCourseId(activeDailyDateKey) : c.id, activeMode);
  applyMorph("glass", true);
  applyMutatorEnvironment();
  calibrateTilt();
  setWakeLockWanted(true);
  swarm.clearSwarm();
  if (isEndless) {
    hideAllCourseWorlds(physicsWorld);
    initEndless(physicsWorld);
    progressS = 1.2;
    applyCourseMood(COURSES[0].mood);
    applyLandmarkMood(COURSES[0].mood);
    setWeather("none");
    sfx.setMusicTheme("day");
    syncMarbleSun();
    ghost.syncGhostSun();
    fx.clearCourseFeatures();
    holdMarble(1.2, POS, endlessCourse);
  } else if (isDaily) {
    hideAllCourseWorlds(physicsWorld);
    fx.clearCourseFeatures();
    const info = initDaily(physicsWorld, activeDailyDateKey);
    activeDailyStarsTotal = info.starsTotal;
    game.starsTotal = info.starsTotal;
    applyDailyEnvironment(activeDailyDateKey);
    resetDailyFeatures();
    ghost.loadGhost(dailyCourseId(activeDailyDateKey), "daily", endlessCourse.samples, Math.max(1, dailyFinishS));
    holdMarble(1.2, POS, endlessCourse);
    void swarm.loadSwarm(dailyCourseId(activeDailyDateKey), "daily").then((n) => {
      if (n <= 0) return;
      if (game.phase === "running") hud.toast(`DAILY SWARM: ${n}`, "good");
      else if (game.phase === "countdown") pendingSwarmToast = n;
    });
  } else {
    fx.resetFeatures();
    holdMarble(c.startS, POS);
    void swarm.loadSwarm(c.id, activeMode).then((n) => {
      if (n <= 0) return;
      if (game.phase === "running") hud.toast(`SWARM: ${n} GHOSTS`, "good");
      else if (game.phase === "countdown") pendingSwarmToast = n;
    });
  }
  ghost.hideGhost();
  hud.hideScreens();
  hud.clearToast();
  setCameraMode("chase", false);
}

function setPaused(next: boolean): void {
  if (game.paused === next || (next && game.phase !== "running")) return;
  game.paused = next;
  if (next) {
    marblePosition(pausedPos);
    const v = marbleBody.linvel();
    const w = marbleBody.angvel();
    pausedVel.set(v.x, v.y, v.z);
    pausedAng.set(w.x, w.y, w.z);
    hasPausedPose = true;
    marbleBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    marbleBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    marbleBody.resetForces(true);
    setWakeLockWanted(false);
    hud.showPause();
  } else {
    if (hasPausedPose) {
      marbleBody.setTranslation({ x: pausedPos.x, y: pausedPos.y, z: pausedPos.z }, true);
      marbleBody.setLinvel({ x: pausedVel.x, y: pausedVel.y, z: pausedVel.z }, true);
      marbleBody.setAngvel({ x: pausedAng.x, y: pausedAng.y, z: pausedAng.z }, true);
      hasPausedPose = false;
    }
    setWakeLockWanted(game.phase === "running" || game.phase === "countdown");
    hud.hidePause();
  }
}

function returnToTitle(): void {
  const c = currentCourse();
  stopReplay();
  game.paused = false;
  hasPausedPose = false;
  game.phase = "title";
  slowMoT = 0;
  hitstopT = 0;
  inUpdraftNow = false;
  updraftBlend = 0;
  pendingSwarmToast = 0;
  applyMorph("glass", true);
  setWakeLockWanted(false);
  fx.resetFeatures();
  ghost.hideGhost();
  swarm.hideSwarm();
  hud.showTitle();
  hud.clearToast();
  setCameraMode("title", false);
  if (activeMode === "endless") {
    initEndless(physicsWorld);
    progressS = 1.2;
    holdMarble(1.2, POS, endlessCourse);
  } else if (activeMode === "daily") {
    initDaily(physicsWorld, activeDailyDateKey);
    resetDailyFeatures();
    progressS = 1.2;
    holdMarble(1.2, POS, endlessCourse);
  } else {
    holdMarble(c.startS, POS);
  }
}

function doRespawn(fell: boolean): void {
  const isDaily = activeMode === "daily";
  const c = currentCourse();
  const s = isDaily
    ? (checkpointIdx === 0 ? 1.2 : dailyCheckpoints[checkpointIdx - 1]?.s ?? 1.2)
    : (checkpointIdx === 0 ? c.startS : c.checkpoints[checkpointIdx - 1].s);
  progressS = s;
  placeMarble(s, 1.7, MARBLE_RADIUS + 0.07, isDaily ? endlessCourse : undefined);
  snapCamera();
  respawnGrace = 0.35;
  hitstopT = 0;
  inUpdraftNow = false;
  updraftBlend = 0;
  jumpBuffer = 0;
  airTime = 0;
  ringUsed.fill(false);
  smashBroken.fill(false);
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
    haptics.fall();
    if (!isDaily) fx.respawnFx(s);
    hud.flashVeil();
    hud.toast("FELL — BACK TO CHECKPOINT", "warn");
  } else {
    sfx.respawn();
    haptics.tap();
    if (!isDaily) fx.respawnFx(s);
  }
}

function updateProgress(pos: Vector3): void {
  const isProc = activeMode === "endless" || activeMode === "daily";
  const c = isProc ? endlessCourse : currentCourse();
  const samples = c.samples;
  if (samples.length === 0) return;
  const last = samples.length - 1;
  const center = Math.max(0, Math.min(last, Math.round((progressS - samples[0].s) / COURSE_STEP)));
  let bestI = center;
  let bestD = Infinity;
  for (let i = Math.max(0, center - 56); i <= Math.min(last, center + 56); i += 1) {
    const sm = samples[i];
    const d = (pos.x - sm.x) ** 2 + (pos.y - sm.y) ** 2 + (pos.z - sm.z) ** 2;
    if (d < bestD) { bestD = d; bestI = i; }
  }
  if (bestD > 9) {
    for (let i = 0; i <= last; i += 1) {
      const sm = samples[i];
      const d = (pos.x - sm.x) ** 2 + (pos.y - sm.y) ** 2 + (pos.z - sm.z) ** 2;
      if (d < bestD) { bestD = d; bestI = i; }
    }
  }
  const sm = samples[bestI];
  const fl = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
  const ds = ((pos.x - sm.x) * sm.tx + (pos.z - sm.z) * sm.tz) / fl;
  progressS = Math.max(0, Math.min(c.length, sm.s + MathUtils.clamp(ds, -COURSE_STEP, COURSE_STEP)));
}

function fixedUpdate(dt: number): void {
  const body = marbleBody;
  if (game.phase === "finished") {
    body.resetForces(true);
    const v = body.linvel();
    const damp = grounded ? 2.6 : 0.4;
    body.addForce({ x: -v.x * damp, y: 0, z: -v.z * damp }, true);
    physicsWorld.step();
    return;
  }
  if (game.phase !== "running" || game.paused) {
    return;
  }
  body.resetForces(true);
  const isEndless = activeMode === "endless";
  const isDaily = activeMode === "daily";
  const isProc = isEndless || isDaily;
  if (!isEndless) game.time += dt;
  updateFlow(dt);
  fx.stepSweepers(dt);
  const c = currentCourse();
  const track = isProc ? endlessCourse : c;
  const pos = marblePosition(POS);
  flatForwardAt(track, progressS, FWD);
  flatRightAt(track, progressS, RIGHT);

  const rayLen = MARBLE_RADIUS + 0.14;
  RAY.origin.x = pos.x; RAY.origin.y = pos.y; RAY.origin.z = pos.z;
  RAY.dir.x = 0; RAY.dir.y = -1; RAY.dir.z = 0;
  const hitDownInfo = physicsWorld.castRayAndGetNormal(RAY, 7.5, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, marbleCollider);
  const hitDown = Boolean(hitDownInfo && hitDownInfo.timeOfImpact <= rayLen);
  if (hitDownInfo) {
    shadowDist = hitDownInfo.timeOfImpact;
    shadowNormal.set(hitDownInfo.normal.x, hitDownInfo.normal.y, hitDownInfo.normal.z);
  } else {
    shadowDist = null;
    shadowNormal.set(0, 1, 0);
  }
  let hitLeft: RAPIER.RayColliderHit | null = null;
  if (!hitDown) {
    RAY.dir.x = -RIGHT.x * 0.6; RAY.dir.y = -0.8; RAY.dir.z = -RIGHT.z * 0.6;
    hitLeft = physicsWorld.castRay(RAY, rayLen, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, marbleCollider);
  }
  let hitRight: RAPIER.RayColliderHit | null = null;
  if (!hitDown && !hitLeft) {
    RAY.dir.x = RIGHT.x * 0.6; RAY.dir.y = -0.8; RAY.dir.z = RIGHT.z * 0.6;
    hitRight = physicsWorld.castRay(RAY, rayLen, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, marbleCollider);
  }

  const wasGrounded = grounded;
  grounded = Boolean(hitDown || hitLeft || hitRight);
  if (grounded) {
    if (!wasGrounded && airTime > 0.16) {
      landedImpact = Math.min(1, airTime / 0.5);
      landedAirTime = airTime;
    }
    airTime = 0;
  } else {
    airTime += dt;
  }

  const mp = MORPH_PROFILES[getMarbleMorph()];
  const v = body.linvel();
  const fwdSpeed = v.x * FWD.x + v.z * FWD.z;
  const sideSpeed = v.x * RIGHT.x + v.z * RIGHT.z;
  let fxForce = 0;
  let fzForce = 0;
  const control = respawnGrace > 0 ? 0.25 : 1;
  const forward = drive.forward * control;
  const steer = drive.steer * control;

  if (forward > 0 && fwdSpeed < MAX_SPEED * mutPhys.maxSpeedMult) {
    const a = ACCEL * mp.accelMult * mutPhys.accelMult * forward * (grounded ? 1 : AIR_ACCEL / ACCEL);
    fxForce += FWD.x * a; fzForce += FWD.z * a;
  } else if (forward < 0) {
    const a = (fwdSpeed > 0.5 ? BRAKE_DECEL : ACCEL * mp.accelMult * mutPhys.accelMult * 0.55) * forward * (grounded ? 1 : fwdSpeed > 0.5 ? 0.12 : 0.4);
    fxForce += FWD.x * a; fzForce += FWD.z * a;
  }
  if (steer !== 0) {
    const a = STEER_ACCEL * steer * (grounded ? 1 : 0.42);
    fxForce += RIGHT.x * a; fzForce += RIGHT.z * a;
  }
  if (grounded) {
    let onIce = mutPhys.allIce;
    if (!onIce) {
      if (isProc) {
        onIce = queryEndlessSurface(progressS).onIce;
      } else {
        for (const iz of c.iceZones) {
          if (progressS >= iz.s0 && progressS <= iz.s1) { onIce = true; break; }
        }
      }
    }
    onIceNow = onIce;
    const grip = STEER_DAMPING * (steer === 0 ? 1.35 : 1) * (onIce ? 0.22 : 1);
    fxForce -= RIGHT.x * sideSpeed * grip; fzForce -= RIGHT.z * sideSpeed * grip;
  } else {
    onIceNow = false;
  }
  body.addForce({ x: fxForce * MARBLE_MASS, y: 0, z: fzForce * MARBLE_MASS }, true);

  jumpBuffer -= dt;
  if (drive.jumpPressed) { jumpBuffer = 0.16; drive.jumpPressed = false; }
  if (jumpBuffer > 0 && (grounded || airTime <= COYOTE_TIME) && respawnGrace <= 0) {
    body.setLinvel({ x: v.x + FWD.x * 0.45, y: (v.y > 0 ? v.y * 0.4 : 0) + JUMP_SPEED * mp.jumpMult, z: v.z + FWD.z * 0.45 }, true);
    jumpBuffer = 0; grounded = false; airTime = COYOTE_TIME + 0.05;
    sfx.jump(); haptics.jump(); fx.jumpFx(pos.x, pos.y, pos.z);
  }

  if (isProc) {
    const surf = queryEndlessSurface(progressS);
    const onPad = surf.inBoost ? surf.boostId : -1;
    if (onPad >= 0 && onPad !== padLatch && respawnGrace <= 0) {
      const sm = sampleAt(endlessCourse, progressS);
      const cv = body.linvel();
      const dv = Math.max(0, Math.min(BOOST_IMPULSE, 12.8 + mutPhys.boostCapAdd - Math.hypot(cv.x, cv.z)));
      if (dv > 0) body.applyImpulse({ x: sm.tx * dv * MARBLE_MASS, y: 0, z: sm.tz * dv * MARBLE_MASS }, true);
      const bv = body.linvel();
      body.setAngvel({ x: bv.z / MARBLE_RADIUS, y: 0, z: -bv.x / MARBLE_RADIUS }, true);
      boostFlash = 0.55; sfx.boost(); haptics.boost(); addCameraShake(0.08); addFovKick(3.2); fx.boostFx();
      triggerFlowReward(90, "BOOST");
    }
    padLatch = onPad;

    checkEndlessPickups(
      pos,
      MARBLE_RADIUS,
      () => { game.stars += 1; sfx.star(game.stars); haptics.star(); triggerFlowReward(120, "STAR"); },
      (nx, nz, push) => {
        body.setTranslation({ x: pos.x + nx * push, y: pos.y, z: pos.z + nz * push }, true);
        const cv = body.linvel();
        const vn = cv.x * nx + cv.z * nz;
        const dv = Math.max(4.6, -vn * 1.15) * mp.bumperResist - vn;
        body.setLinvel({ x: cv.x + nx * dv, y: Math.max(cv.y, 0.35), z: cv.z + nz * dv }, true);
        sfx.bumper(); haptics.hit(); addCameraShake(0.15);
      },
      (rgS) => {
        const sm = sampleAt(endlessCourse, rgS);
        const cv = body.linvel();
        const dv = Math.max(0, Math.min(BOOST_IMPULSE * 1.15, 14.0 + mutPhys.boostCapAdd - Math.hypot(cv.x, cv.z)));
        const flatLen = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
        body.setLinvel({ x: cv.x + (sm.tx / flatLen) * dv, y: Math.max(cv.y, 1.8), z: cv.z + (sm.tz / flatLen) * dv }, true);
        const bv = body.linvel();
        body.setAngvel({ x: bv.z / MARBLE_RADIUS, y: 0, z: -bv.x / MARBLE_RADIUS }, true);
        boostFlash = 0.65; sfx.ring(); haptics.ring(); addCameraShake(0.14); addFovKick(5.2); hud.toast("TURBO RING", "good");
        triggerFlowReward(200, "TURBO RING", true, true);
        unlockAchievement("ring_master");
      },
    );

    inUpdraftNow = false;
    const pForm = getMarbleMorph();
    const pUpMult = pForm === "bubble" ? 1.08 : pForm === "glass" ? 0.24 : 0.03;
    const pWindMult = pForm === "bubble" ? 1.55 : pForm === "glass" ? 0.5 : 0.08;
    if (smashWarnCooldown > 0) smashWarnCooldown = Math.max(0, smashWarnCooldown - dt);
    checkEndlessMorphProps(
      pos,
      progressS,
      pForm,
      MARBLE_RADIUS,
      (liftForce) => {
        inUpdraftNow = true;
        body.addForce({ x: 0, y: liftForce * pUpMult * MARBLE_MASS, z: 0 }, true);
        if (pForm === "bubble") {
          unlockAchievement("sky_soarer");
          const cv = body.linvel();
          if (cv.y < 3.4) body.setLinvel({ x: cv.x, y: cv.y + 4.8 * dt, z: cv.z }, true);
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
        haptics.hit();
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
        if (push > 0) body.setTranslation({ x: pos.x + TMP_FWD.x * side * push, y: pos.y, z: pos.z + TMP_FWD.z * side * push }, true);
        const cv = body.linvel();
        const vn = cv.x * TMP_FWD.x + cv.z * TMP_FWD.z;
        if (vn * side < 0) {
          const bounce = Math.max(3.6, -vn * side * 0.75);
          body.setLinvel({ x: cv.x + TMP_FWD.x * (side * bounce - vn), y: Math.max(cv.y, 0.25), z: cv.z + TMP_FWD.z * (side * bounce - vn) }, true);
        }
        if (smashWarnCooldown <= 0) {
          smashWarnCooldown = 1.0;
          sfx.bonk(); haptics.hit(); addCameraShake(0.12); hud.toast("SWITCH TO LEAD", "warn");
        }
      },
    );
    physicsWorld.step();
    return;
  }

  let onPad = -1;
  for (let b = 0; b < c.boosts.length; b += 1) {
    if (progressS >= c.boosts[b].s0 && progressS <= c.boosts[b].s1) onPad = b;
  }
  if (onPad >= 0 && onPad !== padLatch && respawnGrace <= 0) {
    const sm = sampleAt(c, progressS);
    const cv = body.linvel();
    const dv = Math.max(0, Math.min(BOOST_IMPULSE, 12.8 + mutPhys.boostCapAdd - Math.hypot(cv.x, cv.z)));
    if (dv > 0) body.applyImpulse({ x: sm.tx * dv * MARBLE_MASS, y: 0, z: sm.tz * dv * MARBLE_MASS }, true);
    const bv = body.linvel();
    body.setAngvel({ x: bv.z / MARBLE_RADIUS, y: 0, z: -bv.x / MARBLE_RADIUS }, true);
    boostFlash = 0.55; sfx.boost(); haptics.boost(); addCameraShake(0.08); addFovKick(3.5); fx.boostFx();
    triggerFlowReward(90, "BOOST");
  }
  padLatch = onPad;

  let onJp = -1;
  for (let j = 0; j < c.jumpPads.length; j += 1) {
    const jp = c.jumpPads[j];
    const dx = pos.x - jp.x; const dz = pos.z - jp.z;
    if (dx * dx + dz * dz < 0.38 * 0.38 && pos.y - jp.y > -0.1 && pos.y - jp.y < 0.52) onJp = j;
  }
  if (onJp >= 0 && onJp !== jumpPadLatch && respawnGrace <= 0) {
    const cv = body.linvel();
    body.setLinvel({ x: cv.x, y: Math.max(cv.y, c.jumpPads[onJp].power), z: cv.z }, true);
    grounded = false; airTime = COYOTE_TIME + 0.05;
    sfx.spring(); haptics.jump(); addCameraShake(0.09); fx.triggerJumpPadFx(onJp);
  }
  jumpPadLatch = onJp;

  for (let r = 0; r < c.boostRings.length; r += 1) {
    if (ringUsed[r]) continue;
    const rg = c.boostRings[r];
    const dx = pos.x - rg.x; const dy = pos.y - rg.y; const dz = pos.z - rg.z;
    if (dx * dx + dy * dy + dz * dz < rg.radius * rg.radius && respawnGrace <= 0) {
      ringUsed[r] = true;
      const sm = sampleAt(c, rg.s);
      const cv = body.linvel();
      const dv = Math.max(0, Math.min(BOOST_IMPULSE * 1.15, 14.0 + mutPhys.boostCapAdd - Math.hypot(cv.x, cv.z)));
      const flatLen = Math.max(1e-6, Math.hypot(sm.tx, sm.tz));
      body.setLinvel({ x: cv.x + (sm.tx / flatLen) * dv, y: Math.max(cv.y, 1.8), z: cv.z + (sm.tz / flatLen) * dv }, true);
      const bv = body.linvel();
      body.setAngvel({ x: bv.z / MARBLE_RADIUS, y: 0, z: -bv.x / MARBLE_RADIUS }, true);
      boostFlash = 0.65; sfx.ring(); haptics.ring(); addCameraShake(0.14); addFovKick(5.5); fx.triggerBoostRingFx(r); hud.toast("TURBO RING", "good");
      triggerFlowReward(200, "TURBO RING", true, true);
      unlockAchievement("ring_master");
    }
  }

  // Updraft columns: strongly lift Bubble, gently float Glass, barely affect Lead.
  inUpdraftNow = false;
  const activeForm = getMarbleMorph();
  const updraftMult = activeForm === "bubble" ? 1.08 : activeForm === "glass" ? 0.24 : 0.03;
  for (let u = 0; u < c.updrafts.length; u += 1) {
    const up = c.updrafts[u];
    const dx = pos.x - up.x;
    const dz = pos.z - up.z;
    if (dx * dx + dz * dz < up.radius * up.radius && pos.y >= up.y - 0.5 && pos.y <= up.y + up.height) {
      inUpdraftNow = true;
      const fy = up.liftForce * updraftMult * MARBLE_MASS;
      body.addForce({ x: 0, y: fy, z: 0 }, true);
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
    const cw = c.crosswinds[w];
    if (progressS >= cw.s0 && progressS <= cw.s1) {
      const f = cw.dir * cw.strength * windMult * MARBLE_MASS;
      body.addForce({ x: RIGHT.x * f, y: 0, z: RIGHT.z * f }, true);
    }
  }

  // Breakable crystal smash walls: Lead shatters right through, Glass/Bubble bounce back.
  if (smashWarnCooldown > 0) smashWarnCooldown = Math.max(0, smashWarnCooldown - dt);
  for (let i = 0; i < c.smashWalls.length; i += 1) {
    if (smashBroken[i]) continue;
    const wall = c.smashWalls[i];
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
        haptics.hit();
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
          haptics.hit();
          addCameraShake(0.12);
          hud.toast("SWITCH TO LEAD", "warn");
        }
      }
    }
  }

  for (let i = 0; i < c.bumpers.length; i += 1) {
    const cd = Math.max(0, (bumperCooldown[i] ?? 0) - dt);
    bumperCooldown[i] = cd;
    const nmCd = Math.max(0, (bumperNearMissCd[i] ?? 0) - dt);
    bumperNearMissCd[i] = nmCd;
    const bm = c.bumpers[i];
    const dx = pos.x - bm.x; const dz = pos.z - bm.z;
    const minD = MARBLE_RADIUS + bm.radius;
    const d2 = dx * dx + dz * dz;
    if (d2 < minD * minD && pos.y - bm.y > -0.12 && pos.y - bm.y < 0.56) {
      const dist = Math.max(1e-4, Math.sqrt(d2));
      const nx = dx / dist; const nz = dz / dist;
      const push = minD - dist + 0.015;
      body.setTranslation({ x: pos.x + nx * push, y: pos.y, z: pos.z + nz * push }, true);
      if (cd <= 0) {
        const cv = body.linvel();
        const vn = cv.x * nx + cv.z * nz;
        const dv = Math.max(4.6, -vn * 1.15) * mp.bumperResist - vn;
        body.setLinvel({ x: cv.x + nx * dv, y: Math.max(cv.y, 0.35), z: cv.z + nz * dv }, true);
        bumperCooldown[i] = 0.14; sfx.bumper(); haptics.hit(); addCameraShake(0.16); fx.hitBumperFx(i);
      }
    } else if (nmCd <= 0 && cd <= 0 && Math.hypot(v.x, v.z) > 6.5 && pos.y - bm.y > -0.1 && pos.y - bm.y < 0.56) {
      const nearD = minD + 0.42;
      if (d2 < nearD * nearD) {
        bumperNearMissCd[i] = 1.2;
        triggerFlowReward(140, "NEAR MISS", true, true);
      }
    }
  }

  for (let i = 0; i < c.sweepers.length; i += 1) {
    const cd = Math.max(0, (sweeperCooldown[i] ?? 0) - dt);
    sweeperCooldown[i] = cd;
    const nmCd = Math.max(0, (sweeperNearMissCd[i] ?? 0) - dt);
    sweeperNearMissCd[i] = nmCd;
    const angVel = fx.getSweeperPaddle(i, TMP_PAD);
    const dx = pos.x - TMP_PAD.x; const dy = pos.y - TMP_PAD.y; const dz = pos.z - TMP_PAD.z;
    const minD = MARBLE_RADIUS + 0.18;
    const d2 = dx * dx + dz * dz;
    if (Math.abs(dy) < 0.34 && d2 < minD * minD) {
      const dist = Math.max(1e-4, Math.hypot(dx, dz));
      let nx = dx / dist; let nz = dz / dist;
      const push = minD - dist + 0.02;
      body.setTranslation({ x: pos.x + nx * push, y: pos.y, z: pos.z + nz * push }, true);
      if (cd <= 0) {
        flatRightAt(c, c.sweepers[i].s, VEL);
        const sd = angVel >= 0 ? 1 : -1;
        nx = nx * 0.45 + VEL.x * sd * 0.55; nz = nz * 0.45 + VEL.z * sd * 0.55;
        const nl = Math.max(1e-4, Math.hypot(nx, nz)); nx /= nl; nz /= nl;
        const cv = body.linvel();
        const kick = (4.2 + Math.abs(angVel) * 0.9) * mp.bumperResist;
        body.setLinvel({ x: cv.x + nx * kick, y: Math.max(cv.y, 0.25), z: cv.z + nz * kick }, true);
        sweeperCooldown[i] = 0.2; sfx.bonk(); haptics.hit(); addCameraShake(0.18); fx.hitSweeperFx(TMP_PAD.x, TMP_PAD.y, TMP_PAD.z);
      }
    } else if (nmCd <= 0 && cd <= 0 && Math.abs(dy) < 0.4 && Math.hypot(v.x, v.z) > 6.5) {
      const nearD = minD + 0.44;
      if (d2 < nearD * nearD) {
        sweeperNearMissCd[i] = 1.2;
        triggerFlowReward(170, "NEAR MISS", true, true);
      }
    }
  }

  physicsWorld.step();
}

function finishRun(): void {
  const c = currentCourse();
  const unranked = activeMutators.length > 0;
  game.phase = "finished";
  game.finalTime = game.time;
  finishHold = 0;
  const medal = unranked ? "none" : medalFor(c.id, game.finalTime);
  game.medal = medal;
  marblePosition(POS);
  ghost.saveLastRun(POS, marbleMesh.quaternion);
  lastRunGhostData = unranked ? null : ghost.getRecordedGhost(POS, marbleMesh.quaternion);
  lastSubmittedGhostId = null;
  game.newBest = !unranked && (best.time === 0 || game.finalTime < best.time);
  if (!unranked) {
    if (game.newBest) writeBest(c.id, { time: game.finalTime, stars: game.stars }, activeMode);
    if (game.newBest || !ghost.hasPbGhost()) {
      ghost.saveGhostBest(c.id, POS, marbleMesh.quaternion, activeMode, c.samples, c.finishS);
    }
    saveFlowBest(c.id, activeMode);
    unlockAchievement("first_finish");
    if (game.falls === 0) unlockAchievement("no_fall");
    if (game.stars >= c.stars.length) unlockAchievement("star_collector");
    if (c.id === "windworks") unlockAchievement("windmaster");
    if (activeMode === "mirror") unlockAchievement("mirror_win");
    if (activeMode === "stars") unlockAchievement("star_attack_win");
    checkProgressAchievements();
  }
  ghost.hideGhost();
  swarm.hideSwarm();
  game.bestTime = best.time;
  game.bestStars = best.stars;
  game.progress = 1;
  setCameraMode("finish", false);
  setWakeLockWanted(false);
  if (game.newBest) slowMoT = 0.85;
  sfx.finish(medal);
  haptics.finish(game.newBest);
  addCameraShake(game.newBest ? 0.18 : 0.08);
  fx.finishFx();
  hud.showResults();
}

function frameUpdate(dt: number): void {
  pollInput(game.phase === "running" && !game.paused);
  if (drive.mutePressed) { drive.mutePressed = false; sfx.unlockAudio(); game.muted = sfx.toggleMute(); hud.refreshMute(); }
  if (drive.pausePressed) { drive.pausePressed = false; if (game.phase === "running") setPaused(!game.paused); }
  if (game.paused) {
    drive.confirmPressed = false; drive.respawnPressed = false;
    drive.morphPressed = false; drive.morphTarget = null;
    sfx.setRoll(0, false, lowBlend);
    hud.syncHud();
    return;
  }

  if (morphCooldown > 0) morphCooldown = Math.max(0, morphCooldown - dt);

  const c = currentCourse();
  const isEndless = activeMode === "endless";
  const isDaily = activeMode === "daily";
  const isProc = isEndless || isDaily;
  const track = isProc ? endlessCourse : c;
  if (game.phase === "title") {
    progressS = isProc ? 1.2 : c.startS;
    holdMarble(progressS, POS, isProc ? endlessCourse : undefined);
    if (isProc) updateEndless(progressS, dt);
    if (drive.confirmPressed && !switchingCourse) beginCountdown();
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
      hud.showCountdown("GO!");
      sfx.go();
      placeMarble(isProc ? 1.2 : c.startS, 1.3, MARBLE_RADIUS + 0.05, isProc ? endlessCourse : undefined);
      progressS = isProc ? 1.2 : c.startS;
      if (!isEndless) {
        ghost.startGhostRun();
        if (pendingSwarmToast > 0) {
          hud.toast(isDaily ? `DAILY SWARM: ${pendingSwarmToast}` : `SWARM: ${pendingSwarmToast} GHOSTS`, "good");
          pendingSwarmToast = 0;
        }
      }
    }
  } else if (game.phase === "running") {
    if (drive.morphTarget) {
      applyMorph(drive.morphTarget);
    } else if (drive.morphPressed) {
      applyMorph(nextMorphForm(getMarbleMorph()));
    }
    const pos = marblePosition(POS);
    updateProgress(pos);
    if (isEndless) {
      game.time = Math.max(0, progressS - 1.2);
      updateEndless(progressS, dt);
      const moodIdx = Math.floor(game.time / 180) % COURSES.length;
      if (moodIdx !== endlessMoodIdx) {
        endlessMoodIdx = moodIdx;
        const mc = COURSES[moodIdx];
        applyCourseMood(mc.mood);
        applyLandmarkMood(mc.mood);
        setWeather(mutPhys.stormFog ? "rain" : mc.weather);
        sfx.setMusicTheme(sfx.themeForCourse(mc.id));
        syncMarbleSun();
        ghost.syncGhostSun();
      }
    } else {
      if (isDaily) updateEndless(progressS, dt);
      ghost.stepGhost(game.time, pos, marbleMesh.quaternion);
      swarm.stepSwarm(game.time, pos);
    }
    if (respawnGrace > 0) respawnGrace -= dt;
    if (boostFlash > 0) boostFlash -= dt;

    const v = marbleBody.linvel();
    game.speed = Math.hypot(v.x, v.y, v.z);
    if (game.speed >= 13.5) unlockAchievement("speed_demon");
    if (onIceNow && grounded && game.speed >= 10.0) unlockAchievement("ice_drifter");
    const driftRes = tickIceDriftFlow(dt, onIceNow && grounded && Math.abs(drive.steer) > 0.15, game.speed);
    if (driftRes && driftRes.combo >= 5) unlockAchievement("flow_x5");
    game.grounded = grounded;
    game.boosting = boostFlash > 0;
    game.progress = isEndless
      ? (game.time % 200) / 200
      : isDaily
        ? MathUtils.clamp(progressS / Math.max(1, dailyFinishS), 0, 1)
        : MathUtils.clamp(progressS / c.finishS, 0, 1);

    if (landedImpact > 0) {
      const form = getMarbleMorph();
      const landSample = sampleAt(track, progressS);
      if (form === "lead") {
        const heavy = Math.min(1, landedImpact * 1.35);
        // Slope Slam: Lead drop onto a downslope converts vertical drop energy into forward surge!
        if (landedAirTime > 0.22 && landSample.ty < -0.05) {
          const fl = Math.max(1e-6, Math.hypot(landSample.tx, landSample.tz));
          const bonus = Math.min(3.2, 1.4 + landedAirTime * 2.4);
          marbleBody.setLinvel(
            { x: v.x + (landSample.tx / fl) * bonus, y: v.y, z: v.z + (landSample.tz / fl) * bonus },
            true,
          );
          boostFlash = Math.max(boostFlash, 0.45);
          sfx.slam();
          haptics.hit();
          addCameraShake(0.2 + landedImpact * 0.12);
          addFovKick(3.8);
          fx.boostFx();
          const clean = consumeCleanSwap("lead");
          triggerFlowReward(clean ? 260 : 190, clean ? "CLEAN SLAM" : "SLOPE SLAM", true, true);
          hud.toast(clean ? "CLEAN SLOPE SLAM!" : "SLOPE SLAM!", "good");
          unlockAchievement("slope_slammer");
        } else {
          sfx.land(heavy);
          haptics.land(heavy);
          addCameraShake(0.11 + landedImpact * 0.16);
          if (landedImpact > 0.35) addFovKick(2.2);
          fx.landFx(pos.x, pos.y - MARBLE_RADIUS, pos.z, heavy);
        }
      } else if (form === "bubble") {
        const soft = landedImpact * 0.32;
        sfx.land(soft);
        haptics.land(soft);
        addCameraShake(0.02 + landedImpact * 0.03);
        fx.landFx(pos.x, pos.y - MARBLE_RADIUS, pos.z, soft);
      } else {
        sfx.land(landedImpact);
        haptics.land(landedImpact);
        addCameraShake(0.05 + landedImpact * 0.12);
        fx.landFx(pos.x, pos.y - MARBLE_RADIUS, pos.z, landedImpact);
      }
      if (landedAirTime >= 0.72) {
        triggerFlowReward(Math.min(320, Math.round(landedAirTime * 160)), "AIR TIME", true, true);
      }
      landedImpact = 0;
      landedAirTime = 0;
    }

    const here = sampleAt(track, progressS);
    if (pos.y < here.y - FALL_DEPTH || pos.y < -30) {
      if (isEndless) finishEndlessRun();
      else doRespawn(true);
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
          haptics.checkpoint();
          markDailyCheckpoint(cp.index);
          if (delta !== undefined) {
            hud.toastSplit("CHECKPOINT", `${delta <= 0 ? "" : "+"}${delta.toFixed(2)}s`, delta <= 0 ? "ahead" : "behind");
          } else {
            hud.toast("CHECKPOINT", "good");
          }
        }
      }
      if (dailyFinishS > 0 && progressS >= dailyFinishS) {
        finishDailyRun();
      }
    } else if (!isEndless) {
      for (const st of c.stars) {
        if (fx.isStarTaken(st.index)) continue;
        if ((pos.x - st.x) ** 2 + (pos.y - st.y) ** 2 + (pos.z - st.z) ** 2 < STAR_RADIUS * STAR_RADIUS) {
          game.stars += 1;
          fx.collectStar(st.index);
          sfx.star(game.stars);
          haptics.star();
          triggerFlowReward(120, "STAR");
        }
      }

      for (const cp of c.checkpoints) {
        if (cp.index > checkpointIdx && progressS >= cp.s) {
          checkpointIdx = cp.index;
          game.checkpoint = cp.index;
          const delta = ghost.recordSplit(cp.index - 1, game.time);
          sfx.checkpoint();
          haptics.checkpoint();
          fx.checkpointFx(cp.index);
          if (cp.s < c.finishS - 2) {
            if (delta !== undefined) {
              hud.toastSplit("CHECKPOINT", `${delta <= 0 ? "" : "+"}${delta.toFixed(2)}s`, delta <= 0 ? "ahead" : "behind");
            } else {
              hud.toast("CHECKPOINT", "good");
            }
          }
        }
      }

      if (starBlockCooldown > 0) starBlockCooldown -= dt;
      if (progressS >= c.finishS) {
        if (activeMode === "stars" && game.stars < c.stars.length) {
          if (starBlockCooldown <= 0) {
            starBlockCooldown = 1.1;
            const lv = marbleBody.linvel();
            flatForwardAt(c, c.finishS, FWD);
            marbleBody.setLinvel({ x: -FWD.x * Math.max(4.5, Math.hypot(lv.x, lv.z) * 0.55), y: Math.max(1.2, lv.y), z: -FWD.z * Math.max(4.5, Math.hypot(lv.x, lv.z) * 0.55) }, true);
            sfx.bonk();
            haptics.hit();
            addCameraShake(0.14);
            hud.toast(`NEED ALL ${c.stars.length} STARS (${game.stars}/${c.stars.length})`, "warn");
          }
        } else {
          finishRun();
        }
      }
    }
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
      game.speed = Math.hypot(v.x, v.y, v.z);
      if (drive.confirmPressed && finishHold > 0.9) beginCountdown();
    }
  }

  let lowTarget = 0;
  if (game.phase === "running" || game.phase === "finished") {
    for (const span of c.lowCeiling) {
      if (progressS > span.s0 - 3.0 && progressS < span.s1 + 5.0) lowTarget = 1;
    }
  }
  lowBlend = MathUtils.damp(lowBlend, lowTarget, 4.0, dt);
  updraftBlend = MathUtils.damp(updraftBlend, game.phase === "running" && inUpdraftNow ? 1 : 0, 8.0, dt);
  steerSmooth = MathUtils.damp(steerSmooth, drive.steer, 9, dt);
  drive.confirmPressed = false;
  drive.respawnPressed = false;
  drive.morphPressed = false;
  drive.morphTarget = null;

  fx.updateFeatures(dt);
  tickMarbleScale(dt);
  syncMarbleVisual();
  if (game.phase === "running" || game.phase === "countdown") {
    fx.updateContactShadow(
      marbleMesh.position.x,
      marbleMesh.position.y,
      marbleMesh.position.z,
      shadowDist,
      true,
      shadowNormal.x,
      shadowNormal.y,
      shadowNormal.z,
    );
  } else {
    fx.updateContactShadow(0, 0, 0, null, false);
  }
  updateParticles(dt, marbleMesh.position, game.phase === "running" ? game.speed : 0, grounded);
  sfx.setRoll(game.phase === "running" ? game.speed : 0, grounded, lowBlend, game.phase === "running" && onIceNow, updraftBlend);
  hud.syncHud();
}

export function initGame(world: RAPIER.World): void {
  physicsWorld = world;
  RAY = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  createMarblePhysics(world);
  // Ensure locked saved skin falls back safely to Cobalt if progression changed.
  if (!isSkinUnlocked(getMarbleSkin(), getProgressStats()).unlocked) {
    setMarbleSkin("cobalt");
  }
  endlessBestDist = readEndlessBest();
  refreshActiveTrail();
  onAchievementUnlocked((def) => {
    sfx.achievement();
    haptics.ring();
    hud.toast(`TROPHY: ${def.title.toUpperCase()}`, "good");
  });
  applyLoadedCourse("skyrail");

  hud.hudActions.onStart = () => { if (game.phase === "title" && !switchingCourse) { sfx.unlockAudio(); sfx.click(); beginCountdown(); } };
  hud.hudActions.onRestart = () => { if (game.phase === "finished" || game.paused) { sfx.unlockAudio(); sfx.click(); beginCountdown(); } };
  hud.hudActions.onTitle = () => { if (game.phase === "finished" || game.paused) { sfx.unlockAudio(); sfx.click(); returnToTitle(); } };
  hud.hudActions.onResume = () => { if (game.paused) { sfx.click(); setPaused(false); } };
  hud.hudActions.onRespawn = () => { if (game.phase === "running" && !game.paused && respawnGrace <= 0) doRespawn(false); };
  hud.hudActions.onTogglePause = () => { if (game.phase === "running") { sfx.unlockAudio(); setPaused(!game.paused); } };
  hud.hudActions.onToggleMute = () => { sfx.unlockAudio(); game.muted = sfx.toggleMute(); hud.refreshMute(); };
  hud.hudActions.onCycleMorph = () => { if (game.phase === "running" && !game.paused) applyMorph(nextMorphForm(getMarbleMorph())); };
  hud.hudActions.onMorphTo = (form) => { if (game.phase === "running" && !game.paused) applyMorph(form); };
  hud.hudActions.getDailyDateKey = () => activeDailyDateKey;
  hud.hudActions.getDailyStreak = () => getDailyStreak();
  hud.hudActions.getFlow = () => getFlowSnapshot();
  hud.hudActions.onToggleSwarm = (on) => {
    if (on && game.phase === "running" && activeMode !== "endless" && swarm.getSwarmCount() === 0) {
      const targetId = activeMode === "daily" ? dailyCourseId(activeDailyDateKey) : currentCourse().id;
      void swarm.loadSwarm(targetId, activeMode).then((n) => {
        if (n > 0 && game.phase === "running") hud.toast(`SWARM: ${n} GHOSTS`, "good");
      });
    }
  };
  hud.refreshMorphBadge(getMarbleMorph());
  hud.hudActions.onSelectCourse = (id) => {
    if (game.phase === "title") {
      sfx.unlockAudio(); sfx.click();
      ghost.clearOpponentGhost();
      if (activeMode === "endless" || activeMode === "daily") {
        clearEndless();
        activeMode = "classic";
        applyModeEffects();
      }
      void selectCourse(id);
    }
  };
  hud.hudActions.onSelectMode = (mode) => {
    if (game.phase === "title" && activeMode !== mode) {
      sfx.unlockAudio();
      sfx.click();
      haptics.tap();
      const wasProc = activeMode === "endless" || activeMode === "daily";
      activeMode = mode;
      if (mode === "endless") {
        hideAllCourseWorlds(physicsWorld);
        fx.clearCourseFeatures();
        initEndless(physicsWorld);
        endlessBestDist = readEndlessBest();
        game.bestTime = endlessBestDist;
        game.starsTotal = 0;
        ghost.clearPaceGhosts();
        ghost.hideGhost();
        progressS = 1.2;
        applyModeEffects();
        applyCourseMood(COURSES[0].mood);
        applyLandmarkMood(COURSES[0].mood);
        setWeather("none");
        sfx.setMusicTheme("day");
        syncMarbleSun();
        ghost.syncGhostSun();
        applyMutatorEnvironment();
        holdMarble(1.2, POS, endlessCourse);
        snapCamera();
      } else if (mode === "daily") {
        activeDailyDateKey = getDailyDateKey();
        hideAllCourseWorlds(physicsWorld);
        fx.clearCourseFeatures();
        const info = initDaily(physicsWorld, activeDailyDateKey);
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
          applyLoadedCourse(currentCourse().id);
        }
        best = readBest(currentCourse().id, activeMode);
        refreshPaceGhostsForCourse();
        ghost.loadGhost(currentCourse().id, activeMode, currentCourse().samples, currentCourse().finishS);
        game.bestTime = best.time;
        game.bestStars = best.stars;
        applyModeEffects();
        applyMutatorEnvironment();
      }
      hud.refreshTrackSelection();
    }
  };
  hud.hudActions.onNextCourse = () => {
    if (game.phase === "finished" && !switchingCourse) {
      sfx.unlockAudio(); sfx.click();
      const idx = COURSES.findIndex((item) => item.id === currentCourse().id);
      const nextId = COURSES[(idx + 1) % COURSES.length].id;
      void selectCourse(nextId).then(() => {
        if (game.courseId === nextId && game.phase === "finished") beginCountdown();
      });
    }
  };
  hud.hudActions.onSelectSkin = (id) => {
    if (game.phase !== "title") return;
    sfx.unlockAudio();
    const check = isSkinUnlocked(id, getProgressStats());
    if (!check.unlocked) {
      sfx.bonk();
      haptics.tap();
      hud.toast(`UNLOCK: ${check.reason}`, "warn");
      return;
    }
    sfx.click();
    setMarbleSkin(id);
    hud.refreshSkinSelection();
  };
  hud.hudActions.onSelectTrail = (id) => {
    if (game.phase !== "title") return;
    sfx.unlockAudio();
    const res = setActiveTrail(id);
    if (!res.ok) {
      sfx.bonk();
      haptics.tap();
      hud.toast(`UNLOCK: ${res.reason ?? "Locked"}`, "warn");
      return;
    }
    sfx.click();
    refreshActiveTrail();
    hud.refreshSkinSelection();
  };
  hud.hudActions.onSubmitOnline = (name) => {
    if (game.phase !== "finished") return;
    const isEndless = activeMode === "endless";
    const isDaily = activeMode === "daily";
    hud.setOnlineStatus("POSTING...", false, false);
    void submitRun({
      courseId: isEndless ? "endless" : isDaily ? dailyCourseId(activeDailyDateKey) : currentCourse().id,
      mode: activeMode,
      name,
      skin: getMarbleSkin(),
      value: game.finalTime,
      stars: game.stars,
      falls: game.falls,
      ghost: isEndless ? undefined : lastRunGhostData ?? undefined,
    }).then((res) => {
      if (!res) {
        hud.setOnlineStatus("OFFLINE — TRY LATER", true, false);
        return;
      }
      lastSubmittedGhostId = res.ghostId;
      sfx.checkpoint();
      haptics.star();
      hud.setOnlineStatus(res.keptBest ? `PB KEPT — RANK #${res.rank}` : `POSTED — RANK #${res.rank}`, false, Boolean(res.ghostId));
    });
  };
  hud.hudActions.onShareGhost = () => {
    if (!lastSubmittedGhostId) return;
    const cKey = activeMode === "daily" ? dailyCourseId(activeDailyDateKey) : currentCourse().id;
    const url = buildShareUrl(cKey, activeMode, lastSubmittedGhostId);
    const label = `${activeMode === "daily" ? `Daily ${activeDailyDateKey}` : currentCourse().title} ${game.finalTime.toFixed(2)}s — Race my Skyrail ghost!`;
    if (navigator.share) {
      void navigator.share({ title: "Skyrail", text: label, url }).catch(() => {});
    } else if (navigator.clipboard) {
      void navigator.clipboard.writeText(url).then(() => hud.setOnlineStatus("LINK COPIED!", undefined, true));
    } else {
      hud.setOnlineStatus(url, undefined, true);
    }
  };
  const loadAndRaceGhost = (ghostId: string, startImmediately: boolean) => {
    void fetchGhost(ghostId).then((g) => {
      if (!g) {
        hud.toast("GHOST NOT FOUND", "warn");
        return;
      }
      if (g.mode === "daily" && g.courseId.startsWith("daily:")) {
        activeMode = "daily";
        activeDailyDateKey = g.courseId.slice("daily:".length);
        hideAllCourseWorlds(physicsWorld);
        fx.clearCourseFeatures();
        const info = initDaily(physicsWorld, activeDailyDateKey);
        activeDailyStarsTotal = info.starsTotal;
        game.starsTotal = info.starsTotal;
        applyDailyEnvironment(activeDailyDateKey);
        ghost.setOpponentGhost(g.frames, g.splits, g.name, endlessCourse.samples, Math.max(1, dailyFinishS));
        applyModeEffects();
        hud.refreshTrackSelection();
        hud.toast(`DAILY RIVAL: ${g.name.toUpperCase()}`, "good");
        if (startImmediately) beginCountdown();
        return;
      }
      const nextCourse = g.courseId !== "endless" ? g.courseId : "skyrail";
      const nextMode: GameMode = g.mode === "stars" || g.mode === "mirror" ? g.mode : "classic";
      activeMode = nextMode;
      void selectCourse(nextCourse).then(() => {
        const c = currentCourse();
        ghost.setOpponentGhost(g.frames, g.splits, g.name, c.samples, c.finishS);
        applyModeEffects();
        hud.refreshTrackSelection();
        hud.toast(`CHALLENGING: ${g.name.toUpperCase()}`, "good");
        if (startImmediately) beginCountdown();
      });
    });
  };
  hud.hudActions.onRaceGhost = (ghostId) => {
    sfx.unlockAudio();
    sfx.click();
    loadAndRaceGhost(ghostId, true);
  };
  hud.hudActions.getActiveMode = () => activeMode;
  hud.hudActions.getCourseMedal = (id) => medalFor(id, readBest(id, activeMode).time);
  hud.hudActions.getStyleBadge = (id) => styleTierLabel(readBestStyle(id, activeMode));
  hud.hudActions.getRivalProgress = () => ({
    progress: game.phase === "running" && activeMode !== "endless" ? ghost.getGhostProgress(game.time) : -1,
    kind: ghost.getActiveGhostKind(),
  });
  hud.hudActions.hasMutator = (id) => hasMutator(activeMutators, id);
  hud.hudActions.hasActiveMutators = () => activeMutators.length > 0;
  hud.hudActions.onToggleMutator = (id) => {
    if (game.phase !== "title") return;
    sfx.click();
    haptics.tap();
    activeMutators = toggleMutatorId(activeMutators, id);
    applyMutatorEnvironment();
    hud.refreshTrackSelection();
  };
  hud.hudActions.getPaceLabel = () => pacePreferenceLabel(ghost.getPacePreference());
  hud.hudActions.onCyclePace = () => {
    sfx.click();
    haptics.tap();
    ghost.setPacePreference(nextPacePreference(ghost.getPacePreference()));
    if (ghost.getActiveGhostKind() === "none") ghost.hideGhost();
    hud.refreshMobileToggles();
  };
  hud.hudActions.hasReplay = () => activeMode !== "endless" && ghost.hasReplay();
  hud.hudActions.onReplay = startReplay;
  hud.hudActions.onExitReplay = stopReplay;

  endlessBestDist = readEndlessBest();
  // Support shareable challenge URLs like ?course=frostpeak&mode=classic&ghost=<id>
  const share = parseShareParams();
  if (share.ghost) {
    loadAndRaceGhost(share.ghost, false);
  } else if (share.course) {
    if (share.mode) activeMode = share.mode;
    void selectCourse(share.course);
  }

  hud.showTitle();
  hud.hideLoading();

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (game.phase === "running" && !game.paused) setPaused(true);
      sfx.suspendAudio();
    } else {
      sfx.resumeAudio();
    }
  });

  onWebGLContextState((lost) => {
    if (lost) {
      if (game.phase === "running" && !game.paused) setPaused(true);
      hud.toast("DISPLAY LOST — RESTORING", "warn");
    } else {
      hud.clearToast();
    }
  });

  const FIXED_DT = 1 / 60;
  let acc = 0;
  let lastT = performance.now();

  function tick(now: number): void {
    requestAnimationFrame(tick);
    const rawDt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;

    // Brief dramatic slow-mo celebration right after crossing the finish on a new PB.
    let timeScale = 1;
    if (slowMoT > 0) {
      slowMoT = Math.max(0, slowMoT - rawDt);
      const k = 1 - slowMoT / 0.85;
      timeScale = 0.32 + 0.68 * k * k;
    }
    const dt = rawDt * timeScale;

    if (!game.paused && !webglLost) {
      if (hitstopT > 0) {
        hitstopT = Math.max(0, hitstopT - rawDt);
      } else {
        acc += dt;
        while (acc >= FIXED_DT) {
          fixedUpdate(FIXED_DT);
          acc -= FIXED_DT;
        }
      }
    }
    frameUpdate(dt);
    marblePosition(POS);
    updateCamera(
      rawDt,
      replaying ? REPLAY_POS : POS,
      replaying ? replayS : progressS,
      game.speed,
      game.phase === "running" ? steerSmooth : 0,
      replaying ? 0 : lowBlend,
      activeMode === "endless" || activeMode === "daily" ? { samples: endlessCourse.samples, startS: 1.2 } : undefined,
    );
    const flash = updateWeather(rawDt, gameCamera.position);
    setLightningFlash(flash);
    skyDome.position.copy(gameCamera.position);
    updateSunFollow(POS);
    if (!webglLost) renderer.render(scene, gameCamera);
  }
  requestAnimationFrame(tick);

  // Expose tiny read-only state hook for automated smoke checks.
  (window as unknown as { __SKYRAIL__?: unknown }).__SKYRAIL__ = {
    getState: () => ({ ...game, mode: activeMode, morph: getMarbleMorph(), ghost: ghost.hasGhost(), swarmCount: swarm.getSwarmCount(), pos: POS.toArray() }),
  };
}
