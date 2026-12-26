import "./hud.css";
import { game, MedalKind } from "../game/state";
import { COURSES, currentCourse } from "../track/course";
import { getMarbleSkin, MARBLE_SKINS } from "../game/marble";
import { getMorphProfile, MorphForm } from "../game/morph";
import { GAME_MODES, GameMode } from "../game/modes";
import { getActiveTrail, getProgressStats, isSkinUnlocked, isTrailUnlocked, TRAIL_STYLES, TrailId } from "../game/progression";
import { ACHIEVEMENTS, getUnlockedCount } from "../game/achievements";
import { formatDailyCountdown, getDailyDateKey } from "../game/daily";
import { MUTATORS, MutatorId } from "../shared/mutators";
import type { FlowSnapshot } from "../game/flow";

export const hudActions: {
    onStart: () => void;
    onRestart: () => void;
    onTitle: () => void;
    onResume: () => void;
    onToggleMute: () => void;
    onSelectCourse: (id: string) => void;
    onSelectMode: (mode: GameMode) => void;
    onNextCourse: () => void;
    onSelectSkin: (id: string) => void;
    onSelectTrail: (id: TrailId) => void;
    onToggleMutator: (id: MutatorId) => void;
    onCyclePace: () => void;
    onReplay: () => void;
    onExitReplay: () => void;
    getActiveMode: () => GameMode;
    getDailyDateKey: () => string;
    getDailyStreak: () => number;
    getFlow: () => FlowSnapshot;
    getCourseMedal: (id: string) => MedalKind;
    getStyleBadge: (id: string) => string;
    getRivalProgress: () => { progress: number; kind: string };
    hasMutator: (id: MutatorId) => boolean;
    hasActiveMutators: () => boolean;
    getPaceLabel: () => string;
    hasReplay: () => boolean;
} = {
    onStart: () => {},
    onRestart: () => {},
    onTitle: () => {},
    onResume: () => {},
    onToggleMute: () => {},
    onSelectCourse: () => {},
    onSelectMode: () => {},
    onNextCourse: () => {},
    onSelectSkin: () => {},
    onSelectTrail: () => {},
    onToggleMutator: () => {},
    onCyclePace: () => {},
    onReplay: () => {},
    onExitReplay: () => {},
    getActiveMode: () => "classic",
    getDailyDateKey: () => getDailyDateKey(),
    getDailyStreak: () => 0,
    getFlow: () => ({ score: 0, combo: 1, gauge: 0, label: "", labelSeq: 0, bestScore: 0 }),
    getCourseMedal: () => "none",
    getStyleBadge: () => "",
    getRivalProgress: () => ({ progress: -1, kind: "none" }),
    hasMutator: () => false,
    hasActiveMutators: () => false,
    getPaceLabel: () => "GHOST: AUTO",
    hasReplay: () => false,
};

function byId(id: string): HTMLElement {
    const e = document.getElementById(id);
    if (e === undefined) {
        throw new Error(`HUD element missing: ${id}`);
    }
    return e;
}

const rootCandidate = document.createElement("div");
if (rootCandidate === undefined) {
    throw new Error("HUD root could not be created");
}
const root: HTMLElement = rootCandidate;
root.id = "hud";
root.className = "phase-title";
const MAX_STARS = 5;
const pipMarkup = (idPrefix: string, cls: string): string => {
    let out = "";
    for (let i = 0; i < MAX_STARS; i += 1) {
        out += `<span class="pip ${cls}" id="${idPrefix}${i}"></span>`;
    }
    return out;
};
const courseButtonsMarkup = (): string =>
    COURSES.map(
        (c) =>
            `<button class="track-pill" data-course="${c.id}" id="track-${c.id}"><span class="track-dot" id="dot-${c.id}"></span>${c.title}<span class="track-style" id="style-${c.id}"></span></button>`,
    ).join("");
const modeButtonsMarkup = (): string =>
    GAME_MODES.map(
        (m) => `<button class="mode-pill" id="mode-${m.id}" title="${m.shortHint}">${m.label}</button>`,
    ).join("");
const mutatorButtonsMarkup = (): string =>
    MUTATORS.map(
        (mt) => `<button class="mut-pill" id="mut-${mt.id}" title="${mt.shortHint}">${mt.label}</button>`,
    ).join("");
