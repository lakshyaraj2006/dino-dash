import { readStorage, removeStorage, writeStorage } from "./game/storage.js";
import { loadBestScores } from "./game/best-scores.js";

// The launch page owns the iframe lifecycle; the game receives settings by message.
const levels = [...document.querySelectorAll(".level-card")];
const averageScore = document.querySelector("#average-score strong");
const launchScreen = document.querySelector("#launch-screen");
const gameScreen = document.querySelector("#game-screen");
const gameLoading = document.querySelector("#game-loading");
const startButton = document.querySelector("#start-game");
const exitButton = document.querySelector("#exit-game");
const themeToggle = document.querySelector("#theme-toggle");
const creditsDialog = document.querySelector("#credits-dialog");
const easterEggTrigger = document.querySelector("#easter-egg-trigger");

const THEMES = ["auto", "light", "dark"];
let gameFrame = null;
let gameFrameReady = false;
let startWhenReady = false;
let frameLoadTimer = 0;
let logoTapCount = 0;
let logoTapTimer = 0;
let selectedLevel = readStorage("dino-dash-level") || "medium";
let selectedTheme = readStorage("dino-dash-theme") || "auto";

if (!levels.some((level) => level.dataset.level === selectedLevel)) {
  selectedLevel = "medium";
}
if (!THEMES.includes(selectedTheme)) {
  selectedTheme = "auto";
}

/** Apply and persist the selected theme ("auto" | "light" | "dark"), syncing any open iframe.
 * @param {"auto"|"light"|"dark"} theme
 */
function applyTheme(theme) {
  selectedTheme = THEMES.includes(theme) ? theme : "auto";
  writeStorage("dino-dash-theme", selectedTheme);
  if (selectedTheme === "auto") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", selectedTheme);
  }
  if (themeToggle) {
    const label = selectedTheme.toUpperCase();
    themeToggle.textContent = `THEME: ${label}`;
    themeToggle.setAttribute("aria-label", `Theme: ${selectedTheme}. Click to switch.`);
  }
  if (gameFrameReady && gameFrame?.contentWindow) {
    const targetOrigin = location.origin === "null" ? "*" : location.origin;
    gameFrame.contentWindow.postMessage(
      { type: "dino-dash:set-theme", theme: selectedTheme },
      targetOrigin,
    );
  }
}

/** Save and reflect the selected level in the accessible radio-card group.
 * @param {"easy"|"medium"|"hard"} level
 */
function selectLevel(level) {
  selectedLevel = level;
  writeStorage("dino-dash-level", level);
  levels.forEach((button) => {
    const selected = button.dataset.level === level;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-checked", String(selected));
  });
}

/** Reflect saved per-difficulty bests and their average on the chooser.
 * @param {{easy:number, medium:number, hard:number, avg:number}} [scores]
 */
function updateBestScoreSummary(scores = loadBestScores()) {
  for (const card of levels) {
    const level = card.dataset.level;
    const badge = card.querySelector("[data-best-badge]");
    const score = scores[level] ?? 0;
    badge.hidden = score <= 0;
    badge.querySelector("b").textContent = String(score).padStart(5, "0");
  }
  averageScore.textContent = String(scores.avg).padStart(5, "0");
}

/** Create the game only after the user chooses to enter the play screen. */
function createGameFrame() {
  if (gameFrame) return;
  gameFrame = document.createElement("iframe");
  gameFrame.id = "game-frame";
  gameFrame.title = "Dino Dash game";
  gameFrame.allow = "autoplay";
  gameFrame.loading = "eager";
  gameFrame.tabIndex = 0;
  frameLoadTimer = window.setTimeout(() => {
    showFrameError(
      "The game is taking longer than expected to load. Refresh the page and try again.",
    );
  }, 15000);
  gameScreen.append(gameFrame);
  gameFrame.src = "game.html";
}

/** Send settings to the iframe once its game component announces readiness.
 * @param {boolean} [start]
 */
function sendDifficulty(start = false) {
  if (!gameFrameReady || !gameFrame?.contentWindow) {
    startWhenReady ||= start;
    return;
  }
  const targetOrigin = location.origin === "null" ? "*" : location.origin;
  gameFrame.contentWindow.postMessage(
    {
      type: "dino-dash:set-difficulty",
      difficulty: selectedLevel,
      theme: selectedTheme,
      start,
    },
    targetOrigin,
  );
}

