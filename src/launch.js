import { readStorage, writeStorage } from "./game/storage.js";

const levels = [...document.querySelectorAll(".level-card")];
const launchScreen = document.querySelector("#launch-screen");
const gameScreen = document.querySelector("#game-screen");
const gameLoading = document.querySelector("#game-loading");
const startButton = document.querySelector("#start-game");
const creditsDialog = document.querySelector("#credits-dialog");
const easterEggTrigger = document.querySelector("#easter-egg-trigger");
let gameFrame = null;
let gameFrameReady = false;
let startWhenReady = false;
let frameLoadTimer = 0;
let logoTapCount = 0;
let logoTapTimer = 0;
let selectedLevel = readStorage("dino-dash-level") || "medium";

if (!levels.some((level) => level.dataset.level === selectedLevel)) {
  selectedLevel = "medium";
}

function selectLevel(level) {
  selectedLevel = level;
  writeStorage("dino-dash-level", level);
  levels.forEach((button) => {
    const selected = button.dataset.level === level;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-checked", String(selected));
  });
}

function createGameFrame() {
  if (gameFrame) return;
  gameFrame = document.createElement("iframe");
  gameFrame.id = "game-frame";
  gameFrame.title = "Dino Dash game";
  gameFrame.allow = "autoplay";
  gameFrame.loading = "eager";
  gameFrame.tabIndex = 0;
  frameLoadTimer = window.setTimeout(() => {
    showFrameError("The game is taking longer than expected to load. Refresh the page and try again.");
  }, 15000);
  gameScreen.append(gameFrame);
  gameFrame.src = "game.html";
}

function sendDifficulty(start = false) {
  if (!gameFrameReady || !gameFrame?.contentWindow) {
    startWhenReady ||= start;
    return;
  }
  const targetOrigin = location.origin === "null" ? "*" : location.origin;
  gameFrame.contentWindow.postMessage(
    { type: "dino-dash:set-difficulty", difficulty: selectedLevel, start },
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

function showFrameError(message) {
  clearTimeout(frameLoadTimer);
  gameLoading.querySelector(".loading-spinner").hidden = true;
  gameLoading.querySelector(".loading-message").textContent = message;
  gameLoading.classList.add("has-error");
}

function showGame(startImmediately = false) {
  launchScreen.hidden = true;
  gameScreen.hidden = false;
  createGameFrame();
  sendDifficulty(startImmediately);
  gameFrame.focus({ preventScroll: true });
}

levels.forEach((button) =>
  button.addEventListener("click", () => selectLevel(button.dataset.level)),
);
startButton.addEventListener("click", () => showGame());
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
document.querySelector(".credits-close").addEventListener("click", () => creditsDialog.close());
creditsDialog.addEventListener("click", (event) => {
  if (event.target === creditsDialog) creditsDialog.close();
});
window.addEventListener("keydown", (event) => {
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

selectLevel(selectedLevel);