const skinSwatchesMarkup = (): string =>
    MARBLE_SKINS.map(
        (sk) => `<button class="skin-swatch" id="skin-${sk.id}" title="${sk.name}" style="background: ${sk.swatch};"></button>`,
    ).join("");
const trailButtonsMarkup = (): string =>
    TRAIL_STYLES.map(
        (tr) => `<button class="trail-pill" id="trail-${tr.id}">${tr.name}</button>`,
    ).join("");

root.innerHTML = `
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
        <div class="hud-stars" id="hud-stars">${pipMarkup("pip-", "")}</div>
    </div>
    <div class="hud-best">BEST <span id="hud-best-value">—</span></div>
    <div class="hud-speed" id="hud-speed">
        <div class="hud-speed-row"><span class="hud-speed-value" id="hud-speed-value">0.0</span><span class="hud-speed-unit">M/S</span></div>
        <div class="hud-speed-track"><div class="hud-speed-fill" id="hud-speed-fill"></div></div>
    </div>
    <div class="hud-morph" id="hud-morph"><span class="morph-orb" id="morph-orb"></span><span class="morph-label" id="morph-label">GLASS</span></div>
    <div class="hud-toast" id="hud-toast"></div>
    <div class="hud-countdown" id="hud-countdown"></div>
    <div class="hud-veil" id="hud-veil"></div>
    <div class="screen" id="screen-title">
        <h1 class="title-main" id="title-main">SKYRAIL</h1>
        <div class="title-sub" id="title-sub"></div>
        <div class="track-select" id="track-select">${courseButtonsMarkup()}</div>
        <div class="mode-select" id="mode-select">${modeButtonsMarkup()}</div>
        <div class="mut-select" id="mut-select">${mutatorButtonsMarkup()}</div>
        <div class="skin-select" id="skin-select">${skinSwatchesMarkup()}</div>
        <div class="trail-select" id="trail-select">${trailButtonsMarkup()}</div>
        <button class="btn btn-primary" id="btn-start">Start Run</button>
        <div class="title-meta" id="title-best">—</div>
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
        <div class="result-stars-label" id="result-stars-label">STARS</div>
        <div class="result-stars" id="result-stars">${pipMarkup("rpip-", "big")}</div>
        <div class="result-buttons">
            <button class="btn btn-primary" id="btn-again">Race Again</button>
            <button class="btn btn-ghost" id="btn-replay">Replay</button>
            <button class="btn btn-ghost" id="btn-next">Next Course</button>
            <button class="btn btn-ghost" id="btn-title">Title</button>
        </div>
    </div>
`;
document.body.appendChild(root);

const timeEl = byId("hud-time");
const bestEl = byId("hud-best-value");
const speedEl = byId("hud-speed");
const speedValueEl = byId("hud-speed-value");
const speedFillEl = byId("hud-speed-fill");
const morphOrbEl = byId("morph-orb");
const morphLabelEl = byId("morph-label");
const progressFillEl = byId("hud-progress-fill");
const progressRivalEl = byId("hud-progress-rival");
const replayOverlayEl = byId("hud-replay");
const flowEl = byId("hud-flow");
const flowMultEl = byId("hud-flow-mult");
const flowScoreEl = byId("hud-flow-score");
const flowFillEl = byId("hud-flow-fill");
const flowLabelEl = byId("hud-flow-label");
const toastEl = byId("hud-toast");
const countdownEl = byId("hud-countdown");
const veilEl = byId("hud-veil");
const titleScreen = byId("screen-title");
const pauseScreen = byId("screen-pause");
const titleMainEl = byId("title-main");
const titleSubEl = byId("title-sub");
const resultsScreen = byId("screen-results");
const titleBestEl = byId("title-best");
const resultMedalEl = byId("result-medal");
const resultTimeEl = byId("result-time");
const resultMetaEl = byId("result-meta");
const resultStarsLabelEl = byId("result-stars-label");
const hudPips: HTMLElement[] = [];
const resultPips: HTMLElement[] = [];
for (let i = 0; i < MAX_STARS; i += 1) {
    hudPips.push(byId(`pip-${i}`));
    resultPips.push(byId(`rpip-${i}`));
}
const trackButtons = new Map<string, HTMLElement>();
const trackDots = new Map<string, HTMLElement>();
const trackStyles = new Map<string, HTMLElement>();
for (const c of COURSES) {
    const btn = byId(`track-${c.id}`);
    trackButtons.set(c.id, btn);
    trackDots.set(c.id, byId(`dot-${c.id}`));
    trackStyles.set(c.id, byId(`style-${c.id}`));
    btn.addEventListener("click", () => {
        btn.blur();
        hudActions.onSelectCourse(c.id);
    });
}
const modeButtons = new Map<string, HTMLElement>();
for (const m of GAME_MODES) {
    const btn = byId(`mode-${m.id}`);
    modeButtons.set(m.id, btn);
    btn.addEventListener("click", () => {
        btn.blur();
        hudActions.onSelectMode(m.id);
    });
}
const mutButtons = new Map<string, HTMLElement>();
for (const mt of MUTATORS) {
    const btn = byId(`mut-${mt.id}`);
    mutButtons.set(mt.id, btn);
    btn.addEventListener("click", () => {
        btn.blur();
        hudActions.onToggleMutator(mt.id);
    });
}
const skinButtons = new Map<string, HTMLElement>();
for (const sk of MARBLE_SKINS) {
    const btn = byId(`skin-${sk.id}`);
    skinButtons.set(sk.id, btn);
    btn.addEventListener("click", () => {
        btn.blur();
        hudActions.onSelectSkin(sk.id);
    });
}
const trailButtons = new Map<string, HTMLElement>();
for (const tr of TRAIL_STYLES) {
    const btn = byId(`trail-${tr.id}`);
    trailButtons.set(tr.id, btn);
    btn.addEventListener("click", () => {
        btn.blur();
        hudActions.onSelectTrail(tr.id);
    });
}

