import "./hud.css";
import { game, MedalKind } from "../../src/game/state";
import { COURSES, currentCourse } from "../../src/track/course";
import { getMarbleSkin, MARBLE_SKINS } from "./marble";
import { drive, getSteerMode, isTiltSupported, isTouchDevice, onTouchDetected, setSteerMode, touchState } from "./input";
import { haptics, isHapticsEnabled, toggleHaptics } from "./haptics";
import { GAME_MODES, GameMode } from "./modes";
import { getActiveTrail, getProgressStats, isSkinUnlocked, isTrailUnlocked, TRAIL_STYLES, TrailId } from "./progression";
import { ACHIEVEMENTS, getUnlockedCount, isAchievementUnlocked } from "./achievements";
import { fetchLeaderboard, getPlayerName, LeaderboardEntry, setPlayerName } from "./online";
import { MORPH_PROFILES, MorphForm } from "./morph";
import { isSwarmEnabled, toggleSwarm } from "./swarm";
import { dailyCourseId, formatDailyCountdown, getDailyDateKey } from "./daily";
import { MUTATORS, MutatorId } from "../../src/shared/mutators";
import type { FlowSnapshot } from "./flow";

export const hudActions = {
  onStart: () => {},
  onRestart: () => {},
  onTitle: () => {},
  onResume: () => {},
  onRespawn: () => {},
  onTogglePause: () => {},
  onToggleMute: () => {},
  onSelectCourse: (_id: string) => {},
  onSelectMode: (_mode: GameMode) => {},
  onNextCourse: () => {},
  onSelectSkin: (_id: string) => {},
  onSelectTrail: (_id: TrailId) => {},
  onSubmitOnline: (_name: string) => {},
  onShareGhost: () => {},
  onRaceGhost: (_ghostId: string) => {},
  onCycleMorph: () => {},
  onMorphTo: (_form: MorphForm) => {},
  onToggleSwarm: (_enabled: boolean) => {},
  onToggleMutator: (_id: MutatorId) => {},
  onCyclePace: () => {},
  onReplay: () => {},
  onExitReplay: () => {},
  getDailyDateKey: (): string => getDailyDateKey(),
  getDailyStreak: (): number => 0,
  getFlow: (): FlowSnapshot => ({ score: 0, combo: 1, gauge: 0, label: "", labelSeq: 0, bestScore: 0 }),
  getActiveMode: (): GameMode => "classic",
  getCourseMedal: (_id: string): MedalKind => "none",
  getStyleBadge: (_id: string): string => "",
  getRivalProgress: (): { progress: number; kind: string } => ({ progress: -1, kind: "none" }),
  hasMutator: (_id: MutatorId): boolean => false,
  hasActiveMutators: (): boolean => false,
  getPaceLabel: (): string => "GHOST: AUTO",
  hasReplay: (): boolean => false,
};

const MAX_STARS = 5;
const root = document.createElement("div");
root.id = "hud";
root.className = isTouchDevice ? "phase-title has-touch" : "phase-title";

const pips = (prefix: string, cls: string) => Array.from({ length: MAX_STARS }, (_, i) => `<span class="pip ${cls}" id="${prefix}${i}"></span>`).join("");
const coursePills = COURSES.map((c) => `<button class="track-pill" id="track-${c.id}"><span class="track-dot" id="dot-${c.id}"></span><span>${c.title}</span><span class="track-style" id="style-${c.id}"></span></button>`).join("");
const modePills = GAME_MODES.map((m) => `<button class="mode-pill" id="mode-${m.id}" title="${m.shortHint}">${m.label}</button>`).join("");
const mutatorPills = MUTATORS.map((mt) => `<button class="mut-pill" id="mut-${mt.id}" title="${mt.shortHint}">${mt.label}</button>`).join("");
const skinSwatches = MARBLE_SKINS.map(
  (sk) => `<button class="cos-card" id="skin-${sk.id}"><span class="cos-dot" style="background:${sk.swatch};"></span><span class="cos-name">${sk.name}</span><span class="cos-lock" id="skin-lock-${sk.id}"></span></button>`,
).join("");
const trailSwatches = TRAIL_STYLES.map(
  (tr) => `<button class="cos-card trail" id="trail-${tr.id}"><span class="cos-bar" style="background:${tr.swatch};"></span><span class="cos-name">${tr.name}</span><span class="cos-lock" id="trail-lock-${tr.id}"></span></button>`,
).join("");
const trophyCards = ACHIEVEMENTS.map(
  (ac) => `<div class="trophy-card" id="trophy-${ac.id}"><span class="trophy-dot"></span><span class="trophy-text"><span class="trophy-name">${ac.title}</span><span class="trophy-desc">${ac.desc}</span></span></div>`,
).join("");

