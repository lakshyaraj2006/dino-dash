const levels = [...document.querySelectorAll(".level-card")];
const launchScreen = document.querySelector("#launch-screen");
const gameScreen = document.querySelector("#game-screen");
const startButton = document.querySelector("#start-game");
const creditsDialog = document.querySelector("#credits-dialog");
let gameFrame = null;
let gameFrameReady = false;
let startWhenReady = false;
let selectedLevel = localStorage.getItem("dino-dash-level") || "medium";

if (!levels.some((level) => level.dataset.level === selectedLevel)) {
  selectedLevel = "medium";
}

function selectLevel(level) {
  selectedLevel = level;
  localStorage.setItem("dino-dash-level", level);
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
  gameFrame.addEventListener("load", () => {
    gameFrameReady = true;
    const start = startWhenReady;
    startWhenReady = false;
    sendDifficulty(start);
    if (!gameScreen.hidden) gameFrame.focus({ preventScroll: true });
  });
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
document.querySelector("#open-credits").addEventListener("click", () => creditsDialog.showModal());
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
