export class AudioManager {
  constructor() {
    this.context = null;
    this.music = this.createAudio("../../assets/audios/music.mp3");
    if (this.music) {
      this.music.loop = true;
      this.music.preload = "auto";
      this.music.volume = 1;
    }
    this.effects = {
      wohoo: this.createAudio("../../assets/audios/wohoo.mp3"),
      fireworks: this.createAudio("../../assets/audios/fireworks.mp3"),
    };
    Object.values(this.effects).filter(Boolean).forEach((audio) => {
      audio.preload = "auto";
      audio.volume = 1;
      audio.addEventListener("error", () => this.reportUnavailable());
    });
    this.available = Boolean(this.music || Object.values(this.effects).some(Boolean));
    this.synthAvailable = Boolean(globalThis.AudioContext || globalThis.webkitAudioContext);
    this.music?.addEventListener("error", () => this.reportUnavailable());
  }

  reportUnavailable() {
    this.available = false;
    this.onUnavailable?.();
  }

  createAudio(path) {
    try {
      if (typeof globalThis.Audio !== "function") return null;
      return new globalThis.Audio(new URL(path, import.meta.url));
    } catch {
      return null;
    }
  }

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

  startMusic() {
    if (this.music?.paused) this.playMedia(this.music);
  }

  playMedia(audio, restart = false) {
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
    try {
      this.music?.pause();
    } catch {
      this.reportUnavailable();
    }
  }

  stopMusic() {
    try {
      this.music?.pause();
      if (this.music) this.music.currentTime = 0;
    } catch {
      this.reportUnavailable();
    }
  }

  play(effect) {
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
      volume.gain.setValueAtTime(1, now);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      oscillator.start(now);
      oscillator.stop(now + 0.15);
    } else if (effect === "duck") {
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(330, now);
      oscillator.frequency.exponentialRampToValueAtTime(145, now + 0.1);
      volume.gain.setValueAtTime(1, now);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      oscillator.start(now);
      oscillator.stop(now + 0.12);
    } else if (effect === "score") {
      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(587, now);
      oscillator.frequency.setValueAtTime(740, now + 0.1);
      oscillator.frequency.setValueAtTime(932, now + 0.2);
      oscillator.frequency.setValueAtTime(1175, now + 0.32);
      volume.gain.setValueAtTime(1, now);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
      oscillator.start(now);
      oscillator.stop(now + 0.57);
    } else if (effect === "crash") {
      oscillator.type = "sawtooth";
      oscillator.frequency.setValueAtTime(240, now);
      oscillator.frequency.exponentialRampToValueAtTime(65, now + 0.24);
      volume.gain.setValueAtTime(1, now);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      oscillator.start(now);
      oscillator.stop(now + 0.27);
    }
  }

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
