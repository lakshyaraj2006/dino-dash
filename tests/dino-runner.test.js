import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import {
  DinoRunner,
  getDinoHitbox,
  getObstacleHitbox,
  rectanglesOverlap,
} from "../src/game/dino-runner.js";
import { AudioManager } from "../src/game/audio-manager.js";
import { loadBestScores } from "../src/game/best-scores.js";
import { canUseStorage, readStorage, removeStorage, writeStorage } from "../src/game/storage.js";

const savedGlobals = new Map();
for (const key of ["localStorage", "requestAnimationFrame", "cancelAnimationFrame", "Audio", "AudioContext", "webkitAudioContext"]) {
  savedGlobals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
}

/** Replace browser globals for deterministic Node-based game tests. */
function setGlobal(name, value) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value,
  });
}

beforeEach(() => {
  const values = new Map();
  setGlobal("localStorage", {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  });
  setGlobal("requestAnimationFrame", () => 1);
  setGlobal("cancelAnimationFrame", () => {});
});

after(() => {
  for (const [key, descriptor] of savedGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});

/** Make a runner with a minimal canvas and fixed test dimensions. */
function createRunner() {
  const runner = new DinoRunner({ getContext: () => ({}) }, () => {});
  runner.draw = () => {};
  runner.groundY = 200;
  runner.dino.y = 160;
  return runner;
}

test("difficulty changes apply their expected starting speed and persist", () => {
  const runner = createRunner();

  assert.equal(runner.setDifficulty("easy"), true);
  assert.equal(runner.speed, 4.8);
  assert.equal(readStorage("dino-dash-level"), "easy");
  assert.equal(runner.setDifficulty("hard"), true);
  assert.equal(runner.speed, 7.5);
  assert.equal(runner.setDifficulty("impossible"), false);
  assert.equal(runner.difficulty, "hard");
});

test("score is derived from distance", () => {
  const runner = createRunner();
  runner.mode = "running";
  runner.spawn = () => {
    runner.nextObstacleAt = Infinity;
  };

  runner.update(15);

  assert.equal(runner.distance, 90);
  assert.equal(runner.score, 10);
});

test("best scores initialize as JSON with per-level records and average", () => {
  assert.deepEqual(loadBestScores(), { easy: 0, medium: 0, hard: 0, avg: 0 });
  assert.deepEqual(JSON.parse(readStorage("dino-dash-best")), {
    easy: 0, medium: 0, hard: 0, avg: 0,
  });
});

test("jump physics lift the dino and bring it back to the ground", () => {
  const runner = createRunner();
  runner.start();

  assert.equal(runner.jump(), true);
  assert.equal(runner.dino.grounded, false);
  assert.equal(runner.dino.vy, -12.8);
  runner.dino.y = 150;
  runner.dino.vy = 8;
  runner.updateDino(3);
  assert.equal(runner.dino.y, 160);
  assert.equal(runner.dino.grounded, true);
  assert.equal(runner.dino.vy, 0);
});

test("cactus and bird hitboxes collide with the runner", () => {
  const runner = createRunner();
  const player = getDinoHitbox(runner.dino);

  for (const type of ["cactus", "bird"]) {
    const obstacle = { type, x: 80, y: 164, w: 28, h: 36 };
    assert.equal(
      runner.collidesWith(obstacle),
      true,
      `${type} overlaps the runner`,
    );
    assert.equal(
      rectanglesOverlap(player, getObstacleHitbox(obstacle)),
      true,
      `${type} collision boxes overlap`,
    );
  }
});

test("cactus or bird contact ends the active run", () => {
  for (const type of ["cactus", "bird"]) {
    const runner = createRunner();
    runner.mode = "running";
    runner.nextObstacleAt = Infinity;
    runner.obstacles = [{ type, x: 80, y: 164, w: 28, h: 36 }];

    runner.update(0);

    assert.equal(runner.mode, "over", `${type} ends the run`);
  }
});

test("ducking reduces the runner hitbox", () => {
  const dino = { x: 75, y: 160 };
  assert.deepEqual(getDinoHitbox(dino, true), { x: 83, y: 179, w: 46, h: 18 });
});

test("a new best score is stored and can be reset", () => {
  const runner = createRunner();
  runner.score = 125;
  runner.end();
  assert.equal(runner.best, 125);
  assert.deepEqual(JSON.parse(readStorage("dino-dash-best")), {
    easy: 0, medium: 125, hard: 0, avg: 42,
  });

  runner.resetBest();
  assert.equal(runner.best, 0);
  assert.deepEqual(JSON.parse(readStorage("dino-dash-best")), {
    easy: 0, medium: 0, hard: 0, avg: 0,
  });
});

test("best scores are tracked and averaged independently by difficulty", () => {
  const runner = createRunner();
  for (const [level, score] of [["easy", 30], ["medium", 90], ["hard", 180]]) {
    runner.setDifficulty(level);
    runner.score = score;
    runner.end();
  }
  assert.deepEqual(JSON.parse(readStorage("dino-dash-best")), {
    easy: 30, medium: 90, hard: 180, avg: 100,
  });
  runner.setDifficulty("hard");
  assert.equal(runner.best, 180);
  runner.resetBest();
  assert.deepEqual(JSON.parse(readStorage("dino-dash-best")), {
    easy: 30, medium: 90, hard: 0, avg: 40,
  });
});

test("a hidden-tab pause can be resumed without losing the run", () => {
  const runner = createRunner();
  runner.start();
  runner.score = 21;

  assert.equal(runner.pause(), true);
  assert.equal(runner.mode, "paused");
  assert.equal(runner.resume(), true);
  assert.equal(runner.mode, "running");
  assert.equal(runner.score, 21);
});

test("restart clears the current run and starts a fresh one", () => {
  const runner = createRunner();
  runner.start();
  runner.distance = 450;
  runner.score = 50;
  runner.restart();

  assert.equal(runner.mode, "running");
  assert.equal(runner.distance, 0);
  assert.equal(runner.score, 0);
  assert.deepEqual(runner.obstacles, []);
});

test("a missing canvas context prevents starting the game", () => {
  const runner = new DinoRunner({ getContext: () => null }, () => {});
  runner.start();
  assert.equal(runner.available, false);
  assert.equal(runner.mode, "ready");
});

test("storage errors fall back cleanly", () => {
  setGlobal("localStorage", {
    get getItem() {
      throw new Error("storage blocked");
    },
  });

  assert.equal(readStorage("dino-dash-best"), null);
  assert.equal(writeStorage("dino-dash-best", 10), false);
  assert.equal(removeStorage("dino-dash-best"), false);
  assert.equal(canUseStorage(), false);
});

test("missing audio APIs do not prevent play", () => {
  setGlobal("Audio", undefined);
  setGlobal("AudioContext", undefined);
  setGlobal("webkitAudioContext", undefined);
  const audio = new AudioManager();
  let warned = false;
  audio.onUnavailable = () => {
    warned = true;
  };

  assert.equal(audio.available, false);
  audio.unlock();
  audio.startMusic();
  audio.play("jump");
  audio.destroy();
  assert.equal(warned, true);
});

test("ducking in mid-air accelerates fast-fall", () => {
  const normal = createRunner();
  normal.start();
  normal.jump();
  normal.updateDino(2);

  const fast = createRunner();
  fast.start();
  fast.jump();
  fast.duck(true);
  fast.updateDino(2);

  assert.ok(fast.dino.vy > normal.dino.vy);
  assert.ok(fast.dino.y > normal.dino.y);
});

test("jump buffering triggers a jump automatically upon landing", () => {
  const events = [];
  const runner = new DinoRunner({ getContext: () => ({}) }, () => {}, (ev) => events.push(ev));
  runner.draw = () => {};
  runner.groundY = 200;
  runner.dino.y = 156;
  runner.dino.vy = 6;
  runner.dino.grounded = false;
  runner.mode = "running";

  assert.equal(runner.jump(), false);
  assert.ok(runner.jumpBuffer > 0);
  runner.updateDino(1);

  assert.equal(runner.dino.grounded, false);
  assert.equal(runner.dino.vy, -12.8);
  assert.deepEqual(events, ["jump"]);
});

test("amber egg collectible awards +25 bonus points", () => {
  const events = [];
  const runner = new DinoRunner({ getContext: () => ({}) }, () => {}, (ev) => events.push(ev));
  runner.draw = () => {};
  runner.groundY = 200;
  runner.dino.y = 160;
  runner.mode = "running";
  runner.nextObstacleAt = Infinity;
  runner.collectibles = [
    { type: "egg", x: 80, y: 165, baseY: 165, w: 15, h: 19, phase: 0 },
  ];

  runner.update(0);

  assert.equal(runner.bonusScore, 25);
  assert.equal(runner.score, 25);
  assert.equal(runner.eggsCollected, 1);
  assert.equal(runner.collectibles.length, 0);
  assert.deepEqual(events, ["pickup"]);
});

test("fossil shield absorbs one collision and grants brief invincibility", () => {
  const events = [];
  const runner = new DinoRunner({ getContext: () => ({}) }, () => {}, (ev) => events.push(ev));
  runner.draw = () => {};
  runner.groundY = 200;
  runner.dino.y = 160;
  runner.mode = "running";
  runner.nextObstacleAt = Infinity;
  runner.hasShield = true;
  runner.obstacles = [{ type: "cactus", x: 80, y: 164, w: 28, h: 36 }];

  runner.update(0);

  assert.equal(runner.mode, "running");
  assert.equal(runner.hasShield, false);
  assert.ok(runner.invincibleFrames > 0);
  assert.equal(runner.obstacles.length, 0);
  assert.deepEqual(events, ["shieldBreak"]);
});

test("day/night cycle progresses after 500 points and resets cleanly", () => {
  const runner = createRunner();
  runner.mode = "running";
  runner.nextObstacleAt = Infinity;
  runner.distance = 4500;

  runner.update(2);
  assert.ok(runner.score >= 500);
  assert.ok(runner.nightBlend > 0);

  runner.reset();
  assert.equal(runner.nightBlend, 0);
  assert.equal(runner.bonusScore, 0);
  assert.equal(runner.hasShield, false);
});

test("theme preference persists and rejects invalid values", () => {
  const runner = createRunner();
  assert.equal(runner.setTheme("dark"), true);
  assert.equal(readStorage("dino-dash-theme"), "dark");
  assert.equal(runner.setTheme("neon"), false);
  assert.equal(runner.theme, "dark");
});

test("audio mute state persists across instances", () => {
  setGlobal("Audio", undefined);
  setGlobal("AudioContext", undefined);
  setGlobal("webkitAudioContext", undefined);

  const audio = new AudioManager();
  assert.equal(audio.muted, false);
  assert.equal(audio.toggleMute(), true);
  assert.equal(readStorage("dino-dash-muted"), "true");

  const reloaded = new AudioManager();
  assert.equal(reloaded.muted, true);
  assert.equal(reloaded.setMuted(false), false);
  assert.equal(readStorage("dino-dash-muted"), "false");
});
