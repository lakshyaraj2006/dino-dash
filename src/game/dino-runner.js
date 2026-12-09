import { readStorage, writeStorage } from "./storage.js";
import { loadBestScores, saveBestScores } from "./best-scores.js";

const PALETTES = {
  light: {
    ink: "#354332", green: "#678356", accent: "#7f9b6d", ground: "#cbd1c3",
    sky: "#f7faf3", cloud: "#edf2e9", land: "#edf2e9", track: "#dce1d7", dust: "#a7b79a",
  },
  dark: {
    ink: "#dbe6d2", green: "#8eac79", accent: "#a5c294", ground: "#626d59",
    sky: "#1b2119", cloud: "#303a2c", land: "#252e22", track: "#3a4535", dust: "#9fb58f",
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
    cactusMin: 29,
    cactusRange: 32,
    flightMin: 58,
    flightRange: 76,
  },
};

/** @typedef {"easy"|"medium"|"hard"} Difficulty */
/** @typedef {"ready"|"running"|"paused"|"over"} GameMode */
/** @typedef {{x:number, y:number, w:number, h:number}} Rectangle */
/** @typedef {{type:"cactus"|"bird", x:number, y:number, w:number, h:number, wing?:number, grounded?:boolean}} Obstacle */
/** @typedef {{mode:GameMode, score:number, best:number, bestScores:{easy:number,medium:number,hard:number,avg:number}, difficulty:Difficulty, milestone:number, newHighScore:boolean}} RunnerState */