root.innerHTML = `
  <div class="hud-speedlines" id="hud-speedlines"></div>
  <div class="hud-progress"><div class="hud-progress-fill" id="hud-progress-fill"></div><span class="hud-progress-rival" id="hud-progress-rival"></span></div>
  <div class="hud-flow" id="hud-flow">
    <div class="hud-flow-row">
      <span class="hud-flow-mult" id="hud-flow-mult">x1</span>
      <span class="hud-flow-score" id="hud-flow-score">0</span>
    </div>
    <div class="hud-flow-track"><div class="hud-flow-fill" id="hud-flow-fill"></div></div>
    <div class="hud-flow-label" id="hud-flow-label"></div>
  </div>
  <div class="hud-top-left">
    <div class="hud-time" id="hud-time">0:00.00</div>
    <div class="hud-stars">${pips("pip-", "")}</div>
  </div>
  <div class="hud-top-right">
    <div class="hud-best">BEST <span id="hud-best-value">—</span></div>
    <div class="hud-mini-actions">
      <button class="mini-btn" id="btn-hud-reset">R</button>
      <button class="mini-btn" id="btn-hud-pause">II</button>
    </div>
  </div>
  <div class="hud-speed" id="hud-speed">
    <div class="hud-speed-row"><span class="hud-speed-value" id="hud-speed-value">0.0</span><span class="hud-speed-unit">M/S</span></div>
    <div class="hud-speed-track"><div class="hud-speed-fill" id="hud-speed-fill"></div></div>
  </div>
  <button class="hud-morph-pill" id="btn-morph" title="Morph marble (Q / Shift / 1-3, swipe up Bubble / down Lead)">
    <span class="morph-orb" id="morph-orb"></span>
    <span id="morph-label">GLASS</span>
    <span class="morph-dots" aria-hidden="true">
      <span class="m-dot" id="mdot-glass"></span>
      <span class="m-dot" id="mdot-lead"></span>
      <span class="m-dot" id="mdot-bubble"></span>
    </span>
  </button>
  <div class="touch-controls">
    <div class="touch-left">
      <div class="touch-pad" id="t-pad">
        <span class="touch-pad-arrow">◀</span>
        <span class="touch-pad-knob" id="t-knob"></span>
        <span class="touch-pad-arrow">▶</span>
      </div>
    </div>
    <div class="touch-right">
      <button class="touch-btn brake" id="t-brake">BRAKE</button>
      <button class="touch-btn jump" id="t-jump">JUMP</button>
    </div>
  </div>
  <div class="hud-toast" id="hud-toast"></div>
  <div class="hud-countdown" id="hud-countdown"></div>
  <div class="hud-veil" id="hud-veil"></div>
  <div class="screen" id="screen-title">
    <div class="title-hero">
      <h1 class="title-main" id="title-main">SKYRAIL</h1>
      <div class="title-sub" id="title-sub">Marble run above the clouds</div>
    </div>
    <div class="title-dock">
      <button class="dock-btn" id="btn-open-tracks">
        <span class="dock-dot" id="dock-course-dot"></span>
        <span class="dock-text">
          <span class="dock-label">TRACK</span>
          <span class="dock-value" id="dock-track-value">SKYRAIL · CLASSIC</span>
        </span>
      </button>
      <div class="dock-center">
        <button class="btn btn-primary" id="btn-start">Start Run</button>
        <div class="title-meta-row">
          <span id="title-best">BEST —</span>
          <span class="meta-sep">·</span>
          <span id="progress-summary">MEDALS 0/4</span>
        </div>
        <button class="install-btn" id="btn-install">INSTALL APP</button>
      </div>
      <button class="dock-btn right" id="btn-open-garage">
        <span class="dock-text align-right">
          <span class="dock-label">GARAGE</span>
          <span class="dock-value" id="dock-garage-value">COBALT</span>
        </span>
        <span class="dock-marble-wrap">
          <span class="dock-skin" id="dock-skin-dot"></span>
          <span class="dock-trail" id="dock-trail-dot"></span>
        </span>
      </button>
    </div>
  </div>
  <div class="sheet-backdrop" id="sheet-tracks">
    <div class="sheet-card">
      <div class="sheet-tabs">
        <button class="sheet-tab active" id="ttab-play">PLAY</button>
        <button class="sheet-tab" id="ttab-board">BOARD</button>
      </div>
      <div class="garage-pane active" id="tpane-play">
        <div class="sheet-section">
          <div class="sheet-label">COURSE</div>
          <div class="track-select">${coursePills}</div>
        </div>
        <div class="sheet-section">
          <div class="sheet-label">MODE</div>
          <div class="mode-select">${modePills}</div>
          <div class="sheet-hint" id="mode-hint">Fastest time wins</div>
        </div>
        <div class="sheet-section">
          <div class="sheet-label">MUTATORS (UNRANKED)</div>
          <div class="mut-select">${mutatorPills}</div>
        </div>
      </div>
      <div class="garage-pane" id="tpane-board">
        <div class="sheet-hint" id="board-heading">SKYRAIL · CLASSIC</div>
        <div class="board-list" id="board-list"><div class="board-empty">Loading leaderboard...</div></div>
      </div>
      <button class="btn btn-primary sheet-done" id="btn-close-tracks">Done</button>
    </div>
  </div>
  <div class="sheet-backdrop" id="sheet-garage">
    <div class="sheet-card">
      <div class="sheet-tabs">
        <button class="sheet-tab active" id="gtab-style">STYLE</button>
        <button class="sheet-tab" id="gtab-trophies">TROPHIES <span id="trophy-count">0/${ACHIEVEMENTS.length}</span></button>
      </div>
      <div class="garage-pane active" id="gpane-style">
        <div class="sheet-section">
          <div class="sheet-label">MARBLE</div>
          <div class="cos-grid">${skinSwatches}</div>
        </div>
        <div class="sheet-section">
          <div class="sheet-label">TRAIL</div>
          <div class="cos-grid trails">${trailSwatches}</div>
        </div>
      </div>
      <div class="garage-pane" id="gpane-trophies">
        <div class="trophy-grid">${trophyCards}</div>
      </div>
      <button class="btn btn-primary sheet-done" id="btn-close-garage">Done</button>
    </div>
  </div>
  <div class="screen" id="screen-pause">
    <div class="pause-title">PAUSED</div>
    <div class="result-buttons">
      <button class="btn btn-primary" id="btn-resume">Resume</button>
      <button class="btn btn-ghost" id="btn-pause-restart">Restart</button>
      <button class="btn btn-ghost" id="btn-pause-title">Title</button>
    </div>
    <div class="pause-toggles">
      <button class="mute-pill" id="btn-mute">SOUND ON</button>
      <button class="mute-pill" id="btn-pace">GHOST: AUTO</button>
      <button class="mute-pill" id="btn-swarm">SWARM ON</button>
      <button class="mute-pill touch-only-pill" id="btn-haptics">HAPTICS ON</button>
      <button class="mute-pill touch-only-pill" id="btn-steer">STEER: PAD</button>
    </div>
  </div>
  <div class="hud-replay" id="hud-replay">
    <span class="hud-replay-tag">REPLAY</span>
    <button class="mute-pill" id="btn-exit-replay">Exit</button>
  </div>
  <div class="screen" id="screen-results">
    <div class="result-medal" id="result-medal">FINISHED</div>
    <div class="result-time" id="result-time">0:00.00</div>
    <div class="result-meta" id="result-meta">BEST —</div>
    <div class="result-stars-label">STARS</div>
    <div class="result-stars">${pips("rpip-", "big")}</div>
    <div class="online-bar">
      <input class="name-input" id="input-player-name" type="text" maxlength="16" placeholder="Your name" autocomplete="off" />
      <button class="online-btn" id="btn-submit-run">POST</button>
      <button class="online-btn" id="btn-share-ghost">SHARE</button>
    </div>
    <div class="online-status" id="online-status"></div>
    <div class="result-buttons">
      <button class="btn btn-primary" id="btn-again">Race Again</button>
      <button class="btn btn-ghost" id="btn-replay">Replay</button>
      <button class="btn btn-ghost" id="btn-next">Next Course</button>
      <button class="btn btn-ghost" id="btn-title">Title</button>
    </div>
  </div>
  <div class="screen" id="screen-loading">
    <div class="load-title">SKYRAIL</div>
    <div class="load-sub" id="load-status">Initializing physics...</div>
  </div>
`;
document.body.appendChild(root);

