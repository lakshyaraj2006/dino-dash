import { readStorage, writeStorage } from "./storage.js";

const MUTE_KEY = "dino-dash-muted";

/**
 * Owns game music, recorded celebration clips, and synthesized gameplay cues.
 * @class
 */
export class AudioManager {
  constructor() {
    this.context = null;
    this.muted = readStorage(MUTE_KEY) === "true";
    this.music = this.createAudio("../../assets/audios/music.mp3");
    this.musicRequested = false;
    if (this.music) {
      this.music.loop = true;
      this.music.setAttribute?.("loop", "");
      this.music.preload = "auto";
      this.music.volume = 1;
      this.music.muted = this.muted;
      this.music.addEventListener("ended", () => {
        // Keep playback continuous if a browser misses the native loop transition.
        if (this.musicRequested && !this.muted) {
          this.music.currentTime = 0;
          this.playMedia(this.music);
        }
      });
    }
    this.effects = {
      wohoo: this.createAudio("../../assets/audios/wohoo.mp3"),
      fireworks: this.createAudio("../../assets/audios/fireworks.mp3"),
    };
    Object.values(this.effects).filter(Boolean).forEach((audio) => {
      audio.preload = "auto";
      audio.volume = 1;
      audio.muted = this.muted;
      audio.addEventListener("error", () => this.reportUnavailable());
    });
    this.available = Boolean(this.music || Object.values(this.effects).some(Boolean));
    this.synthAvailable = Boolean(globalThis.AudioContext || globalThis.webkitAudioContext);
    this.music?.addEventListener("error", () => this.reportUnavailable());
  }

  /** Persist and apply mute state across music and effects. @param {boolean} muted */
  setMuted(muted) {
    this.muted = Boolean(muted);
    writeStorage(MUTE_KEY, String(this.muted));
    if (this.music) {
      this.music.muted = this.muted;
      if (this.muted) {
        try {
          this.music.pause();
        } catch {
          // Ignore pause errors when audio is unavailable.
        }
      } else if (this.musicRequested && this.music.paused) {
        this.playMedia(this.music);
      }
    }
    Object.values(this.effects).filter(Boolean).forEach((audio) => {
      audio.muted = this.muted;
    });
    return this.muted;
  }

  /** Flip mute state and return the updated boolean. */
  toggleMute() {
    return this.setMuted(!this.muted);
  }

  /** Notify the UI that an audio resource or browser API could not be used. */
  reportUnavailable() {
    this.available = false;
    this.onUnavailable?.();
  }

  /** Create an audio element relative to this module, if supported.
   * @param {string} path
   * @returns {HTMLAudioElement|null}
   */
  createAudio(path) {
    try {
      if (typeof globalThis.Audio !== "function") return null;
      return new globalThis.Audio(new URL(path, import.meta.url));
    } catch {
      return null;
    }
  }

  /** Resume Web Audio after a user gesture, as required by browsers. */
  unlock() {
    // Browsers require a user gesture before starting audio playback.
    const AudioContextClass =
      globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContextClass) {
      this.synthAvailable = false;
      this.onUnavailable?.();
      return;
    }
    try {
      this.context ||= new AudioContextClass();
      if (this.context.state === "suspended")
        this.context.resume()?.catch(() => this.reportUnavailable());
    } catch {
      this.context = null;
      this.synthAvailable = false;
      this.onUnavailable?.();
    }
  }

  /** Start or resume the looping background track for an active run. */
  startMusic() {
    this.musicRequested = true;
    if (!this.music || this.muted) return;
    this.music.loop = true;
    this.music.muted = false;
    if (this.music.paused) this.playMedia(this.music);
  }

  /** Play a recorded sound, optionally rewinding it first.
   * @param {HTMLAudioElement} audio
   * @param {boolean} [restart]
   */
  playMedia(audio, restart = false) {
    if (this.muted) return;
    try {
      if (restart) {
        audio.pause();
        audio.currentTime = 0;
      }
      audio.play()?.catch(() => this.reportUnavailable());
    } catch {
      this.reportUnavailable();
    }
  }

  pauseMusic() {
    this.musicRequested = false;
    try {
      this.music?.pause();
    } catch {
      this.reportUnavailable();
    }
  }

  stopMusic() {
    this.musicRequested = false;
    try {
      this.music?.pause();
      if (this.music) this.music.currentTime = 0;
    } catch {
      this.reportUnavailable();
    }
  }

  /** Play a recorded effect or synthesize a short gameplay cue.
   * @param {"wohoo"|"fireworks"|"jump"|"duck"|"score"|"crash"|"pickup"|"shield"|"shieldBreak"} effect
   */
  play(effect) {
    if (this.muted) return;
    const recording = this.effects[effect];
    if (recording) {
      this.playMedia(recording, true);
      return;
    }
    if (!this.context || this.context.state !== "running") return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const volume = this.context.createGain();
    oscillator.connect(volume).connect(this.context.destination);
    if (effect === "jump") {
      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(420, now);
      oscillator.frequency.exponentialRampToValueAtTime(760, now + 0.12);
      volume.gain.setValueAtTime(0.45, now);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      oscillator.start(now);
      oscillator.stop(now + 0.15);
    } else if (effect === "duck") {
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(330, now);
      oscillator.frequency.exponentialRampToValueAtTime(145, now + 0.1);
      volume.gain.setValueAtTime(0.35, now);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      oscillator.start(now);
      oscillator.stop(now + 0.12);
    } else if (effect === "score") {
      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(587, now);
      oscillator.frequency.setValueAtTime(740, now + 0.1);
      oscillator.frequency.setValueAtTime(932, now + 0.2);
      oscillator.frequency.setValueAtTime(1175, now + 0.32);
      volume.gain.setValueAtTime(0.5, now);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
      oscillator.start(now);
      oscillator.stop(now + 0.57);
    } else if (effect === "pickup") {
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(660, now);
      oscillator.frequency.setValueAtTime(990, now + 0.08);
      volume.gain.setValueAtTime(0.45, now);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      oscillator.start(now);
      oscillator.stop(now + 0.23);
    } else if (effect === "shield") {
      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(440, now);
      oscillator.frequency.setValueAtTime(554, now + 0.07);
      oscillator.frequency.setValueAtTime(659, now + 0.14);
      oscillator.frequency.setValueAtTime(880, now + 0.21);
      volume.gain.setValueAtTime(0.45, now);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      oscillator.start(now);
      oscillator.stop(now + 0.37);
    } else if (effect === "shieldBreak") {
      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(784, now);
      oscillator.frequency.exponentialRampToValueAtTime(220, now + 0.24);
      volume.gain.setValueAtTime(0.5, now);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      oscillator.start(now);
      oscillator.stop(now + 0.27);
    } else if (effect === "crash") {
      oscillator.type = "sawtooth";
      oscillator.frequency.setValueAtTime(240, now);
      oscillator.frequency.exponentialRampToValueAtTime(65, now + 0.24);
      volume.gain.setValueAtTime(0.55, now);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      oscillator.start(now);
      oscillator.stop(now + 0.27);
    }
  }

  /** Stop media and release the Web Audio context when the game is removed. */
  destroy() {
    this.stopMusic();
    Object.values(this.effects).filter(Boolean).forEach((audio) => {
      audio.pause();
      audio.currentTime = 0;
    });
    try {
      this.context?.close()?.catch(() => {});
    } catch {
      this.context = null;
    }
  }
}
