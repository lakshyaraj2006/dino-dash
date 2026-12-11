import { readStorage, writeStorage } from "./storage.js";
import { loadBestScores, saveBestScores } from "./best-scores.js";

const PALETTES = {
  light: {
    ink: "#354332",
    green: "#678356",
    accent: "#7f9b6d",
    ground: "#cbd1c3",
    sky: "#f7faf3",
    cloud: "#edf2e9",
    hill: "#e6ece1",
    land: "#edf2e9",
    track: "#dce1d7",
    dust: "#a7b79a",
    egg: "#d99b38",
    eggLight: "#f6d78b",
    shield: "#527a45",
    shieldGlow: "#9bc187",
    star: "#dce6d4",
  },
  dark: {
    ink: "#dbe6d2",
    green: "#8eac79",
    accent: "#a5c294",
    ground: "#626d59",
    sky: "#1b2119",
    cloud: "#303a2c",
    hill: "#20281d",
    land: "#252e22",
    track: "#3a4535",
    dust: "#9fb58f",
    egg: "#e5ac4a",
    eggLight: "#fae2a5",
    shield: "#8eac79",
    shieldGlow: "#b8d9a3",
    star: "#dce6d4",
  },
  night: {
    ink: "#e4eedc",
    green: "#92b37c",
    accent: "#b0ce9b",
    ground: "#576550",
    sky: "#151c17",
    cloud: "#253027",
    hill: "#1b241d",
    land: "#1f2921",
    track: "#334034",
    dust: "#9fb58f",
    egg: "#eab454",
    eggLight: "#fce7b2",
    shield: "#92b37c",
    shieldGlow: "#c1e0ac",
    star: "#eef5e6",
  },
};

const DIFFICULTY = {
  easy: {
    startSpeed: 4.8,
    maxSpeed: 8.5,
    acceleration: 500,
    gapMin: 400,
    gapRange: 300,
    birdScore: 260,
    birdChance: 0.2,
    groundBirdChance: 0.2,
    clusterScore: 150,
    tripleClusterScore: 420,
    cactusMin: 23,
    cactusRange: 24,
    flightMin: 82,
    flightRange: 42,
  },
  medium: {
    startSpeed: 6,
    maxSpeed: 12.5,
    acceleration: 280,
    gapMin: 290,
    gapRange: 280,
    birdScore: 180,
    birdChance: 0.3,
    groundBirdChance: 0.25,
    clusterScore: 90,
    tripleClusterScore: 280,
    cactusMin: 25,
    cactusRange: 29,
    flightMin: 66,
    flightRange: 62,
  },
  hard: {
    startSpeed: 7.5,
    maxSpeed: 15,
    acceleration: 220,
    gapMin: 270,
    gapRange: 210,
    birdScore: 100,
    birdChance: 0.4,
    groundBirdChance: 0.3,
    clusterScore: 50,
    tripleClusterScore: 180,
    cactusMin: 29,
    cactusRange: 32,
    flightMin: 58,
    flightRange: 76,
  },
};

const NIGHT_CYCLE_POINTS = 500;
const EGG_BONUS = 25;