const $ = (id: string) => document.getElementById(id)!;
const timeEl = $("hud-time");
const bestEl = $("hud-best-value");
const speedEl = $("hud-speed");
const speedValEl = $("hud-speed-value");
const speedFillEl = $("hud-speed-fill");
const speedlinesEl = $("hud-speedlines");
const progressFillEl = $("hud-progress-fill");
const progressRivalEl = $("hud-progress-rival");
const replayOverlayEl = $("hud-replay");
const flowEl = $("hud-flow");
const flowMultEl = $("hud-flow-mult");
const flowScoreEl = $("hud-flow-score");
const flowFillEl = $("hud-flow-fill");
const flowLabelEl = $("hud-flow-label");
const toastEl = $("hud-toast");
const countdownEl = $("hud-countdown");
const veilEl = $("hud-veil");
const titleScreen = $("screen-title");
const pauseScreen = $("screen-pause");
const resultsScreen = $("screen-results");
const loadingScreen = $("screen-loading");
const loadStatusEl = $("load-status");
const titleMainEl = $("title-main");
const titleSubEl = $("title-sub");
const titleBestEl = $("title-best");
const progressSummaryEl = $("progress-summary");
const sheetTracks = $("sheet-tracks");
const sheetGarage = $("sheet-garage");
const dockTrackVal = $("dock-track-value");
const dockCourseDot = $("dock-course-dot");
const dockGarageVal = $("dock-garage-value");
const dockSkinDot = $("dock-skin-dot");
const dockTrailDot = $("dock-trail-dot");
const modeHintEl = $("mode-hint");
const trophyCountEl = $("trophy-count");
const gtabStyle = $("gtab-style");
const gtabTrophies = $("gtab-trophies");
const gpaneStyle = $("gpane-style");
const gpaneTrophies = $("gpane-trophies");
const ttabPlay = $("ttab-play");
const ttabBoard = $("ttab-board");
const tpanePlay = $("tpane-play");
const tpaneBoard = $("tpane-board");
const boardListEl = $("board-list");
const boardHeadingEl = $("board-heading");
const nameInputEl = $("input-player-name") as HTMLInputElement;
const btnSubmitRun = $("btn-submit-run") as HTMLButtonElement;
const btnShareGhost = $("btn-share-ghost") as HTMLButtonElement;
const onlineStatusEl = $("online-status");

nameInputEl.value = getPlayerName();

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => (ch === "&" ? "&amp;" : ch === "<" ? "&lt;" : ch === ">" ? "&gt;" : ch === '"' ? "&quot;" : "&#39;"));
}

function formatEntryValue(entry: LeaderboardEntry, mode: GameMode): string {
  return mode === "endless" ? `${Math.floor(entry.value)} M` : formatTime(entry.value);
}

async function refreshLeaderboard(): Promise<void> {
  const c = currentCourse();
  const mode = hudActions.getActiveMode();
  const dateKey = hudActions.getDailyDateKey();
  const qCourse = mode === "daily" ? dailyCourseId(dateKey) : c.id;
  const modeLabel = (GAME_MODES.find((m) => m.id === mode) ?? GAME_MODES[0]).label.toUpperCase();
  boardHeadingEl.textContent = mode === "endless"
    ? "ENDLESS — GLOBAL TOP 20"
    : mode === "daily"
      ? `DAILY ${dateKey.slice(5)} — TOP 20`
      : `${c.title.toUpperCase()} · ${modeLabel}`;
  boardListEl.innerHTML = `<div class="board-empty">Loading leaderboard...</div>`;
  const runs = await fetchLeaderboard(qCourse, mode);
  if (runs.length === 0) {
    boardListEl.innerHTML = `<div class="board-empty">No online runs yet — be the first!</div>`;
    return;
  }
  boardListEl.innerHTML = runs
    .map((r, i) => {
      const rankCls = i === 0 ? "top1" : i === 1 ? "top2" : i === 2 ? "top3" : "";
      const swatch = (MARBLE_SKINS.find((sk) => sk.id === r.skin) ?? MARBLE_SKINS[0]).swatch;
      const raceBtn = r.ghostId ? `<button class="board-race-btn" data-ghost="${escapeHtml(r.ghostId)}">RACE</button>` : "";
      return `<div class="board-row">
        <span class="board-rank ${rankCls}">#${i + 1}</span>
        <span class="board-skin" style="background:${swatch};"></span>
        <span class="board-name">${escapeHtml(r.name)}</span>
        <span class="board-val">${formatEntryValue(r, mode)}</span>
        <span class="board-stars">★ ${r.stars}</span>
        ${raceBtn}
      </div>`;
    })
    .join("");
  for (const btn of Array.from(boardListEl.querySelectorAll(".board-race-btn"))) {
    btn.addEventListener("click", () => {
      const gid = btn.getAttribute("data-ghost");
      if (gid) {
        closeSheets();
        hudActions.onRaceGhost(gid);
      }
    });
  }
}