function formatTime(t: number): string {
    const safe = Math.max(0, t);
    const minutes = Math.floor(safe / 60);
    const secs = safe - minutes * 60;
    const whole = Math.floor(secs);
    const centis = Math.floor((secs - whole) * 100);
    return `${minutes}:${String(whole).padStart(2, "0")}.${String(centis).padStart(2, "0")}`;
}

const btnStart = byId("btn-start");
btnStart.addEventListener("click", () => {
    btnStart.blur();
    hudActions.onStart();
});
const btnAgain = byId("btn-again");
btnAgain.addEventListener("click", () => {
    btnAgain.blur();
    hudActions.onRestart();
});
const btnNext = byId("btn-next");
btnNext.addEventListener("click", () => {
    btnNext.blur();
    hudActions.onNextCourse();
});
const btnTitle = byId("btn-title");
btnTitle.addEventListener("click", () => {
    btnTitle.blur();
    hudActions.onTitle();
});
const btnResume = byId("btn-resume");
btnResume.addEventListener("click", () => {
    btnResume.blur();
    hudActions.onResume();
});
const btnPauseRestart = byId("btn-pause-restart");
btnPauseRestart.addEventListener("click", () => {
    btnPauseRestart.blur();
    hudActions.onRestart();
});
const btnPauseTitle = byId("btn-pause-title");
btnPauseTitle.addEventListener("click", () => {
    btnPauseTitle.blur();
    hudActions.onTitle();
});
const btnMute = byId("btn-mute");
btnMute.addEventListener("click", () => {
    btnMute.blur();
    hudActions.onToggleMute();
});
const btnPace = byId("btn-pace");
btnPace.addEventListener("click", () => {
    btnPace.blur();
    hudActions.onCyclePace();
});
const btnReplay = byId("btn-replay");
btnReplay.addEventListener("click", () => {
    btnReplay.blur();
    hudActions.onReplay();
});
const btnExitReplay = byId("btn-exit-replay");
btnExitReplay.addEventListener("click", () => {
    btnExitReplay.blur();
    hudActions.onExitReplay();
});

let lastPhase = "";
let lastStars = -1;
let lastStarsTotal = -1;
let lastTimerText = "";
let lastBestText = "";
let lastSpeedText = "";
let lastBoost = false;
let lastProgressText = "";
let lastRivalText = "";
let lastRivalClass = "";
let lastFlowScore = -1;
let lastFlowCombo = -1;
let lastFlowSeq = -1;
let lastFlowVisible = false;