window.addEventListener("message", (event) => {
  if (event.source !== gameFrame?.contentWindow) return;
  if (event.data?.type === "dino-dash:error") {
    showFrameError(event.data.message);
    return;
  }
  if (event.data?.type === "dino-dash:ready") {
    clearTimeout(frameLoadTimer);
    gameFrameReady = true;
    gameFrame.classList.add("is-ready");
    gameLoading.hidden = true;
    const start = startWhenReady;
    startWhenReady = false;
    sendDifficulty(start);
    if (!gameScreen.hidden) gameFrame.focus({ preventScroll: true });
  }
});

// High scores are written inside the same-origin iframe; refresh the chooser when they change.
window.addEventListener("storage", (event) => {
  if (event.key === "dino-dash-best") updateBestScoreSummary();
});

/** Replace the loading indicator with a readable iframe failure message.
 * @param {string} message
 */
function showFrameError(message) {
  clearTimeout(frameLoadTimer);
  gameLoading.querySelector(".loading-spinner").hidden = true;
  gameLoading.querySelector(".loading-message").textContent = message;
  gameLoading.classList.add("has-error");
}

/** Swap the chooser for the lazily created game screen.
 * @param {boolean} [startImmediately]
 */
function showGame(startImmediately = false) {
  launchScreen.hidden = true;
  gameScreen.hidden = false;
  createGameFrame();
  sendDifficulty(startImmediately);
  gameFrame.focus({ preventScroll: true });
}

/** Tell the child to clear its level, destroy it, and return to the chooser. */
function exitGame() {
  if (gameFrame?.contentWindow) {
    const targetOrigin = location.origin === "null" ? "*" : location.origin;
    gameFrame.contentWindow.postMessage(
      { type: "dino-dash:clear-difficulty" },
      targetOrigin,
    );
  }
  clearTimeout(frameLoadTimer);
  gameFrame?.remove();
  gameFrame = null;
  gameFrameReady = false;
  startWhenReady = false;
  gameLoading.hidden = false;
  gameLoading.classList.remove("has-error");
  gameLoading.querySelector(".loading-spinner").hidden = false;
  gameLoading.querySelector(".loading-message").textContent =
    "Loading your game…";
  gameScreen.hidden = true;
  launchScreen.hidden = false;
  removeStorage("dino-dash-level");
  updateBestScoreSummary();
}

levels.forEach((button) =>
  button.addEventListener("click", () => selectLevel(button.dataset.level)),
);
startButton.addEventListener("click", () => showGame());
exitButton.addEventListener("click", exitGame);
themeToggle?.addEventListener("click", () => {
  const next = THEMES[(THEMES.indexOf(selectedTheme) + 1) % THEMES.length];
  applyTheme(next);
});

easterEggTrigger.addEventListener("click", () => {
  logoTapCount += 1;
  clearTimeout(logoTapTimer);
  if (logoTapCount === 5) {
    logoTapCount = 0;
    creditsDialog.showModal();
    return;
  }
  logoTapTimer = window.setTimeout(() => {
    logoTapCount = 0;
  }, 1500);
});
document
  .querySelector(".credits-close")
  .addEventListener("click", () => creditsDialog.close());
creditsDialog.addEventListener("click", (event) => {
  if (event.target === creditsDialog) creditsDialog.close();
});
window.addEventListener("keydown", (event) => {
  if (!launchScreen.hidden && !creditsDialog.open) {
    if (event.code === "Digit1") selectLevel("easy");
    else if (event.code === "Digit2") selectLevel("medium");
    else if (event.code === "Digit3") selectLevel("hard");
    else if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
      const idx = levels.findIndex((l) => l.dataset.level === selectedLevel);
      const nextIdx =
        event.code === "ArrowRight"
          ? (idx + 1) % levels.length
          : (idx - 1 + levels.length) % levels.length;
      selectLevel(levels[nextIdx].dataset.level);
    }
  }
  if (event.code !== "Space" || event.repeat) return;
  if (event.target.closest?.("button, a, input, select, textarea")) return;
  if (launchScreen.hidden) {
    if (gameScreen.hidden || document.activeElement === gameFrame) return;
    event.preventDefault();
    sendDifficulty(true);
    gameFrame?.focus({ preventScroll: true });
    return;
  }
  event.preventDefault();
  showGame(true);
});

applyTheme(selectedTheme);
selectLevel(selectedLevel);
updateBestScoreSummary();