function setTrackTab(tab: "play" | "board"): void {
  ttabPlay.className = tab === "play" ? "sheet-tab active" : "sheet-tab";
  ttabBoard.className = tab === "board" ? "sheet-tab active" : "sheet-tab";
  tpanePlay.className = tab === "play" ? "garage-pane active" : "garage-pane";
  tpaneBoard.className = tab === "board" ? "garage-pane active" : "garage-pane";
  if (tab === "board") void refreshLeaderboard();
}
ttabPlay.addEventListener("click", () => { haptics.tap(); setTrackTab("play"); });
ttabBoard.addEventListener("click", () => { haptics.tap(); setTrackTab("board"); });

btnSubmitRun.addEventListener("click", () => {
  const clean = setPlayerName(nameInputEl.value) || "Roller";
  nameInputEl.value = clean;
  hudActions.onSubmitOnline(clean);
});
btnShareGhost.addEventListener("click", () => {
  hudActions.onShareGhost();
});

export function setOnlineStatus(text: string, canPost?: boolean, canShare?: boolean): void {
  onlineStatusEl.textContent = text;
  if (canPost !== undefined) btnSubmitRun.disabled = !canPost;
  if (canShare !== undefined) btnShareGhost.disabled = !canShare;
}

function setGarageTab(tab: "style" | "trophies"): void {
  gtabStyle.className = tab === "style" ? "sheet-tab active" : "sheet-tab";
  gtabTrophies.className = tab === "trophies" ? "sheet-tab active" : "sheet-tab";
  gpaneStyle.className = tab === "style" ? "garage-pane active" : "garage-pane";
  gpaneTrophies.className = tab === "trophies" ? "garage-pane active" : "garage-pane";
}
gtabStyle.addEventListener("click", () => { haptics.tap(); setGarageTab("style"); });
gtabTrophies.addEventListener("click", () => { haptics.tap(); refreshSkinSelection(); setGarageTab("trophies"); });
const resultMedalEl = $("result-medal");
const resultTimeEl = $("result-time");
const resultMetaEl = $("result-meta");
const btnNext = $("btn-next");
const btnMute = $("btn-mute");
const btnPace = $("btn-pace");
const btnReplay = $("btn-replay");
const btnExitReplay = $("btn-exit-replay");
const btnSwarm = $("btn-swarm");
const btnMorph = $("btn-morph");
const morphOrbEl = $("morph-orb");
const morphLabelEl = $("morph-label");
const mdotGlass = $("mdot-glass");
const mdotLead = $("mdot-lead");
const mdotBubble = $("mdot-bubble");
const btnHaptics = $("btn-haptics");
const btnSteer = $("btn-steer");
const btnInstall = $("btn-install");

const hudPips = Array.from({ length: MAX_STARS }, (_, i) => $(`pip-${i}`));
const resultPips = Array.from({ length: MAX_STARS }, (_, i) => $(`rpip-${i}`));

function formatTime(t: number): string {
  const safe = Math.max(0, t);
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  return `${m}:${String(Math.floor(s)).padStart(2, "0")}.${String(Math.floor((s - Math.floor(s)) * 100)).padStart(2, "0")}`;
}

function bindHold(el: HTMLElement, onChange: (down: boolean) => void): void {
  const down = (e: PointerEvent) => {
    e.preventDefault();
    el.classList.add("pressed");
    el.setPointerCapture?.(e.pointerId);
    onChange(true);
  };
  const up = (e: Event) => {
    if (e.cancelable) e.preventDefault();
    el.classList.remove("pressed");
    onChange(false);
  };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("lostpointercapture", up);
}

onTouchDetected(() => {
  root.className = isTouchDevice ? `phase-${game.phase} has-touch` : `phase-${game.phase}`;
});

// Unified analog thumb slide-pad for smooth steering.
const padEl = $("t-pad");
const knobEl = $("t-knob");
let padPointerId: number | null = null;

function updatePadFromX(clientX: number): void {
  const rect = padEl.getBoundingClientRect();
  const maxTravel = Math.max(18, rect.width * 0.5 - rect.height * 0.42);
  const dx = clientX - (rect.left + rect.width * 0.5);
  const norm = Math.max(-1, Math.min(1, dx / maxTravel));
  touchState.analogSteer = Math.abs(norm) < 0.06 ? 0 : norm;
  knobEl.style.transform = `translate3d(${(norm * maxTravel).toFixed(1)}px, 0, 0)`;
}

function releasePad(): void {
  padPointerId = null;
  touchState.padActive = false;
  touchState.analogSteer = 0;
  padEl.classList.remove("active");
  knobEl.style.transform = "translate3d(0, 0, 0)";
}

padEl.addEventListener("pointerdown", (e: PointerEvent) => {
  e.preventDefault();
  padPointerId = e.pointerId;
  touchState.padActive = true;
  padEl.classList.add("active");
  padEl.setPointerCapture?.(e.pointerId);
  updatePadFromX(e.clientX);
});
padEl.addEventListener("pointermove", (e: PointerEvent) => {
  if (padPointerId !== e.pointerId) return;
  e.preventDefault();
  updatePadFromX(e.clientX);
});
padEl.addEventListener("pointerup", (e: PointerEvent) => {
  if (padPointerId === e.pointerId) releasePad();
});
padEl.addEventListener("pointercancel", (e: PointerEvent) => {
  if (padPointerId === e.pointerId) releasePad();
});
padEl.addEventListener("lostpointercapture", () => {
  releasePad();
});