function refreshCourseHeader(): void {
    const c = currentCourse();
    const mode = hudActions.getActiveMode();
    const modeDef = GAME_MODES.find((m) => m.id === mode) ?? GAME_MODES[0]!;
    const dateKey = hudActions.getDailyDateKey();
    const streak = hudActions.getDailyStreak();
    titleMainEl.textContent = mode === "endless" ? "ENDLESS" : mode === "daily" ? `DAILY ${dateKey.slice(5)}` : c.title.toUpperCase();
    titleMainEl.style.textShadow = `0 0.35rem 0 ${c.mood.titleAccent}, 0 0.42rem 0.9rem rgba(6, 30, 70, 0.55)`;
    titleSubEl.textContent =
        mode === "classic"
            ? c.subtitle
            : mode === "daily"
              ? `${streak > 0 ? `${streak}d streak · ` : ""}${formatDailyCountdown()}`
              : modeDef.shortHint;
    for (const course of COURSES) {
        const btn = trackButtons.get(course.id);
        const dot = trackDots.get(course.id);
        if (btn !== undefined) {
            btn.className = mode !== "endless" && mode !== "daily" && course.id === c.id ? "track-pill active" : "track-pill";
        }
        if (dot !== undefined) {
            const medal = hudActions.getCourseMedal(course.id);
            dot.className = medal === "none" ? "track-dot" : `track-dot ${medal}`;
        }
        const st = trackStyles.get(course.id);
        if (st !== undefined) {
            const badge = mode !== "endless" && mode !== "daily" ? hudActions.getStyleBadge(course.id) : "";
            st.textContent = badge;
        }
    }
    for (const m of GAME_MODES) {
        const btn = modeButtons.get(m.id);
        if (btn !== undefined) {
            btn.className = m.id === mode ? "mode-pill active" : "mode-pill";
        }
    }
    for (const mt of MUTATORS) {
        const btn = mutButtons.get(mt.id);
        if (btn !== undefined) {
            btn.className = hudActions.hasMutator(mt.id) ? "mut-pill active" : "mut-pill";
        }
    }
    const idx = COURSES.findIndex((item) => item.id === c.id);
    const next = COURSES[(idx + 1) % COURSES.length]!;
    btnNext.textContent = idx === COURSES.length - 1 ? "First Course" : `Next: ${next.title}`;
}

export function refreshSkinSelection(): void {
    const current = getMarbleSkin();
    const curTrail = getActiveTrail();
    const stats = getProgressStats();
    for (const sk of MARBLE_SKINS) {
        const btn = skinButtons.get(sk.id);
        if (btn !== undefined) {
            const check = isSkinUnlocked(sk.id, stats);
            btn.className = `skin-swatch${sk.id === current ? " active" : ""}${check.unlocked ? "" : " locked"}`;
        }
    }
    for (const tr of TRAIL_STYLES) {
        const btn = trailButtons.get(tr.id);
        if (btn !== undefined) {
            const unlocked = isTrailUnlocked(tr.id, stats);
            btn.className = `trail-pill${tr.id === curTrail.id ? " active" : ""}${unlocked ? "" : " locked"}`;
        }
    }
}

function refreshTitleBest(): void {
    const mode = hudActions.getActiveMode();
    const stats = getProgressStats();
    const bestPart =
        mode === "endless"
            ? game.bestTime > 0
                ? `BEST ${Math.floor(game.bestTime)} M`
                : "BEST —"
            : game.bestTime > 0
              ? `BEST ${formatTime(game.bestTime)}`
              : "BEST —";
    const unrankedTag = hudActions.hasActiveMutators() ? " · UNRANKED" : "";
    titleBestEl.textContent = `${bestPart}${unrankedTag} · MEDALS ${stats.medals}/${COURSES.length} · TROPHIES ${getUnlockedCount()}/${ACHIEVEMENTS.length}`;
    refreshCourseHeader();
    refreshSkinSelection();
}

export function refreshTrackSelection(): void {
    lastStars = -1;
    lastBestText = "";
    refreshTitleBest();
}

export function refreshMute(): void {
    btnMute.textContent = game.muted ? "SOUND OFF" : "SOUND ON";
    btnMute.className = game.muted ? "mute-pill muted" : "mute-pill";
    const paceLabel = hudActions.getPaceLabel();
    btnPace.textContent = paceLabel;
    btnPace.className = paceLabel === "GHOST: OFF" ? "mute-pill muted" : "mute-pill";
}

export function showReplayOverlay(): void {
    resultsScreen.classList.remove("visible");
    replayOverlayEl.classList.add("visible");
}

export function hideReplayOverlay(): void {
    replayOverlayEl.classList.remove("visible");
    if (game.phase === "finished") {
        resultsScreen.classList.add("visible");
    }
}

export function showPause(): void {
    refreshMute();
    pauseScreen.classList.add("visible");
}