/** Canvas-based runner simulation and renderer. */
export class DinoRunner {
  /** @param {HTMLCanvasElement} canvas @param {(state:RunnerState)=>void} onState */
  constructor(canvas, onState) {
    this.canvas = canvas;
    try {
      this.ctx = canvas?.getContext("2d") ?? null;
    } catch {
      this.ctx = null;
    }
    this.available = Boolean(this.ctx);
    this.onState = onState;
    this.mode = "ready";
    this.score = 0;
    this.newHighScore = false;
    this.lastMilestone = 0;
    this.lastReportedScore = 0;
    this.difficulty = readStorage("dino-dash-level") || "medium";
    if (!DIFFICULTY[this.difficulty]) this.difficulty = "medium";
    this.bestScores = loadBestScores();
    this.best = this.bestScores[this.difficulty];
    this.speed = DIFFICULTY[this.difficulty].startSpeed;
    this.distance = 0;
    this.nextObstacleAt = 0;
    this.obstacles = [];
    this.particles = [];
    this.clouds = [];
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
    this.draw();
  }
  seedClouds() {
    this.clouds = Array.from({ length: 4 }, (_, i) => ({
      x: 100 + i * 210,
      y: 34 + (i % 3) * 35,
      s: 0.7 + (i % 2) * 0.25,
    }));
  }
  /** Publish a fresh immutable snapshot for the component UI. */
  emit() {
    this.onState({
      mode: this.mode,
      score: this.score,
      best: this.best,
      bestScores: { ...this.bestScores },
      difficulty: this.difficulty,
      milestone: this.lastMilestone,
      newHighScore: this.newHighScore,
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
    this.newHighScore = false;
    this.lastMilestone = 0;
    this.lastReportedScore = 0;
    this.speed = DIFFICULTY[this.difficulty].startSpeed;
    this.distance = 0;
    this.nextObstacleAt = 0;
    this.obstacles = [];
    this.particles = [];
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
      this.dust(this.dino.x + 8, this.groundY - 2, 5);
      return true;
    }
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
  /** Advance motion, obstacles, collisions, particles, and score. @param {number} dt */
  update(dt) {
    const settings = DIFFICULTY[this.difficulty];
    this.distance += this.speed * dt;
    this.speed = Math.min(
      settings.maxSpeed,
      settings.startSpeed + this.score / settings.acceleration,
    );
    this.score = Math.floor(this.distance / 9);
    const d = this.dino;
    const milestone = Math.floor(this.score / 100) * 100;
    if (milestone > this.lastMilestone) {
      this.lastMilestone = milestone;
      if (milestone > 0 && milestone % 400 === 0)
        this.dust(d.x + 20, this.groundY - 4, 10);
    }
    this.updateDino(dt);
    if (!this.obstacles.length || this.distance >= this.nextObstacleAt)
      this.spawn();
    for (const o of this.obstacles) {
      o.x -= this.speed * dt;
      if (o.type === "bird") o.wing += 0.2 * dt;
      const duck = d.ducking && d.grounded;
      if (this.collidesWith(o, duck)) {
        this.end();
        return;
      }
    }
    this.obstacles = this.obstacles.filter((o) => o.x > -50);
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
    if (this.score !== this.lastReportedScore) {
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
  /** Apply gravity and clamp the dinosaur back onto the ground. @param {number} dt */
  updateDino(dt) {
    const d = this.dino;
    d.frame += dt;
    d.vy += 0.62 * dt;
    d.y += d.vy * dt;
    if (d.y >= this.groundY - 40) {
      d.y = this.groundY - 40;
      d.vy = 0;
      d.grounded = true;
    }
  }
  /** Spawn one obstacle and choose its following gap in world distance. */
  spawn() {
    const settings = DIFFICULTY[this.difficulty];
    const bird =
      this.score > settings.birdScore && Math.random() < settings.birdChance;
    if (bird) {
      // Mix perched birds with airborne birds so runs require varied jump timing.
      const grounded = Math.random() < settings.groundBirdChance;
      const h = grounded ? 19 : 19 + Math.random() * 6;
      const flightHeight =
        settings.flightMin + Math.random() * settings.flightRange;
      this.obstacles.push({
        type: "bird",
        x: this.width + 15,
        y: grounded ? this.groundY - h : this.groundY - flightHeight,
        w: 30 + Math.random() * 9,
        h,
        wing: 0,
        grounded,
      });
    } else {
      const h = settings.cactusMin + Math.random() * settings.cactusRange,
        w = 15 + Math.random() * 9;
      this.obstacles.push({
        type: "cactus",
        x: this.width + 15,
        y: this.groundY - h,
        w,
        h,
      });
    }
    // Schedule the next obstacle in world distance so speed changes do not
    // compress the gaps. Each gap is independently chosen for a less regular rhythm.
    this.nextObstacleAt =
      this.distance + settings.gapMin + Math.random() * settings.gapRange;
  }
  /** Add short-lived particles used for jumps, crashes, and milestones.
   * @param {number} x @param {number} y @param {number} n
   */
  dust(x, y, n) {
    for (let i = 0; i < n; i++)
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 2.8,
        vy: -Math.random() * 2,
        life: 15 + Math.random() * 12,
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
  /** Paint the complete scene using the active system color scheme. */
  draw() {
    if (!this.ctx || !this.width) return;
    const c = this.ctx,
      w = this.width,
      h = this.height,
      g = this.groundY;
    this.palette = globalThis.matchMedia?.("(prefers-color-scheme: dark)")?.matches
      ? PALETTES.dark
      : PALETTES.light;
    c.clearRect(0, 0, w, h);
    c.fillStyle = this.palette.sky;
    c.fillRect(0, 0, w, h);
    c.fillStyle = this.palette.cloud;
    for (const q of this.clouds) {
      c.beginPath();
      c.arc(q.x, q.y, 13 * q.s, Math.PI, 0);
      c.arc(q.x + 13 * q.s, q.y - 6 * q.s, 18 * q.s, Math.PI, 0);
      c.arc(q.x + 31 * q.s, q.y, 12 * q.s, Math.PI, 0);
      c.fill();
    }
    c.fillStyle = this.palette.land;
    c.beginPath();
    c.moveTo(0, g - 12);
    for (let x = 0; x <= w; x += 80)
      c.lineTo(x, g - 12 + Math.sin((x + this.distance * 0.22) / 90) * 4);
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
    }
    for (const p of this.particles) {
      c.globalAlpha = Math.max(0, p.life / 20);
      c.fillStyle = this.palette.dust;
      c.fillRect(p.x, p.y, 3, 3);
    }
    c.globalAlpha = 1;
    for (const o of this.obstacles)
      if (o.type === "bird") this.drawBird(o);
      else this.drawCactus(o);
    this.drawDino();
  }
  /** Draw the runner pose, including the alternating run animation. */
  drawDino() {
    const c = this.ctx,
      d = this.dino,
      x = d.x,
      y = d.y + (d.ducking && d.grounded ? 18 : 0);
    c.fillStyle = this.palette.ink;
    if (d.ducking && d.grounded) {
      c.fillRect(x + 3, y + 14, 34, 18);
      c.fillRect(x + 27, y + 2, 19, 17);
      c.fillRect(x + 42, y + 9, 10, 8);
      c.fillStyle = this.palette.sky;
      c.fillRect(x + 40, y + 7, 3, 3);
      c.fillStyle = this.palette.ink;
      const step = Math.floor(d.frame / 3) % 2;
      c.fillRect(x + 9, y + 29, 10, 5);
      c.fillRect(x + 26 + (step ? 3 : 0), y + 29, 10, 5);
      return;
    }
    c.fillRect(x + 3, y + 12, 28, 24);
    c.fillRect(x + 20, y + 1, 19, 19);
    c.fillRect(x + 34, y + 10, 13, 8);
    c.fillRect(x + 17, y + 2, 5, 8);
    c.fillStyle = this.palette.sky;
    c.fillRect(x + 32, y + 5, 3, 3);
    c.fillStyle = this.palette.ink;
    c.fillRect(x + 3, y + 22, 8, 4);
    const step =
      d.grounded && this.mode === "running" ? Math.floor(d.frame / 3) % 2 : 0;
    c.fillRect(x + 8, y + 33, 7, 10);
    c.fillRect(x + 22 + (step ? 3 : 0), y + 33, 7, 10);
    c.fillRect(x + 5, y + 41, 10, 3);
    c.fillRect(x + 23 + (step ? 3 : 0), y + 41, 10, 3);
  }
  /** Draw the cactus from simple canvas shapes. @param {Obstacle} o */
  drawCactus(o) {
    const c = this.ctx,
      x = o.x,
      y = o.y,
      w = o.w,
      h = o.h;
    c.fillStyle = this.palette.green;
    c.fillRect(x + w * 0.35, y, w * 0.35, h);
    c.fillRect(x, y + h * 0.4, w * 0.42, h * 0.13);
    c.fillRect(x, y + h * 0.24, w * 0.16, h * 0.26);
    c.fillRect(x + w * 0.67, y + h * 0.52, w * 0.33, h * 0.13);
    c.fillRect(x + w * 0.84, y + h * 0.34, w * 0.16, h * 0.31);
    c.fillStyle = this.palette.accent;
    c.fillRect(x + w * 0.45, y + 3, 2, h - 5);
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