bindHold($("t-brake"), (d) => { touchState.brake = d; });
bindHold($("t-jump"), (d) => { if (d) { drive.jumpPressed = true; haptics.tap(); } });

// Android PWA install prompt button (shown only when Chrome fires beforeinstallprompt).
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferredInstall: InstallPromptEvent | null = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstall = e as InstallPromptEvent;
  btnInstall.classList.add("visible");
});
window.addEventListener("appinstalled", () => {
  deferredInstall = null;
  btnInstall.classList.remove("visible");
});
btnInstall.addEventListener("click", () => {
  if (!deferredInstall) return;
  haptics.tap();
  void deferredInstall.prompt().finally(() => {
    deferredInstall = null;
    btnInstall.classList.remove("visible");
  });
});

for (const c of COURSES) {
  $(`track-${c.id}`).addEventListener("click", () => hudActions.onSelectCourse(c.id));
}
for (const m of GAME_MODES) {
  $(`mode-${m.id}`).addEventListener("click", () => hudActions.onSelectMode(m.id));
}
for (const mt of MUTATORS) {
  $(`mut-${mt.id}`).addEventListener("click", () => hudActions.onToggleMutator(mt.id));
}
for (const sk of MARBLE_SKINS) {
  $(`skin-${sk.id}`).addEventListener("click", () => hudActions.onSelectSkin(sk.id));
}
for (const tr of TRAIL_STYLES) {
  $(`trail-${tr.id}`).addEventListener("click", () => hudActions.onSelectTrail(tr.id));
}
function closeSheets(): void {
  sheetTracks.classList.remove("visible");
  sheetGarage.classList.remove("visible");
}

$("btn-open-tracks").addEventListener("click", () => { haptics.tap(); sheetGarage.classList.remove("visible"); sheetTracks.classList.add("visible"); });
$("btn-open-garage").addEventListener("click", () => { haptics.tap(); refreshSkinSelection(); sheetTracks.classList.remove("visible"); sheetGarage.classList.add("visible"); });
$("btn-close-tracks").addEventListener("click", () => { haptics.tap(); closeSheets(); });
$("btn-close-garage").addEventListener("click", () => { haptics.tap(); closeSheets(); });
sheetTracks.addEventListener("click", (e) => { if (e.target === sheetTracks) closeSheets(); });
sheetGarage.addEventListener("click", (e) => { if (e.target === sheetGarage) closeSheets(); });
window.addEventListener("keydown", (e) => { if (e.code === "Escape" && (sheetTracks.classList.contains("visible") || sheetGarage.classList.contains("visible"))) closeSheets(); });

$("btn-start").addEventListener("click", () => { closeSheets(); hudActions.onStart(); });
$("btn-again").addEventListener("click", () => hudActions.onRestart());
$("btn-next").addEventListener("click", () => hudActions.onNextCourse());
$("btn-title").addEventListener("click", () => hudActions.onTitle());
$("btn-resume").addEventListener("click", () => hudActions.onResume());
$("btn-pause-restart").addEventListener("click", () => hudActions.onRestart());
$("btn-pause-title").addEventListener("click", () => hudActions.onTitle());
$("btn-mute").addEventListener("click", () => hudActions.onToggleMute());
btnPace.addEventListener("click", () => hudActions.onCyclePace());
btnReplay.addEventListener("click", () => hudActions.onReplay());
btnExitReplay.addEventListener("click", () => hudActions.onExitReplay());
btnSwarm.addEventListener("click", () => { const on = toggleSwarm(); refreshMobileToggles(); haptics.tap(); hudActions.onToggleSwarm(on); });
// Tap morph pill to cycle, or swipe up -> Bubble / swipe down -> Lead for effortless right-thumb chaining.
let morphStartY: number | null = null;
let morphSwiped = false;
btnMorph.addEventListener("pointerdown", (e: PointerEvent) => {
  e.preventDefault();
  morphStartY = e.clientY;
  morphSwiped = false;
  btnMorph.setPointerCapture?.(e.pointerId);
});
btnMorph.addEventListener("pointermove", (e: PointerEvent) => {
  if (morphStartY === null || morphSwiped) return;
  const dy = e.clientY - morphStartY;
  if (dy < -22) {
    morphSwiped = true;
    hudActions.onMorphTo("bubble");
  } else if (dy > 22) {
    morphSwiped = true;
    hudActions.onMorphTo("lead");
  }
});
const finishMorphPointer = () => {
  if (morphStartY !== null && !morphSwiped) {
    hudActions.onCycleMorph();
  }
  morphStartY = null;
  morphSwiped = false;
};
btnMorph.addEventListener("pointerup", finishMorphPointer);
btnMorph.addEventListener("pointercancel", () => { morphStartY = null; morphSwiped = false; });
btnHaptics.addEventListener("click", () => { toggleHaptics(); refreshMobileToggles(); });
btnSteer.addEventListener("click", () => {
  const next = getSteerMode() === "pad" ? "tilt" : "pad";
  void setSteerMode(next).then(() => { haptics.tap(); refreshMobileToggles(); });
});
$("btn-hud-reset").addEventListener("click", () => hudActions.onRespawn());
$("btn-hud-pause").addEventListener("click", () => hudActions.onTogglePause());

export function setLoadStatus(text: string): void {
  loadStatusEl.textContent = text;
}
export function hideLoading(): void {
  loadingScreen.classList.add("hidden");
}

let lastPhase = "";
let lastStars = -1;
let lastStarsTotal = -1;
let lastTimer = "";
let lastBest = "";
let lastSpeed = "";
let lastBoost = false;
let lastProg = "";
let lastRivalPct = "";
let lastRivalCls = "";
let lastSpeedline = "";
let lastFlowScore = -1;
let lastFlowCombo = -1;
let lastFlowSeq = -1;
let lastFlowVisible = false;