export function hidePause(): void {
    pauseScreen.classList.remove("visible");
}

export function showTitle(): void {
    refreshTitleBest();
    pauseScreen.classList.remove("visible");
    resultsScreen.classList.remove("visible");
    titleScreen.classList.add("visible");
}

export function hideScreens(): void {
    titleScreen.classList.remove("visible");
    pauseScreen.classList.remove("visible");
    resultsScreen.classList.remove("visible");
}

export function showCountdown(text: string): void {
    countdownEl.textContent = text;
    countdownEl.className = text === "GO!" ? "hud-countdown go" : "hud-countdown";
    countdownEl.animate(
        [
            { opacity: 0, transform: "scale(1.75)" },
            { opacity: 1, transform: "scale(1)", offset: 0.16 },
            { opacity: 1, transform: "scale(1)", offset: 0.72 },
            { opacity: 0, transform: "scale(0.84)" },
        ],
        { duration: 760, easing: "ease-out" },
    );
}

export function toast(text: string, kind: string): void {
    toastEl.textContent = text;
    toastEl.className = `hud-toast ${kind}`;
    toastEl.animate(
        [
            { opacity: 0, transform: "translateY(0.9rem) scale(0.92)" },
            { opacity: 1, transform: "translateY(0) scale(1)", offset: 0.14 },
            { opacity: 1, transform: "translateY(0) scale(1)", offset: 0.7 },
            { opacity: 0, transform: "translateY(-0.5rem) scale(0.98)" },
        ],
        { duration: 1600, easing: "ease-out" },
    );
}

export function toastSplit(label: string, deltaText: string, deltaClass: "ahead" | "behind"): void {
    toastEl.innerHTML = `${label}<span class="split-delta ${deltaClass}">${deltaText}</span>`;
    toastEl.className = "hud-toast good";
    toastEl.animate(
        [
            { opacity: 0, transform: "translateY(0.9rem) scale(0.92)" },
            { opacity: 1, transform: "translateY(0) scale(1)", offset: 0.14 },
            { opacity: 1, transform: "translateY(0) scale(1)", offset: 0.7 },
            { opacity: 0, transform: "translateY(-0.5rem) scale(0.98)" },
        ],
        { duration: 1750, easing: "ease-out" },
    );
}

export function clearToast(): void {
    toastEl.textContent = "";
    toastEl.style.opacity = "0";
}

export function flashVeil(): void {
    veilEl.animate([{ opacity: 0 }, { opacity: 1, offset: 0.22 }, { opacity: 0 }], { duration: 480, easing: "ease-out" });
}

export function showResults(): void {
    const mode = hudActions.getActiveMode();
    const isEndless = mode === "endless";
    const isDaily = mode === "daily";
    const flowSnap = hudActions.getFlow();
    const unranked = hudActions.hasActiveMutators();
    const styleSuffix = `${flowSnap.score > 0 ? ` · STYLE ${flowSnap.score}` : ""}${unranked ? " · UNRANKED" : ""}`;
    btnReplay.style.display = hudActions.hasReplay() ? "" : "none";
    replayOverlayEl.classList.remove("visible");
    const medal = game.medal;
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
            const gap = game.finalTime - game.bestTime;
            resultMetaEl.textContent = `BEST ${formatTime(game.bestTime)}  (+${gap.toFixed(2)}s)${styleSuffix}`;
            resultMetaEl.className = "result-meta";
        } else {
            resultMetaEl.textContent = `BEST —${styleSuffix}`;
            resultMetaEl.className = "result-meta";
        }
        btnNext.style.display = "none";
    } else {
        btnNext.style.display = "";
        if (medal === "platinum") {
            resultMedalEl.textContent = "PLATINUM MEDAL";
            resultMedalEl.className = "result-medal platinum";
        } else if (medal === "gold") {
            resultMedalEl.textContent = "GOLD MEDAL";
            resultMedalEl.className = "result-medal gold";
        } else if (medal === "silver") {
            resultMedalEl.textContent = "SILVER MEDAL";
            resultMedalEl.className = "result-medal silver";
        } else if (medal === "bronze") {
            resultMedalEl.textContent = "BRONZE MEDAL";
            resultMedalEl.className = "result-medal bronze";
        } else {
            resultMedalEl.textContent = "FINISHED";
            resultMedalEl.className = "result-medal";
        }
        resultTimeEl.textContent = formatTime(game.finalTime);
        if (game.newBest) {
            resultMetaEl.textContent = `NEW BEST TIME!${styleSuffix}`;
            resultMetaEl.className = "result-meta new";
        } else if (game.bestTime > 0) {
            const gap = game.finalTime - game.bestTime;
            resultMetaEl.textContent = `BEST ${formatTime(game.bestTime)}  (+${gap.toFixed(2)}s)${styleSuffix}`;
            resultMetaEl.className = "result-meta";
        } else {
            resultMetaEl.textContent = `BEST —${styleSuffix}`;
            resultMetaEl.className = "result-meta";
        }
    }
    resultStarsLabelEl.textContent = "STARS";
    const total = isEndless ? 0 : game.starsTotal;
    for (let i = 0; i < resultPips.length; i += 1) {
        const pip = resultPips[i];
        if (pip !== undefined) {
            pip.style.display = i < total ? "inline-block" : "none";
            pip.className = i < game.stars ? "pip big on" : "pip big";
        }
    }
    clearToast();
    refreshTitleBest();
    titleScreen.classList.remove("visible");
    resultsScreen.classList.add("visible");
}

