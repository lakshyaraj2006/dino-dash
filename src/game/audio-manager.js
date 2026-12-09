export class AudioManager {
  constructor() {
    this.context = null;
    this.music = new Audio(
      new URL("../../assets/audios/music.mp3", import.meta.url),
    );
    this.music.loop = true;
    this.music.preload = "auto";
    this.music.volume = 1;
    this.effects = {
      wohoo: new Audio(new URL("../../assets/audios/wohoo.mp3", import.meta.url)),
      fireworks: new Audio(new URL("../../assets/audios/fireworks.mp3", import.meta.url)),
    };
    Object.values(this.effects).forEach((audio) => {
      audio.preload = "auto";
      audio.volume = 1;
    });
  }

  unlock() {
    // Browsers require a user gesture before starting audio playback.
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    this.context ||= new AudioContextClass();
    if (this.context.state === "suspended") this.context.resume();
  }

  startMusic() {
    if (this.music.paused) this.music.play().catch(() => {});
  }

  stopMusic() {
    this.music.pause();
    this.music.currentTime = 0;
  }

  play(effect) {
    const recording = this.effects[effect];
    if (recording) {
      recording.pause();
      recording.currentTime = 0;
      recording.play().catch(() => {});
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
    Object.values(this.effects).forEach((audio) => {
      audio.pause();
      audio.currentTime = 0;
    });
    this.context?.close();
  }
}