export function refreshSkinSelection(): void {
  const cur = getMarbleSkin();
  const curSkinDef = MARBLE_SKINS.find((sk) => sk.id === cur) ?? MARBLE_SKINS[0];
  const curTrail = getActiveTrail();
  const stats = getProgressStats();
  for (const sk of MARBLE_SKINS) {
    const check = isSkinUnlocked(sk.id, stats);
    const el = $(`skin-${sk.id}`);
    el.className = `cos-card${sk.id === cur ? " active" : ""}${check.unlocked ? "" : " locked"}`;
    $(`skin-lock-${sk.id}`).textContent = check.unlocked ? "" : check.reason;
  }
  for (const tr of TRAIL_STYLES) {
    const unlocked = isTrailUnlocked(tr.id, stats);
    const el = $(`trail-${tr.id}`);
    el.className = `cos-card trail${tr.id === curTrail.id ? " active" : ""}${unlocked ? "" : " locked"}`;
    $(`trail-lock-${tr.id}`).textContent = unlocked ? "" : tr.unlockLabel || "Locked";
  }
  dockGarageVal.textContent = curSkinDef.name.toUpperCase();
  dockSkinDot.style.background = curSkinDef.swatch;
  dockTrailDot.style.background = curTrail.swatch;
  progressSummaryEl.textContent = `MEDALS ${stats.medals}/${COURSES.length} · ★ ${stats.totalStars}/${stats.maxPossibleStars}`;
  trophyCountEl.textContent = `${getUnlockedCount()}/${ACHIEVEMENTS.length}`;
  for (const ac of ACHIEVEMENTS) {
    $(`trophy-${ac.id}`).className = isAchievementUnlocked(ac.id) ? "trophy-card on" : "trophy-card";
  }
}

export function refreshTrackSelection(): void {
  const c = currentCourse();
  const mode = hudActions.getActiveMode();
  const modeDef = GAME_MODES.find((m) => m.id === mode) ?? GAME_MODES[0];
  const dateKey = hudActions.getDailyDateKey();
  const streak = hudActions.getDailyStreak();
  titleMainEl.textContent = mode === "endless" ? "ENDLESS" : mode === "daily" ? `DAILY ${dateKey.slice(5)}` : c.title.toUpperCase();
  titleMainEl.style.textShadow = `0 0.32rem 0 ${c.mood.titleAccent}, 0 0.42rem 0.9rem rgba(6, 30, 70, 0.55)`;
  titleSubEl.textContent = mode === "classic"
    ? c.subtitle
    : mode === "daily"
      ? `${streak > 0 ? `${streak}d streak · ` : ""}Resets in ${formatDailyCountdown()}`
      : mode === "endless"
        ? modeDef.shortHint
        : `${modeDef.label} — ${modeDef.shortHint}`;
  modeHintEl.textContent = mode === "daily"
    ? `${modeDef.shortHint}${streak > 0 ? ` · ${streak}d streak` : ""} (${formatDailyCountdown()} left)`
    : modeDef.shortHint;
  const unrankedTag = hudActions.hasActiveMutators() ? " · UNRANKED" : "";
  titleBestEl.textContent = mode === "endless"
    ? (game.bestTime > 0 ? `BEST ${Math.floor(game.bestTime)} M${unrankedTag}` : `BEST —${unrankedTag}`)
    : (game.bestTime > 0 ? `BEST ${formatTime(game.bestTime)}${unrankedTag}` : `BEST —${unrankedTag}`);
  dockTrackVal.textContent = mode === "endless"
    ? "ENDLESS"
    : mode === "daily"
      ? `DAILY ${dateKey.slice(5)}`
      : mode === "classic"
        ? c.title.toUpperCase()
        : `${c.title.toUpperCase()} · ${modeDef.label.toUpperCase()}`;
  const activeMedal = hudActions.getCourseMedal(c.id);
  dockCourseDot.className = activeMedal === "none" ? "dock-dot" : `dock-dot ${activeMedal}`;
  for (const item of COURSES) {
    $(`track-${item.id}`).className = item.id === c.id ? "track-pill active" : "track-pill";
    const m = hudActions.getCourseMedal(item.id);
    $(`dot-${item.id}`).className = m === "none" ? "track-dot" : `track-dot ${m}`;
    $(`style-${item.id}`).textContent = mode !== "endless" && mode !== "daily" ? hudActions.getStyleBadge(item.id) : "";
  }
  for (const m of GAME_MODES) {
    $(`mode-${m.id}`).className = m.id === mode ? "mode-pill active" : "mode-pill";
  }
  for (const mt of MUTATORS) {
    $(`mut-${mt.id}`).className = hudActions.hasMutator(mt.id) ? "mut-pill active" : "mut-pill";
  }
  const idx = COURSES.findIndex((item) => item.id === c.id);
  const next = COURSES[(idx + 1) % COURSES.length];
  btnNext.textContent = idx === COURSES.length - 1 ? "First Course" : `Next: ${next.title}`;
  refreshSkinSelection();
  lastStars = -1;
  lastBest = "";
}

export function refreshMorphBadge(form: MorphForm): void {
  const prof = MORPH_PROFILES[form];
  morphOrbEl.style.background = prof.swatch;
  morphLabelEl.textContent = prof.label;
  mdotGlass.className = form === "glass" ? "m-dot on glass" : "m-dot";
  mdotLead.className = form === "lead" ? "m-dot on lead" : "m-dot";
  mdotBubble.className = form === "bubble" ? "m-dot on bubble" : "m-dot";
}

