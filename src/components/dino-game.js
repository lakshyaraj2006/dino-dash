import { DinoRunner } from "../game/dino-runner.js";
import { AudioManager } from "../game/audio-manager.js";
import { canUseStorage, removeStorage } from "../game/storage.js";

/** Bridges browser events and iframe messages to the runner and its UI. */
class DinoGame extends HTMLElement {
  /** Build the component's isolated game interface and bind stable handlers. */
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    const stylesheet = new URL("./dino-game.css", import.meta.url).href;
    this.shadowRoot.innerHTML = `
      <link rel="stylesheet" href="${stylesheet}">
      <section class="frame" aria-label="Dino Dash game">
        <div class="bar"><div class="status"><span class="status-dot"></span><span class="status-text">READY WHEN YOU ARE</span></div><div class="scores"><span>HI <button class="score best" type="button" title="Click twice within 3 seconds to reset your high score" aria-label="High score. Click twice within 3 seconds to reset it.">00000</button></span><span>SCORE <b class="score current">00000</b></span></div></div>
        <div class="stage"><canvas aria-label="A dinosaur runs across a desert landscape with cacti and flying birds" role="img"></canvas><div class="overlay"><h2>Ready, little dino?</h2><p>There's a whole horizon out there.</p><p class="start-hint">PRESS SPACE OR TAP TO START</p></div><div class="fireworks" aria-hidden="true"></div><div class="new-record-banner" aria-live="polite" hidden>CONGRATULATIONS!!<br>NEW HIGH SCORE</div><div class="touch" aria-hidden="true"></div></div>
        <div class="actions"><div class="controls"><span class="control"><kbd>SPACE</kbd><span>jump</span></span><span class="control"><kbd>↑</kbd><span>jump</span></span><span class="control"><kbd>↓</kbd><span>duck</span></span></div><div class="actions-right"><p class="runtime-note" role="status" hidden></p><button class="run-button" type="button">Let's run&nbsp; ↗</button></div></div>
      </section>`;
    this.onKey = this.onKey.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onMessage = this.onMessage.bind(this);
    this.onColorSchemeChange = this.onColorSchemeChange.bind(this);
    this.onVisibilityChange = this.onVisibilityChange.bind(this);
    this.onResize = this.onResize.bind(this);
    this.bestResetArmed = false;
  }

  /** Create game services and register page, keyboard, and pointer listeners. */
  connectedCallback() {
    if (window.parent === window) {
      throw new Error(
        "No difficulty level was selected. Open index.html and choose Easy, Medium, or Hard before playing.",
      );
    }

    this.canvas = this.shadowRoot.querySelector("canvas");
    this.audio = new AudioManager();
    this.storageAvailable = canUseStorage();
    this.runner = new DinoRunner(this.canvas, (state) => this.update(state));
    if (!this.runner.available) {
      this.shadowRoot.querySelector(".frame").hidden = true;
      window.parent.postMessage(
        {
          type: "dino-dash:error",
          message: "This browser could not create a 2D canvas for the game. Try a current browser with canvas support.",
        },
        "*",
      );
      return;
    }
    const runtimeNote = this.shadowRoot.querySelector(".runtime-note");
    this.runtimeNote = runtimeNote;
    this.audio.onUnavailable = () => this.showAudioWarning();
    if (!this.storageAvailable) {
      runtimeNote.textContent = "High scores may not be saved in this browser.";
      runtimeNote.hidden = false;
    }
    if (!this.audio.available) {
      this.showAudioWarning();
    }
    window.addEventListener("message", this.onMessage);
    this.colorScheme = window.matchMedia?.("(prefers-color-scheme: dark)");
    this.prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };
    this.colorScheme?.addEventListener("change", this.onColorSchemeChange);
    this.shadowRoot
      .querySelector(".run-button")
      .addEventListener("click", () => {
        this.audio.unlock();
        if (this.runner.mode === "paused") this.runner.resume();
        else this.runner.start();
      });
    this.shadowRoot.querySelector(".best").addEventListener("click", () => {
      this.handleBestScoreClick();
    });
    this.shadowRoot
      .querySelector(".touch")
      .addEventListener("pointerdown", (event) => {
        event.preventDefault();
        this.handleJump();
      });
    this.canvas.addEventListener("pointerdown", () => this.handleJump());
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKeyUp);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    if ("ResizeObserver" in window) {
      this.resizeObserver = new ResizeObserver(this.onResize);
      this.resizeObserver.observe(this.canvas.parentElement);
    } else {
      window.addEventListener("resize", this.onResize);
    }
    this.runner.resize();
    this.runner.draw();
    window.parent.postMessage({ type: "dino-dash:ready" }, "*");
  }

  /** Remove listeners and stop animations/audio when the element is detached. */
  disconnectedCallback() {
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKeyUp);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    window.removeEventListener("message", this.onMessage);
    this.colorScheme?.removeEventListener("change", this.onColorSchemeChange);
    window.removeEventListener("resize", this.onResize);
    this.resizeObserver?.disconnect();
    clearTimeout(this.milestoneTimer);
    clearTimeout(this.celebrationTimer);
    clearTimeout(this.fireworksTimer);
    clearTimeout(this.bestResetTimer);
    clearTimeout(this.bestResetFeedbackTimer);
    this.runner?.destroy();
    this.audio?.destroy();
  }

  onColorSchemeChange() {
    this.runner?.draw();
  }

  onResize() {
    this.runner?.resize();
  }

  /** Pause the simulation when its document is backgrounded. */
  onVisibilityChange() {
    if (document.hidden) this.runner?.pause();
  }

  /** Surface a compact notice if audio or browser storage is unavailable. */
  showAudioWarning() {
    if (!this.runtimeNote) return;
    const storageWarning = this.storageAvailable
      ? ""
      : "High scores may not be saved. ";
    this.runtimeNote.textContent = `${storageWarning}Some sounds may be unavailable; you can still play.`;
    this.runtimeNote.hidden = false;
  }

  /** Accept only configuration messages from the embedding parent.
   * @param {MessageEvent} event
   */
  onMessage(event) {
    const { type, difficulty, start } = event.data || {};
    if (event.source !== window.parent) return;
    if (type === "dino-dash:clear-difficulty") {
      removeStorage("dino-dash-level");
      return;
    }
    if (type !== "dino-dash:set-difficulty") return;
    if (["easy", "medium", "hard"].includes(difficulty)) {
      this.runner.setDifficulty(difficulty);
    }
    if (start) {
      this.audio.unlock();
      this.runner.start();
    }
  }

  /** Unlock audio and jump, playing the cue only when a jump succeeds. */
  handleJump() {
    this.audio.unlock();
    if (this.runner.jump()) this.audio.play("jump");
  }

  /** Handle game controls while ignoring unrelated or repeated key presses.
   * @param {KeyboardEvent} event
   */
  onKey(event) {
    if (!["Space", "ArrowUp", "ArrowDown", "KeyW", "KeyR"].includes(event.code))
      return;
    if (event.repeat && event.code !== "ArrowDown") return;
    if (event.code === "KeyR") {
      event.preventDefault();
      this.audio.unlock();
      this.runner.restart();
      return;
    }
    if (this.runner.mode === "paused") {
      if (event.code !== "ArrowDown") {
        event.preventDefault();
        this.audio.unlock();
        this.runner.resume();
      }
      return;
    }
    event.preventDefault();
    if (event.code === "ArrowDown") {
      this.audio.unlock();
      if (!this.runner.dino.ducking) this.audio.play("duck");
      this.runner.duck(true);
    } else {
      this.handleJump();
    }
  }

  onKeyUp(event) {
    if (event.code === "ArrowDown") this.runner?.duck(false);
  }

  /** Render score/status changes and trigger milestone or record feedback.
   * @param {{mode:string, score:number, best:number, difficulty:string, milestone:number, newHighScore:boolean}} state
   */
  update(state) {
    if (state.mode === "ready") {
      this.lastChime = 0;
      clearTimeout(this.milestoneTimer);
      this.shadowRoot.querySelector(".current").classList.remove("milestone");
    }
    if (state.mode === "over" && this.lastMode !== "over")
      this.audio.play("crash");
    if (
      state.mode === "over" &&
      state.newHighScore &&
      this.lastCelebratedScore !== state.score
    ) {
      this.lastCelebratedScore = state.score;
      this.showNewHighScore();
    }
    if (state.mode === "running" && this.lastMode !== "running")
      this.audio.startMusic();
    if (state.mode === "paused" && this.lastMode === "running")
      this.audio.pauseMusic();
    if (
      state.mode !== "running" &&
      state.mode !== "paused" &&
      this.lastMode === "running"
    )
      this.audio.stopMusic();
    if (
      state.mode === "running" &&
      state.milestone > 0 &&
      state.milestone !== this.lastChime
    ) {
      this.lastChime = state.milestone;
      const score = this.shadowRoot.querySelector(".current");
      score.classList.remove("milestone");
      void score.offsetWidth;
      score.classList.add("milestone");
      clearTimeout(this.milestoneTimer);
      this.milestoneTimer = window.setTimeout(
        () => score.classList.remove("milestone"),
        900,
      );
      this.audio.play("score");
    }
    this.lastMode = state.mode;
    this.shadowRoot.querySelector(".current").textContent = String(
      state.score,
    ).padStart(5, "0");
    const bestButton = this.shadowRoot.querySelector(".best");
    bestButton.textContent = String(state.best).padStart(5, "0");
    bestButton.disabled = state.best === 0;
    if (bestButton.disabled) {
      bestButton.title = "No high score to reset";
      bestButton.setAttribute("aria-label", "High score is zero.");
      bestButton.classList.remove("clicked-blink");
      this.bestResetArmed = false;
      clearTimeout(this.bestResetTimer);
    } else {
      bestButton.title = "Click twice within 3 seconds to reset your high score";
      bestButton.setAttribute(
        "aria-label",
        "High score. Click twice within 3 seconds to reset it.",
      );
    }
    this.shadowRoot.querySelector(".status-text").textContent =
      state.mode === "running"
        ? "OUT THERE RUNNING"
        : state.mode === "paused"
          ? "RUN PAUSED"
        : state.mode === "over"
          ? "A LITTLE OUT OF BREATH"
          : "READY WHEN YOU ARE";
    this.shadowRoot
      .querySelector(".status-dot")
      .classList.toggle("running", state.mode === "running");
    const overlay = this.shadowRoot.querySelector(".overlay");
    if (state.mode === "running") {
      overlay.classList.add("hidden");
    } else {
      overlay.classList.remove("hidden");
      overlay.querySelector("h2").textContent =
        state.mode === "paused"
          ? "Run paused. Catch your breath."
          : state.mode === "over"
            ? "Well, that was a good run."
            : "Ready, little dino?";
      overlay.querySelector("p:not(.start-hint)").textContent =
        state.mode === "paused"
          ? "Your run will pick up right where you left it."
          : state.mode === "over"
            ? `You made it ${String(state.score).padStart(5, "0")} points. Fancy another go?`
            : "There's a whole horizon out there.";
      overlay.querySelector(".start-hint").textContent =
        state.mode === "paused"
          ? "PRESS SPACE OR SELECT RESUME"
          : state.mode === "over"
            ? "PRESS SPACE OR TAP TO TRY AGAIN"
            : "PRESS SPACE OR TAP TO START";
    }
    const button = this.shadowRoot.querySelector(".run-button");
    button.textContent =
      state.mode === "paused"
        ? "Resume run  ↗"
        : state.mode === "over"
          ? "Run it back  ↗"
          : state.mode === "running"
            ? "You're on a roll"
            : "Let's run  ↗";
    button.disabled = state.mode === "running";
  }

  showNewHighScore() {
    this.audio.play("wohoo");
    this.audio.play("fireworks");
    const banner = this.shadowRoot.querySelector(".new-record-banner");
    banner.hidden = false;
    banner.classList.remove("show");
    void banner.offsetWidth;
    banner.classList.add("show");
    if (!this.prefersReducedMotion.matches) this.launchFireworks();
    clearTimeout(this.celebrationTimer);
    this.celebrationTimer = window.setTimeout(() => {
      banner.classList.remove("show");
      banner.hidden = true;
    }, 3400);
  }

  launchFireworks() {
    const layer = this.shadowRoot.querySelector(".fireworks");
    const colors = ["#f2bd55", "#e98572", "#78a976", "#8aa8d4", "#c590c7"];
    layer.replaceChildren();
    for (let burst = 0; burst < 3; burst += 1) {
      const originX = 22 + Math.random() * 56;
      const originY = 20 + Math.random() * 42;
      for (let spark = 0; spark < 24; spark += 1) {
        const angle = (Math.PI * 2 * spark) / 24 + Math.random() * 0.16;
        const distance = 28 + Math.random() * 62;
        const particle = document.createElement("i");
        particle.className = "firework-spark";
        particle.style.left = `${originX}%`;
        particle.style.top = `${originY}%`;
        particle.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
        particle.style.setProperty("--dy", `${Math.sin(angle) * distance}px`);
        particle.style.setProperty(
          "--spark-color",
          colors[(spark + burst) % colors.length],
        );
        particle.style.setProperty(
          "--delay",
          `${burst * 0.18 + Math.random() * 0.12}s`,
        );
        layer.append(particle);
      }
    }
    clearTimeout(this.fireworksTimer);
    this.fireworksTimer = window.setTimeout(
      () => layer.replaceChildren(),
      1900,
    );
  }

  handleBestScoreClick() {
    const bestButton = this.shadowRoot.querySelector(".best");
    if (bestButton.disabled || this.runner.best === 0) return;
    bestButton.classList.remove("clicked-blink");
    void bestButton.offsetWidth;
    bestButton.classList.add("clicked-blink");
    if (this.bestResetArmed) {
      clearTimeout(this.bestResetTimer);
      this.bestResetArmed = false;
      this.runner.resetBest();
      bestButton.title = "High score reset. Click twice to reset it again.";
      bestButton.setAttribute("aria-label", "High score reset to zero.");
      clearTimeout(this.bestResetFeedbackTimer);
      this.bestResetFeedbackTimer = window.setTimeout(() => {
        bestButton.title =
          "Click twice within 3 seconds to reset your high score";
        bestButton.setAttribute(
          "aria-label",
          "High score. Click twice within 3 seconds to reset it.",
        );
      }, 1800);
      return;
    }
    this.bestResetArmed = true;
    bestButton.title = "Click again within 3 seconds to reset your high score";
    bestButton.setAttribute(
      "aria-label",
      "High score selected. Click again within 3 seconds to reset it.",
    );
    clearTimeout(this.bestResetTimer);
    this.bestResetTimer = window.setTimeout(() => {
      this.bestResetArmed = false;
      bestButton.title =
        "Click twice within 3 seconds to reset your high score";
      bestButton.setAttribute(
        "aria-label",
        "High score. Click twice within 3 seconds to reset it.",
      );
    }, 3000);
  }
}

customElements.define("dino-game", DinoGame);
