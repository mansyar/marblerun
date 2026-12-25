import "./hud.css";
import { game, MedalKind } from "../game/state";
import { COURSES, currentCourse } from "../track/course";
import { getMarbleSkin, MARBLE_SKINS } from "../game/marble";
import { getMorphProfile, MorphForm } from "../game/morph";

export const hudActions: {
    onStart: () => void;
    onRestart: () => void;
    onTitle: () => void;
    onResume: () => void;
    onToggleMute: () => void;
    onSelectCourse: (id: string) => void;
    onNextCourse: () => void;
    onSelectSkin: (id: string) => void;
    getCourseMedal: (id: string) => MedalKind;
} = {
    onStart: () => {},
    onRestart: () => {},
    onTitle: () => {},
    onResume: () => {},
    onToggleMute: () => {},
    onSelectCourse: () => {},
    onNextCourse: () => {},
    onSelectSkin: () => {},
    getCourseMedal: () => "none",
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
            `<button class="track-pill" data-course="${c.id}" id="track-${c.id}"><span class="track-dot" id="dot-${c.id}"></span>${c.title}</button>`,
    ).join("");

const skinSwatchesMarkup = (): string =>
    MARBLE_SKINS.map(
        (sk) =>
            `<button class="skin-swatch" id="skin-${sk.id}" title="${sk.name}" style="background: ${sk.swatch};"></button>`,
    ).join("");

root.innerHTML = `
    <div class="hud-progress"><div class="hud-progress-fill" id="hud-progress-fill"></div></div>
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
        <div class="title-kicker">MARBLE RUN</div>
        <h1 class="title-main" id="title-main">SKYRAIL</h1>
        <div class="title-sub" id="title-sub">One marble. One sky. One perfect line.</div>
        <div class="track-select" id="track-select">${courseButtonsMarkup()}</div>
        <div class="skin-select" id="skin-select">${skinSwatchesMarkup()}</div>
        <button class="btn btn-primary" id="btn-start">Start Run</button>
        <div class="title-meta" id="title-best">NO BEST TIME YET</div>
        <div class="title-hint">WASD / STICK — ROLL &nbsp;·&nbsp; SPACE — JUMP &nbsp;·&nbsp; R — RESET TO CHECKPOINT</div>
    </div>
    <div class="screen" id="screen-pause">
        <div class="pause-title">PAUSED</div>
        <div class="result-buttons">
            <button class="btn btn-primary" id="btn-resume">Resume</button>
            <button class="btn btn-ghost" id="btn-pause-restart">Restart</button>
            <button class="btn btn-ghost" id="btn-pause-title">Title</button>
        </div>
        <button class="mute-pill" id="btn-mute">SOUND ON</button>
    </div>
    <div class="screen" id="screen-results">
        <div class="result-medal" id="result-medal">FINISHED</div>
        <div class="result-time" id="result-time">0:00.00</div>
        <div class="result-meta" id="result-meta">BEST —</div>
        <div class="result-stars-label" id="result-stars-label">STARS</div>
        <div class="result-stars" id="result-stars">${pipMarkup("rpip-", "big")}</div>
        <div class="result-buttons">
            <button class="btn btn-primary" id="btn-again">Race Again</button>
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
for (const c of COURSES) {
    const btn = byId(`track-${c.id}`);
    trackButtons.set(c.id, btn);
    trackDots.set(c.id, byId(`dot-${c.id}`));
    btn.addEventListener("click", () => {
        btn.blur();
        hudActions.onSelectCourse(c.id);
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

let lastPhase = "";
let lastStars = -1;
let lastStarsTotal = -1;
let lastTimerText = "";
let lastBestText = "";
let lastSpeedText = "";
let lastBoost = false;
let lastProgressText = "";

function refreshCourseHeader(): void {
    const c = currentCourse();
    titleMainEl.textContent = c.title.toUpperCase();
    titleMainEl.style.textShadow = `0 0.35rem 0 ${c.mood.titleAccent}, 0 0.42rem 0.9rem rgba(6, 30, 70, 0.55)`;
    titleSubEl.textContent = c.subtitle;
    for (const course of COURSES) {
        const btn = trackButtons.get(course.id);
        const dot = trackDots.get(course.id);
        if (btn !== undefined) {
            btn.className = course.id === c.id ? "track-pill active" : "track-pill";
        }
        if (dot !== undefined) {
            const medal = hudActions.getCourseMedal(course.id);
            dot.className = medal === "none" ? "track-dot" : `track-dot ${medal}`;
        }
    }
    const idx = COURSES.findIndex((item) => item.id === c.id);
    const next = COURSES[(idx + 1) % COURSES.length]!;
    btnNext.textContent = idx === COURSES.length - 1 ? "First Course" : `Next: ${next.title}`;
}

export function refreshSkinSelection(): void {
    const current = getMarbleSkin();
    for (const sk of MARBLE_SKINS) {
        const btn = skinButtons.get(sk.id);
        if (btn !== undefined) {
            btn.className = sk.id === current ? "skin-swatch active" : "skin-swatch";
        }
    }
}

function refreshTitleBest(): void {
    titleBestEl.textContent = game.bestTime > 0 ? `BEST TIME  ${formatTime(game.bestTime)}` : "NO BEST TIME YET";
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
    const medal = game.medal;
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
        resultMetaEl.textContent = "NEW BEST TIME!";
        resultMetaEl.className = "result-meta new";
    } else if (game.bestTime > 0) {
        const gap = game.finalTime - game.bestTime;
        resultMetaEl.textContent = `BEST ${formatTime(game.bestTime)}  (+${gap.toFixed(2)}s)`;
        resultMetaEl.className = "result-meta";
    } else {
        resultMetaEl.textContent = "BEST —";
        resultMetaEl.className = "result-meta";
    }
    resultStarsLabelEl.textContent = "STARS";
    const total = currentCourse().stars.length;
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
    if (game.phase !== lastPhase) {
        lastPhase = game.phase;
        root.className = `phase-${game.phase}`;
    }
    const shownTime = game.phase === "finished" ? game.finalTime : game.time;
    const timerText = formatTime(shownTime);
    if (timerText !== lastTimerText) {
        lastTimerText = timerText;
        timeEl.textContent = timerText;
    }
    const bestText = game.bestTime > 0 ? formatTime(game.bestTime) : "—";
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
}

export function refreshMorphBadge(form: MorphForm): void {
    const prof = getMorphProfile(form);
    morphOrbEl.style.background = prof.swatch;
    morphLabelEl.textContent = prof.label;
}

refreshMorphBadge("glass");
showTitle();