export function refreshMobileToggles(): void {
  const paceLabel = hudActions.getPaceLabel();
  btnPace.textContent = paceLabel;
  btnPace.className = paceLabel === "GHOST: OFF" ? "mute-pill muted" : "mute-pill";
  const sw = isSwarmEnabled();
  btnSwarm.textContent = sw ? "SWARM ON" : "SWARM OFF";
  btnSwarm.className = sw ? "mute-pill" : "mute-pill muted";
  const hap = isHapticsEnabled();
  btnHaptics.textContent = hap ? "HAPTICS ON" : "HAPTICS OFF";
  btnHaptics.className = hap ? "mute-pill touch-only-pill" : "mute-pill touch-only-pill muted";
  if (isTiltSupported()) {
    const mode = getSteerMode();
    btnSteer.textContent = mode === "tilt" ? "STEER: TILT" : "STEER: PAD";
    btnSteer.className = mode === "tilt" ? "mute-pill touch-only-pill" : "mute-pill touch-only-pill muted";
    btnSteer.style.display = "";
  } else {
    btnSteer.style.display = "none";
  }
}

export function refreshMute(): void {
  btnMute.textContent = game.muted ? "SOUND OFF" : "SOUND ON";
  btnMute.className = game.muted ? "mute-pill muted" : "mute-pill";
}

export function showTitle(): void {
  closeSheets();
  refreshTrackSelection();
  pauseScreen.classList.remove("visible");
  resultsScreen.classList.remove("visible");
  titleScreen.classList.add("visible");
}
export function hideScreens(): void {
  closeSheets();
  titleScreen.classList.remove("visible");
  pauseScreen.classList.remove("visible");
  resultsScreen.classList.remove("visible");
}
export function showPause(): void { refreshMute(); refreshMobileToggles(); pauseScreen.classList.add("visible"); }
export function hidePause(): void { pauseScreen.classList.remove("visible"); }

export function showCountdown(text: string): void {
  countdownEl.textContent = text;
  countdownEl.className = text === "GO!" ? "hud-countdown go" : "hud-countdown";
  countdownEl.animate(
    [{ opacity: 0, transform: "scale(1.7)" }, { opacity: 1, transform: "scale(1)", offset: 0.16 }, { opacity: 1, transform: "scale(1)", offset: 0.72 }, { opacity: 0, transform: "scale(0.84)" }],
    { duration: 760, easing: "ease-out" },
  );
}

export function toast(text: string, kind: string): void {
  toastEl.textContent = text;
  toastEl.className = `hud-toast ${kind}`;
  toastEl.animate(
    [{ opacity: 0, transform: "translateY(0.8rem) scale(0.92)" }, { opacity: 1, transform: "translateY(0) scale(1)", offset: 0.14 }, { opacity: 1, transform: "translateY(0) scale(1)", offset: 0.7 }, { opacity: 0, transform: "translateY(-0.5rem)" }],
    { duration: 1550, easing: "ease-out" },
  );
}

export function toastSplit(label: string, deltaText: string, cls: "ahead" | "behind"): void {
  toastEl.innerHTML = `${label}<span class="split-delta ${cls}">${deltaText}</span>`;
  toastEl.className = "hud-toast good";
  toastEl.animate(
    [{ opacity: 0, transform: "translateY(0.8rem) scale(0.92)" }, { opacity: 1, transform: "translateY(0) scale(1)", offset: 0.14 }, { opacity: 1, transform: "translateY(0) scale(1)", offset: 0.7 }, { opacity: 0, transform: "translateY(-0.5rem)" }],
    { duration: 1750, easing: "ease-out" },
  );
}

export function clearToast(): void { toastEl.textContent = ""; toastEl.style.opacity = "0"; }
export function flashVeil(): void { veilEl.animate([{ opacity: 0 }, { opacity: 1, offset: 0.22 }, { opacity: 0 }], { duration: 480, easing: "ease-out" }); }

export function showReplayOverlay(): void {
  resultsScreen.classList.remove("visible");
  replayOverlayEl.classList.add("visible");
}

export function hideReplayOverlay(): void {
  replayOverlayEl.classList.remove("visible");
  if (game.phase === "finished") resultsScreen.classList.add("visible");
}

export function showResults(): void {
  const isEndless = hudActions.getActiveMode() === "endless";
  const isDaily = hudActions.getActiveMode() === "daily";
  const flowSnap = hudActions.getFlow();
  const unranked = hudActions.hasActiveMutators();
  const styleSuffix = `${flowSnap.score > 0 ? ` · STYLE ${flowSnap.score}` : ""}${unranked ? " · UNRANKED" : ""}`;
  btnReplay.style.display = hudActions.hasReplay() ? "" : "none";
  replayOverlayEl.classList.remove("visible");
  const m = game.medal;
  if (isEndless) {
    resultMedalEl.textContent = "ENDLESS RUN";
    resultMedalEl.className = "result-medal platinum";
    resultTimeEl.textContent = `${Math.floor(game.finalTime)} M`;
    if (game.newBest) {
      resultMetaEl.textContent = `NEW BEST DISTANCE!${styleSuffix}`;
      resultMetaEl.className = "result-meta new";
    } else if (game.bestTime > 0) {
      resultMetaEl.textContent = `BEST ${Math.floor(game.bestTime)} M${styleSuffix}`;
      resultMetaEl.className = "result-meta";
    } else {
      resultMetaEl.textContent = `BEST —${styleSuffix}`;
      resultMetaEl.className = "result-meta";
    }
    btnNext.style.display = "none";
  } else if (isDaily) {
    const streak = hudActions.getDailyStreak();
    resultMedalEl.textContent = streak > 0 ? `DAILY · ${streak}D STREAK` : `DAILY ${hudActions.getDailyDateKey().slice(5)}`;
    resultMedalEl.className = "result-medal gold";
    resultTimeEl.textContent = formatTime(game.finalTime);
    if (game.newBest) {
      resultMetaEl.textContent = `NEW DAILY BEST!${styleSuffix}`;
      resultMetaEl.className = "result-meta new";
    } else if (game.bestTime > 0) {
      resultMetaEl.textContent = `BEST ${formatTime(game.bestTime)}  (+${(game.finalTime - game.bestTime).toFixed(2)}s)${styleSuffix}`;
      resultMetaEl.className = "result-meta";
    } else {
      resultMetaEl.textContent = `BEST —${styleSuffix}`;
      resultMetaEl.className = "result-meta";
    }
    btnNext.style.display = "none";
  } else {
    btnNext.style.display = "";
    resultMedalEl.textContent = m === "none" ? "FINISHED" : `${m.toUpperCase()} MEDAL`;
    resultMedalEl.className = m === "none" ? "result-medal" : `result-medal ${m}`;
    resultTimeEl.textContent = formatTime(game.finalTime);
    if (game.newBest) {
      resultMetaEl.textContent = `NEW BEST TIME!${styleSuffix}`;
      resultMetaEl.className = "result-meta new";
    } else if (game.bestTime > 0) {
      resultMetaEl.textContent = `BEST ${formatTime(game.bestTime)}  (+${(game.finalTime - game.bestTime).toFixed(2)}s)${styleSuffix}`;
      resultMetaEl.className = "result-meta";
    } else {
      resultMetaEl.textContent = `BEST —${styleSuffix}`;
      resultMetaEl.className = "result-meta";
    }
  }
  const total = isEndless ? 0 : currentCourse().stars.length;
  for (let i = 0; i < resultPips.length; i += 1) {
    resultPips[i].style.display = i < total ? "inline-block" : "none";
    resultPips[i].className = i < game.stars ? "pip big on" : "pip big";
  }
  clearToast();
  refreshTrackSelection();
  setOnlineStatus(unranked ? "UNRANKED MUTATOR RUN" : "", !unranked, false);
  titleScreen.classList.remove("visible");
  resultsScreen.classList.add("visible");
}