/** Linearly blend two #rrggbb hex colors. */
function lerpColor(hexA, hexB, t) {
  if (t <= 0) return hexA;
  if (t >= 1) return hexB;
  const a = Number.parseInt(hexA.slice(1), 16);
  const b = Number.parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

/** @typedef {"easy"|"medium"|"hard"} Difficulty */
/** @typedef {"auto"|"light"|"dark"} ThemeMode */
/** @typedef {"ready"|"running"|"paused"|"over"} GameMode */
/** @typedef {{x:number, y:number, w:number, h:number}} Rectangle */
/** @typedef {{type:"cactus"|"bird", x:number, y:number, w:number, h:number, count?:number, variants?:number[], wing?:number, grounded?:boolean, passed?:boolean}} Obstacle */
/** @typedef {{type:"egg"|"shield", x:number, y:number, baseY:number, w:number, h:number, phase:number}} Collectible */
/** @typedef {{mode:GameMode, score:number, best:number, bestScores:{easy:number,medium:number,hard:number,avg:number}, difficulty:Difficulty, milestone:number, newHighScore:boolean, speedMultiplier:number, hasShield:boolean, isNight:boolean, obstaclesCleared:number, eggsCollected:number}} RunnerState */

/** Canvas-based runner simulation and renderer. */
export class DinoRunner {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {(state:RunnerState)=>void} onState
   * @param {(eventName:string)=>void} [onEvent]
   */
  constructor(canvas, onState, onEvent = null) {
    this.canvas = canvas;
    try {
      this.ctx = canvas?.getContext("2d") ?? null;
    } catch {
      this.ctx = null;
    }
    this.available = Boolean(this.ctx);
    this.onState = onState;
    this.onEvent = onEvent;
    this.mode = "ready";
    this.score = 0;
    this.bonusScore = 0;
    this.newHighScore = false;
    this.lastMilestone = 0;
    this.lastReportedScore = 0;
    this.difficulty = readStorage("dino-dash-level") || "medium";
    if (!DIFFICULTY[this.difficulty]) this.difficulty = "medium";
    const storedTheme = readStorage("dino-dash-theme");
    this.theme = ["auto", "light", "dark"].includes(storedTheme) ? storedTheme : "auto";
    this.bestScores = loadBestScores();
    this.best = this.bestScores[this.difficulty];
    this.speed = DIFFICULTY[this.difficulty].startSpeed;
    this.distance = 0;
    this.nextObstacleAt = 0;
    this.obstacles = [];
    this.collectibles = [];
    this.particles = [];
    this.popups = [];
    this.clouds = [];
    this.stars = [];
    this.hasShield = false;
    this.invincibleFrames = 0;
    this.jumpBuffer = 0;
    this.nightBlend = 0;
    this.obstaclesCleared = 0;
    this.eggsCollected = 0;
    this.idleTick = 0;
    this.dino = {
      x: 75,
      y: 0,
      vy: 0,
      grounded: true,
      ducking: false,
      frame: 0,
    };
    this.last = 0;
    this.raf = 0;
    this.boundFrame = (t) => this.frameLoop(t);
    this.seedClouds();
    this.seedStars();
    this.emit();
  }

  /** Resize the backing canvas for its CSS size and current pixel density. */
  resize() {
    if (!this.ctx) return;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = dpr;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.groundY = this.height - 42;
    this.dino.x = Math.max(40, Math.min(75, this.width * 0.13));
    if (this.dino.grounded) this.dino.y = this.groundY - 40;
    this.seedStars();
    this.draw();
  }

  seedClouds() {
    this.clouds = Array.from({ length: 4 }, (_, i) => ({
      x: 100 + i * 210,
      y: 34 + (i % 3) * 35,
      s: 0.7 + (i % 2) * 0.25,
    }));
  }

  seedStars() {
    const w = this.width || 800;
    const h = Math.max(90, (this.groundY || 220) - 45);
    this.stars = Array.from({ length: 18 }, (_, i) => ({
      x: ((i * 137) % Math.max(200, Math.floor(w))) + (i % 3) * 11,
      y: 18 + ((i * 53) % Math.max(40, Math.floor(h * 0.65))),
      size: i % 4 === 0 ? 2.5 : 1.5,
      phase: i * 0.9,
    }));
  }

  /** Set explicit color theme or follow OS preference. @param {ThemeMode} theme */
  setTheme(theme) {
    if (!["auto", "light", "dark"].includes(theme)) return false;
    this.theme = theme;
    writeStorage("dino-dash-theme", theme);
    this.draw();
    return true;
  }

  /** Publish a fresh immutable snapshot for the component UI. */
  emit() {
    const startSpeed = DIFFICULTY[this.difficulty].startSpeed;
    this.onState({
      mode: this.mode,
      score: this.score,
      best: this.best,
      bestScores: { ...this.bestScores },
      difficulty: this.difficulty,
      milestone: this.lastMilestone,
      newHighScore: this.newHighScore,
      speedMultiplier: Number((this.speed / startSpeed).toFixed(1)),
      hasShield: this.hasShield,
      isNight: this.nightBlend >= 0.5,
      obstaclesCleared: this.obstaclesCleared,
      eggsCollected: this.eggsCollected,
    });
  }

  /** Change settings only when the current run is not active.
   * @param {Difficulty} level
   * @returns {boolean} whether the difficulty changed
   */
  setDifficulty(level) {
    if (this.mode === "running" || !DIFFICULTY[level]) return false;
    this.difficulty = level;
    this.speed = DIFFICULTY[level].startSpeed;
    this.best = this.bestScores[level];
    writeStorage("dino-dash-level", level);
    this.emit();
    this.draw();
    return true;
  }

  /** Clear this difficulty's record and recalculate the persisted average. */
  resetBest() {
    this.bestScores[this.difficulty] = 0;
    this.bestScores = saveBestScores(this.bestScores);
    this.best = 0;
    this.emit();
  }

  start() {
    if (!this.available || this.mode === "running" || this.mode === "paused")
      return;
    if (this.mode === "over") this.reset();
    this.speed = DIFFICULTY[this.difficulty].startSpeed;
    this.mode = "running";
    this.last = 0;
    this.emit();
    this.raf = requestAnimationFrame(this.boundFrame);
  }

  restart() {
    if (!this.available) return;
    this.reset();
    this.start();
  }

  pause() {
    if (this.mode !== "running") return false;
    this.mode = "paused";
    cancelAnimationFrame(this.raf);
    this.emit();
    return true;
  }

  resume() {
    if (this.mode !== "paused" || !this.available) return false;
    this.mode = "running";
    this.last = 0;
    this.emit();
    this.raf = requestAnimationFrame(this.boundFrame);
    return true;
  }

  reset() {
    cancelAnimationFrame(this.raf);
    this.score = 0;
    this.bonusScore = 0;
    this.newHighScore = false;
    this.lastMilestone = 0;
    this.lastReportedScore = 0;
    this.speed = DIFFICULTY[this.difficulty].startSpeed;
    this.distance = 0;
    this.nextObstacleAt = 0;
    this.obstacles = [];
    this.collectibles = [];
    this.particles = [];
    this.popups = [];
    this.hasShield = false;
    this.invincibleFrames = 0;
    this.jumpBuffer = 0;
    this.nightBlend = 0;
    this.obstaclesCleared = 0;
    this.eggsCollected = 0;
    this.mode = "ready";
    this.dino.y = this.groundY - 40;
    this.dino.vy = 0;
    this.dino.grounded = true;
    this.dino.ducking = false;
    this.emit();
    this.draw();
  }

  jump() {
    if (this.mode !== "running") {
      this.start();
      return false;
    }
    if (this.dino.grounded) {
      this.dino.vy = -12.8;
      this.dino.grounded = false;
      this.dino.ducking = false;
      this.jumpBuffer = 0;
      this.dust(this.dino.x + 8, this.groundY - 2, 5);
      return true;
    }
    // Buffer a jump pressed slightly before landing so rapid inputs feel responsive.
    this.jumpBuffer = 8;
    return false;
  }

  duck(on) {
    this.dino.ducking = on;
  }

  /** Advance one animation frame using a capped time step. @param {number} t */
  frameLoop(t) {
    if (this.mode !== "running") return;
    const dt = Math.min((t - (this.last || t)) / 16.67, 2);
    this.last = t;
    this.update(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.boundFrame);
  }

  /** Advance motion, obstacles, collectibles, collisions, particles, and score. @param {number} dt */
  update(dt) {
    const settings = DIFFICULTY[this.difficulty];
    this.distance += this.speed * dt;
    this.score = Math.floor(this.distance / 9) + this.bonusScore;
    this.speed = Math.min(
      settings.maxSpeed,
      settings.startSpeed + this.score / settings.acceleration,
    );

    const targetNight = Math.floor(this.score / NIGHT_CYCLE_POINTS) % 2 === 1 ? 1 : 0;
    if (this.nightBlend < targetNight) {
      this.nightBlend = Math.min(targetNight, this.nightBlend + 0.025 * dt);
    } else if (this.nightBlend > targetNight) {
      this.nightBlend = Math.max(targetNight, this.nightBlend - 0.025 * dt);
    }

    if (this.invincibleFrames > 0) {
      this.invincibleFrames = Math.max(0, this.invincibleFrames - dt);
    }

    const d = this.dino;
    const milestone = Math.floor(this.score / 100) * 100;
    if (milestone > this.lastMilestone) {
      this.lastMilestone = milestone;
      if (milestone > 0 && milestone % 400 === 0) {
        this.dust(d.x + 20, this.groundY - 4, 10);
      }
      if (milestone > 0) {
        this.addPopup(d.x + 18, Math.max(26, d.y - 12), `${milestone}!`, "accent");
      }
    }

    this.updateDino(dt);

    if (!this.obstacles.length || this.distance >= this.nextObstacleAt) {
      this.spawn();
    }

    const duck = d.ducking && d.grounded;
    let stateChanged = false;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      o.x -= this.speed * dt;
      if (o.type === "bird") o.wing += 0.2 * dt;
      if (!o.passed && o.x + o.w < d.x) {
        o.passed = true;
        this.obstaclesCleared += 1;
      }
      if (this.invincibleFrames <= 0 && this.collidesWith(o, duck)) {
        if (this.hasShield) {
          this.hasShield = false;
          this.invincibleFrames = 55;
          this.obstacles.splice(i, 1);
          this.dust(o.x + o.w / 2, o.y + o.h / 2, 12, "shield");
          this.addPopup(d.x + 20, Math.max(24, d.y - 14), "SAVED!", "shield");
          this.onEvent?.("shieldBreak");
          stateChanged = true;
          continue;
        }
        this.end();
        return;
      }
    }
    this.obstacles = this.obstacles.filter((o) => o.x > -70);

    for (let i = this.collectibles.length - 1; i >= 0; i--) {
      const item = this.collectibles[i];
      item.x -= this.speed * dt;
      item.phase += 0.08 * dt;
      item.y = item.baseY + Math.sin(item.phase) * 4;
      if (rectanglesOverlap(getDinoHitbox(d, duck), item)) {
        this.collectibles.splice(i, 1);
        if (item.type === "egg") {
          this.bonusScore += EGG_BONUS;
          this.eggsCollected += 1;
          this.score = Math.floor(this.distance / 9) + this.bonusScore;
          this.dust(item.x + item.w / 2, item.y + item.h / 2, 8, "egg");
          this.addPopup(item.x, item.y - 6, `+${EGG_BONUS}`, "egg");
          this.onEvent?.("pickup");
        } else if (item.type === "shield") {
          this.hasShield = true;
          this.dust(item.x + item.w / 2, item.y + item.h / 2, 10, "shield");
          this.addPopup(item.x, item.y - 6, "SHIELD!", "shield");
          this.onEvent?.("shield");
        }
        stateChanged = true;
      }
    }
    this.collectibles = this.collectibles.filter((item) => item.x > -40);

    for (const c of this.clouds) {
      c.x -= this.speed * 0.18 * dt;
      if (c.x < -75) c.x = this.width + 30;
    }

    this.particles = this.particles.filter((p) => p.life > 0);
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 0.13 * dt;
      p.life -= dt;
    }

    this.popups = this.popups.filter((p) => p.life > 0);
    for (const p of this.popups) {
      p.y += p.vy * dt;
      p.life -= dt;
    }

    if (stateChanged || this.score !== this.lastReportedScore) {
      this.lastReportedScore = this.score;
      this.emit();
    }
  }

  /** Test the dinosaur hitbox against an obstacle's smaller collision box.
   * @param {Obstacle} obstacle
   * @param {boolean} [duck]
   * @returns {boolean}
   */
  collidesWith(obstacle, duck = this.dino.ducking && this.dino.grounded) {
    return rectanglesOverlap(
      getDinoHitbox(this.dino, duck),
      getObstacleHitbox(obstacle),
    );
  }

  /** Apply gravity, fast-fall, jump buffering, and ground clamping. @param {number} dt */
  updateDino(dt) {
    const d = this.dino;
    const wasAirborne = !d.grounded;
    d.frame += dt;
    if (this.jumpBuffer > 0) {
      this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    }
    // Pressing down mid-air performs a fast-fall so players can recover quickly.
    const extraGravity = !d.grounded && d.ducking ? 1.55 : 0;
    d.vy += (0.62 + extraGravity) * dt;
    d.y += d.vy * dt;
    if (d.y >= this.groundY - 40) {
      d.y = this.groundY - 40;
      d.vy = 0;
      d.grounded = true;
      if (wasAirborne && this.mode === "running") {
        this.dust(d.x + 14, this.groundY - 2, 4);
      }
      if (this.jumpBuffer > 0 && this.mode === "running") {
        if (this.jump()) this.onEvent?.("jump");
      }
    }
  }

  /** Spawn one obstacle (single or cluster cactus, or bird) and optional collectible. */
  spawn() {
    const settings = DIFFICULTY[this.difficulty];
    const bird =
      this.score > settings.birdScore && Math.random() < settings.birdChance;
    const spawnX = (this.width || 600) + 15;
    if (bird) {
      // Mix perched birds with airborne birds so runs require varied jump timing.
      const grounded = Math.random() < settings.groundBirdChance;
      const h = grounded ? 19 : 19 + Math.random() * 6;
      const flightHeight =
        settings.flightMin + Math.random() * settings.flightRange;
      this.obstacles.push({
        type: "bird",
        x: spawnX,
        y: grounded ? this.groundY - h : this.groundY - flightHeight,
        w: 30 + Math.random() * 9,
        h,
        wing: 0,
        grounded,
      });
    } else {
      let count = 1;
      if (this.score >= settings.tripleClusterScore && Math.random() < 0.28) {
        count = 3;
      } else if (this.score >= settings.clusterScore && Math.random() < 0.42) {
        count = 2;
      }
      const h = settings.cactusMin + Math.random() * settings.cactusRange;
      const unitW = 15 + Math.random() * 7;
      const w = count === 1 ? unitW : count * (unitW * 0.85) + (count - 1) * 4;
      const variants = Array.from({ length: count }, (_, idx) =>
        idx === 0 ? 1 : 0.72 + Math.random() * 0.28,
      );
      this.obstacles.push({
        type: "cactus",
        x: spawnX,
        y: this.groundY - h,
        w,
        h,
        count,
        variants,
      });
    }

    const gap = settings.gapMin + Math.random() * settings.gapRange;
    this.spawnCollectible(spawnX, gap);
    // Schedule the next obstacle in world distance so speed changes do not
    // compress the gaps. Each gap is independently chosen for a less regular rhythm.
    this.nextObstacleAt = this.distance + gap;
  }

  /** Occasionally place a bonus amber egg or rare shield orb inside the safe gap. */
  spawnCollectible(obstacleX, gap) {
    if (this.score < 30 || gap < 250) return;
    const roll = Math.random();
    const x = obstacleX + gap * (0.45 + Math.random() * 0.16);
    if (!this.hasShield && this.invincibleFrames <= 0 && this.score >= 80 && roll < 0.08) {
      const baseY = this.groundY - (66 + Math.random() * 34);
      this.collectibles.push({
        type: "shield",
        x,
        y: baseY,
        baseY,
        w: 20,
        h: 20,
        phase: Math.random() * Math.PI * 2,
      });
    } else if (roll < 0.28) {
      const highArc = Math.random() < 0.55;
      const baseY = this.groundY - (highArc ? 68 + Math.random() * 28 : 26);
      this.collectibles.push({
        type: "egg",
        x,
        y: baseY,
        baseY,
        w: 15,
        h: 19,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  /** Add short-lived particles used for jumps, pickups, crashes, and milestones.
   * @param {number} x @param {number} y @param {number} n @param {"dust"|"egg"|"shield"} [kind]
   */
  dust(x, y, n, kind = "dust") {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * (kind === "dust" ? 2.8 : 3.8),
        vy: -Math.random() * (kind === "dust" ? 2 : 3.2),
        life: 15 + Math.random() * 14,
        kind,
      });
    }
  }

  /** Add a floating score or status popup above the action. */
  addPopup(x, y, text, kind = "accent") {
    this.popups.push({
      x,
      y,
      vy: -0.65,
      text,
      kind,
      life: 36,
      maxLife: 36,
    });
  }

  /** End the run, save a new record if needed, and notify the UI. */
  end() {
    this.mode = "over";
    this.newHighScore = this.score > this.best;
    if (this.newHighScore) {
      this.best = this.score;
      this.bestScores[this.difficulty] = this.best;
      this.bestScores = saveBestScores(this.bestScores);
    }
    this.dust(this.dino.x + 18, this.groundY - 3, 10);
    cancelAnimationFrame(this.raf);
    this.emit();
    this.draw();
  }

  /** Compute the active color palette from theme setting and day/night cycle. */
  resolvePalette() {
    const prefersDark =
      this.theme === "dark" ||
      (this.theme === "auto" &&
        Boolean(globalThis.matchMedia?.("(prefers-color-scheme: dark)")?.matches));
    const base = prefersDark ? PALETTES.dark : PALETTES.light;
    if (this.nightBlend <= 0.01) return base;
    const night = PALETTES.night;
    const blended = {};
    for (const key of Object.keys(base)) {
      blended[key] = lerpColor(base[key], night[key], this.nightBlend);
    }
    return blended;
  }

  /** Paint the complete scene using the active theme and day/night cycle. */
  draw() {
    if (!this.ctx || !this.width) return;
    const c = this.ctx,
      w = this.width,
      h = this.height,
      g = this.groundY;
    this.palette = this.resolvePalette();
    c.clearRect(0, 0, w, h);
    c.fillStyle = this.palette.sky;
    c.fillRect(0, 0, w, h);

    if (this.nightBlend > 0.04) {
      this.drawNightSky(c, w);
    }

    c.fillStyle = this.palette.cloud;
    for (const q of this.clouds) {
      c.beginPath();
      c.arc(q.x, q.y, 13 * q.s, Math.PI, 0);
      c.arc(q.x + 13 * q.s, q.y - 6 * q.s, 18 * q.s, Math.PI, 0);
      c.arc(q.x + 31 * q.s, q.y, 12 * q.s, Math.PI, 0);
      c.fill();
    }

    // Distant slow-moving ridge for depth.
    c.fillStyle = this.palette.hill;
    c.beginPath();
    c.moveTo(0, g - 16);
    for (let x = 0; x <= w + 60; x += 60) {
      const ridge =
        Math.sin((x + this.distance * 0.08) / 140) * 8 +
        Math.cos((x + this.distance * 0.08) / 65) * 4;
      c.lineTo(x, g - 20 + ridge);
    }
    c.lineTo(w, g);
    c.lineTo(0, g);
    c.fill();

    // Closer rolling desert dune.
    c.fillStyle = this.palette.land;
    c.beginPath();
    c.moveTo(0, g - 12);
    for (let x = 0; x <= w; x += 80) {
      c.lineTo(x, g - 12 + Math.sin((x + this.distance * 0.22) / 90) * 4);
    }
    c.lineTo(w, g);
    c.lineTo(0, g);
    c.fill();

    c.strokeStyle = this.palette.ground;
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(0, g);
    c.lineTo(w, g);
    c.stroke();

    c.fillStyle = this.palette.track;
    for (let x = 25 - (this.distance % 90); x < w; x += 90) {
      c.fillRect(x, g + 13, 19, 1);
      c.fillRect(x + 31, g + 22, 7, 1);
      c.fillRect(x + 58, g + 8, 4, 1);
    }

    for (const p of this.particles) {
      c.globalAlpha = Math.max(0, p.life / 22);
      c.fillStyle =
        p.kind === "egg"
          ? this.palette.egg
          : p.kind === "shield"
            ? this.palette.shieldGlow
            : this.palette.dust;
      c.fillRect(p.x, p.y, 3, 3);
    }
    c.globalAlpha = 1;

    for (const item of this.collectibles) {
      this.drawCollectible(item);
    }

    for (const o of this.obstacles) {
      if (o.type === "bird") this.drawBird(o);
      else this.drawCactus(o);
    }

    this.drawDino();
    this.drawPopups();
  }

  /** Draw crescent moon and twinkling stars during night phases. */
  drawNightSky(c, w) {
    c.save();
    for (const s of this.stars) {
      const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(this.distance * 0.015 + s.phase));
      c.globalAlpha = this.nightBlend * twinkle * 0.75;
      c.fillStyle = this.palette.star;
      c.fillRect(s.x, s.y, s.size, s.size);
    }
    const moonX = w - 82 - ((this.distance * 0.015) % (w * 0.45));
    const moonY = 44;
    c.globalAlpha = this.nightBlend * 0.85;
    c.fillStyle = this.palette.star;
    c.beginPath();
    c.arc(moonX, moonY, 12, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = this.palette.sky;
    c.beginPath();
    c.arc(moonX + 5, moonY - 3, 10, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  /** Draw a collectible amber egg or fossil shield orb. */
  drawCollectible(item) {
    const c = this.ctx;
    const cx = item.x + item.w / 2;
    const cy = item.y + item.h / 2;
    c.save();
    if (item.type === "egg") {
      c.globalAlpha = 0.2;
      c.fillStyle = this.palette.eggLight;
      c.beginPath();
      c.arc(cx, cy, 12, 0, Math.PI * 2);
      c.fill();

      c.globalAlpha = 1;
      c.fillStyle = this.palette.egg;
      c.beginPath();
      c.ellipse(cx, cy, 6.5, 8.5, 0, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = this.palette.eggLight;
      c.fillRect(cx - 2.5, cy - 4, 2, 4);
      c.fillRect(cx + 1, cy + 1, 2, 2);
    } else {
      c.globalAlpha = 0.24;
      c.fillStyle = this.palette.shieldGlow;
      c.beginPath();
      c.arc(cx, cy, 13, 0, Math.PI * 2);
      c.fill();

      c.globalAlpha = 1;
      c.strokeStyle = this.palette.shield;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(cx, cy, 8.5, 0, Math.PI * 2);
      c.stroke();

      c.fillStyle = this.palette.shieldGlow;
      c.beginPath();
      c.arc(cx, cy, 4.5, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  /** Draw floating score/shield popups. */
  drawPopups() {
    if (!this.popups.length) return;
    const c = this.ctx;
    c.save();
    c.font = '700 11px "DM Mono", monospace';
    c.textAlign = "center";
    for (const p of this.popups) {
      c.globalAlpha = Math.max(0, p.life / p.maxLife);
      c.fillStyle =
        p.kind === "egg"
          ? this.palette.egg
          : p.kind === "shield"
            ? this.palette.shieldGlow
            : this.palette.green;
      c.fillText(p.text, p.x, p.y);
    }
    c.restore();
  }

  /** Draw the runner pose, including run animation, shield aura, and expressions. */
  drawDino() {
    const c = this.ctx,
      d = this.dino,
      x = d.x,
      duck = d.ducking && d.grounded,
      bob =
        d.grounded && this.mode === "running" && !duck
          ? (Math.floor(d.frame / 3) % 2 === 0 ? 0 : -1)
          : 0,
      y = d.y + (duck ? 18 : 0) + bob;

    c.save();
    if (this.invincibleFrames > 0 && Math.floor(this.invincibleFrames / 4) % 2 === 1) {
      c.globalAlpha = 0.45;
    }

    if (this.hasShield) {
      c.save();
      c.strokeStyle = this.palette.shieldGlow;
      c.lineWidth = 2;
      c.globalAlpha = 0.55 + Math.sin(d.frame * 0.16) * 0.2;
      c.beginPath();
      c.ellipse(
        x + (duck ? 26 : 23),
        y + (duck ? 18 : 22),
        duck ? 30 : 25,
        duck ? 17 : 25,
        0,
        0,
        Math.PI * 2,
      );
      c.stroke();
      c.restore();
    }

    c.fillStyle = this.palette.ink;
    if (duck) {
      c.fillRect(x + 3, y + 14, 34, 18);
      c.fillRect(x - 3, y + 17, 7, 5);
      c.fillRect(x + 27, y + 2, 19, 17);
      c.fillRect(x + 42, y + 9, 10, 8);
      c.fillStyle = this.palette.sky;
      c.fillRect(x + 40, y + 7, 3, 3);
      c.fillStyle = this.palette.ink;
      const step = Math.floor(d.frame / 3) % 2;
      c.fillRect(x + 9, y + 29, 10, 5);
      c.fillRect(x + 26 + (step ? 3 : 0), y + 29, 10, 5);
      c.restore();
      return;
    }

    // Body, head, snout, tail, and small arm.
    c.fillRect(x + 3, y + 12, 28, 24);
    c.fillRect(x - 3, y + 15 + (bob ? -1 : 0), 7, 7);
    c.fillRect(x - 6, y + 13 + (bob ? -1 : 0), 4, 4);
    c.fillRect(x + 20, y + 1, 19, 19);
    c.fillRect(x + 34, y + 10, 13, 8);
    c.fillRect(x + 17, y + 2, 5, 8);
    // Tiny front arm.
    c.fillRect(x + 31, y + 21, 5, 3);
    c.fillRect(x + 34, y + 23, 2, 3);

    // Eye expression: dizzy X on crash, normal eye otherwise.
    c.fillStyle = this.palette.sky;
    if (this.mode === "over") {
      c.fillRect(x + 31, y + 4, 5, 5);
      c.fillStyle = this.palette.ink;
      c.fillRect(x + 32, y + 5, 1, 1);
      c.fillRect(x + 34, y + 5, 1, 1);
      c.fillRect(x + 33, y + 6, 1, 1);
      c.fillRect(x + 32, y + 7, 1, 1);
      c.fillRect(x + 34, y + 7, 1, 1);
    } else {
      c.fillRect(x + 32, y + 5, 3, 3);
    }

    c.fillStyle = this.palette.ink;
    const step =
      d.grounded && this.mode === "running" ? Math.floor(d.frame / 3) % 2 : 0;
    c.fillRect(x + 8, y + 33, 7, 10);
    c.fillRect(x + 22 + (step ? 3 : 0), y + 33, 7, 10);
    c.fillRect(x + 5, y + 41, 10, 3);
    c.fillRect(x + 23 + (step ? 3 : 0), y + 41, 10, 3);
    c.restore();
  }

  /** Draw a single cactus or multi-cactus cluster. @param {Obstacle} o */
  drawCactus(o) {
    const c = this.ctx;
    const count = o.count || 1;
    const variants = o.variants || [1];
    const slotW = count === 1 ? o.w : (o.w - (count - 1) * 4) / count;
    for (let i = 0; i < count; i++) {
      const scale = variants[i] ?? 1;
      const h = o.h * scale;
      const y = o.y + (o.h - h);
      const x = o.x + i * (slotW + 4);
      const w = slotW;
      c.fillStyle = this.palette.green;
      c.fillRect(x + w * 0.35, y, w * 0.35, h);
      c.fillRect(x, y + h * 0.4, w * 0.42, h * 0.13);
      c.fillRect(x, y + h * 0.24, w * 0.16, h * 0.26);
      c.fillRect(x + w * 0.67, y + h * 0.52, w * 0.33, h * 0.13);
      c.fillRect(x + w * 0.84, y + h * 0.34, w * 0.16, h * 0.31);
      c.fillStyle = this.palette.accent;
      c.fillRect(x + w * 0.45, y + 3, 2, h - 5);
    }
  }

  /** Draw the bird with wings animated from its phase value. @param {Obstacle} o */
  drawBird(o) {
    const c = this.ctx,
      x = o.x,
      y = o.y,
      up = Math.sin(o.wing) > 0;
    c.fillStyle = this.palette.ink;
    c.fillRect(x + 8, y + 9, 18, 8);
    c.fillRect(x + 23, y + 6, 8, 7);
    c.fillRect(x + 30, y + 8, 6, 3);
    c.fillRect(x + 11, y + 6, 4, 3);
    if (up) {
      c.fillRect(x + 14, y + 2, 3, 6);
      c.fillRect(x + 17, y + 2, 8, 3);
    } else {
      c.fillRect(x + 14, y + 15, 3, 6);
      c.fillRect(x + 17, y + 18, 8, 3);
    }
    if (o.grounded) {
      // Short legs meet the ground baseline of a perched bird.
      c.fillRect(x + 15, y + 16, 2, 3);
      c.fillRect(x + 21, y + 16, 2, 3);
    }
    c.fillStyle = this.palette.sky;
    c.fillRect(x + 28, y + 7, 2, 2);
  }

  /** Cancel the scheduled frame when the component is removed. */
  destroy() {
    cancelAnimationFrame(this.raf);
  }
}

/** Return the gameplay collision box for the normal or ducking pose.
 * @param {{x:number,y:number}} dino
 * @param {boolean} [duck]
 * @returns {Rectangle}
 */
export function getDinoHitbox(dino, duck = false) {
  return {
    x: dino.x + 8,
    y: dino.y + (duck ? 19 : 7),
    w: duck ? 46 : 27,
    h: duck ? 18 : 32,
  };
}

/** Trim decorative pixels from an obstacle's collision box. @param {Obstacle} obstacle @returns {Rectangle} */
export function getObstacleHitbox(obstacle) {
  return {
    x: obstacle.x + 3,
    y: obstacle.y + 3,
    w: obstacle.w - 6,
    h: obstacle.h - 5,
  };
}

/** Axis-aligned rectangle intersection test. @param {Rectangle} a @param {Rectangle} b @returns {boolean} */
export function rectanglesOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}