/** Called every frame by the run loop. */
export function syncHud(dt: number): void {
    void dt;
    const isEndless = hudActions.getActiveMode() === "endless";
    if (game.phase !== lastPhase) {
        lastPhase = game.phase;
        root.className = `phase-${game.phase}`;
    }
    const shownTime = game.phase === "finished" ? game.finalTime : game.time;
    const timerText = isEndless ? `${Math.floor(shownTime)} M` : formatTime(shownTime);
    if (timerText !== lastTimerText) {
        lastTimerText = timerText;
        timeEl.textContent = timerText;
    }
    const bestText = isEndless
        ? game.bestTime > 0
            ? `${Math.floor(game.bestTime)} M`
            : "—"
        : game.bestTime > 0
          ? formatTime(game.bestTime)
          : "—";
    if (bestText !== lastBestText) {
        lastBestText = bestText;
        bestEl.textContent = bestText;
    }
    if (game.stars !== lastStars || game.starsTotal !== lastStarsTotal) {
        lastStars = game.stars;
        lastStarsTotal = game.starsTotal;
        for (let i = 0; i < hudPips.length; i += 1) {
            const pip = hudPips[i];
            if (pip !== undefined) {
                pip.style.display = i < game.starsTotal ? "inline-block" : "none";
                pip.className = i < game.stars ? "pip on" : "pip";
            }
        }
    }
    const speedText = game.speed.toFixed(1);
    if (speedText !== lastSpeedText) {
        lastSpeedText = speedText;
        speedValueEl.textContent = speedText;
        const pct = `${Math.min(100, (game.speed / 15) * 100).toFixed(1)}%`;
        speedFillEl.style.width = pct;
    }
    if (game.boosting !== lastBoost) {
        lastBoost = game.boosting;
        speedEl.className = game.boosting ? "hud-speed boost" : "hud-speed";
    }
    const progressText = `${(game.progress * 100).toFixed(1)}%`;
    if (progressText !== lastProgressText) {
        lastProgressText = progressText;
        progressFillEl.style.width = progressText;
    }
    const rv = hudActions.getRivalProgress();
    const rivalCls = rv.progress >= 0 && game.phase === "running" ? `hud-progress-rival visible ${rv.kind}` : "hud-progress-rival";
    if (rivalCls !== lastRivalClass) {
        lastRivalClass = rivalCls;
        progressRivalEl.className = rivalCls;
    }
    if (rv.progress >= 0 && game.phase === "running") {
        const rvPct = `${Math.max(0, Math.min(100, rv.progress * 100)).toFixed(1)}%`;
        if (rvPct !== lastRivalText) {
            lastRivalText = rvPct;
            progressRivalEl.style.left = rvPct;
        }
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
            flowLabelEl.animate([{ opacity: 1, transform: "scale(1.12)" }, { opacity: 0.72, transform: "scale(1)" }], {
                duration: 240,
                easing: "ease-out",
            });
        }
        flowFillEl.style.width = `${Math.max(0, Math.min(100, fl.gauge * 100)).toFixed(1)}%`;
    }
}

export function refreshMorphBadge(form: MorphForm): void {
    const prof = getMorphProfile(form);
    morphOrbEl.style.background = prof.swatch;
    morphLabelEl.textContent = prof.label;
}

refreshMorphBadge("glass");
showTitle();