export function syncHud(): void {
  const isEndless = hudActions.getActiveMode() === "endless";
  if (game.phase !== lastPhase) {
    lastPhase = game.phase;
    root.className = isTouchDevice ? `phase-${game.phase} has-touch` : `phase-${game.phase}`;
  }
  const shown = game.phase === "finished" ? game.finalTime : game.time;
  const tt = isEndless ? `${Math.floor(shown)} M` : formatTime(shown);
  if (tt !== lastTimer) { lastTimer = tt; timeEl.textContent = tt; }
  const bt = isEndless
    ? (game.bestTime > 0 ? `${Math.floor(game.bestTime)} M` : "—")
    : (game.bestTime > 0 ? formatTime(game.bestTime) : "—");
  if (bt !== lastBest) { lastBest = bt; bestEl.textContent = bt; }
  if (game.stars !== lastStars || game.starsTotal !== lastStarsTotal) {
    lastStars = game.stars;
    lastStarsTotal = game.starsTotal;
    for (let i = 0; i < hudPips.length; i += 1) {
      hudPips[i].style.display = i < game.starsTotal ? "inline-block" : "none";
      hudPips[i].className = i < game.stars ? "pip on" : "pip";
    }
  }
  const sp = game.speed.toFixed(1);
  if (sp !== lastSpeed) {
    lastSpeed = sp;
    speedValEl.textContent = sp;
    speedFillEl.style.width = `${Math.min(100, (game.speed / 15) * 100).toFixed(1)}%`;
  }
  if (game.boosting !== lastBoost) {
    lastBoost = game.boosting;
    speedEl.className = game.boosting ? "hud-speed boost" : "hud-speed";
  }
  const pr = `${(game.progress * 100).toFixed(1)}%`;
  if (pr !== lastProg) { lastProg = pr; progressFillEl.style.width = pr; }
  const rv = hudActions.getRivalProgress();
  const rvCls = rv.progress >= 0 && game.phase === "running" ? `hud-progress-rival visible ${rv.kind}` : "hud-progress-rival";
  if (rvCls !== lastRivalCls) {
    lastRivalCls = rvCls;
    progressRivalEl.className = rvCls;
  }
  if (rv.progress >= 0 && game.phase === "running") {
    const rp = `${Math.max(0, Math.min(100, rv.progress * 100)).toFixed(1)}%`;
    if (rp !== lastRivalPct) {
      lastRivalPct = rp;
      progressRivalEl.style.left = rp;
    }
  }
  const sl = game.phase === "running" && !game.paused
    ? Math.min(1, Math.max(0, (game.speed - 10.0) / 4.2) + (game.boosting ? 0.35 : 0)).toFixed(2)
    : "0.00";
  if (sl !== lastSpeedline) {
    lastSpeedline = sl;
    speedlinesEl.style.opacity = sl;
  }
  const fl = hudActions.getFlow();
  const showFlow = game.phase === "running" && fl.score > 0;
  if (showFlow !== lastFlowVisible) {
    lastFlowVisible = showFlow;
    flowEl.className = showFlow ? "hud-flow visible" : "hud-flow";
  }
  if (showFlow) {
    if (fl.score !== lastFlowScore) {
      lastFlowScore = fl.score;
      flowScoreEl.textContent = String(fl.score);
    }
    if (fl.combo !== lastFlowCombo) {
      lastFlowCombo = fl.combo;
      flowMultEl.textContent = `x${fl.combo}`;
      flowMultEl.className = fl.combo >= 4 ? "hud-flow-mult hot" : "hud-flow-mult";
    }
    if (fl.labelSeq !== lastFlowSeq) {
      lastFlowSeq = fl.labelSeq;
      flowLabelEl.textContent = fl.label;
      flowLabelEl.animate([{ opacity: 1, transform: "scale(1.12)" }, { opacity: 0.72, transform: "scale(1)" }], { duration: 240, easing: "ease-out" });
    }
    flowFillEl.style.width = `${Math.max(0, Math.min(100, fl.gauge * 100)).toFixed(1)}%`;
  }
}
