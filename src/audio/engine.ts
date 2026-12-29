import type { Genre, Track } from '../data/catalog';

interface ChordPattern {
  chords: number[][];
  wave: OscillatorType;
  filterFreq: number;
  decay: number;
  subGain: number;
}

const GENRE_PALETTES: Record<Genre, ChordPattern> = {
  Country: {
    // G - Em - C - D warm acoustic voicing (Hz)
    chords: [
      [196.0, 246.94, 293.66, 392.0],
      [164.81, 246.94, 329.63, 392.0],
      [130.81, 196.0, 261.63, 329.63],
      [146.83, 220.0, 293.66, 369.99],
    ],
    wave: 'triangle',
    filterFreq: 1150,
    decay: 1.6,
    subGain: 0.14,
  },
  'Dark Pop': {
    // Am - F - Dm - E moody nocturnal pad
    chords: [
      [110.0, 164.81, 220.0, 261.63],
      [87.31, 130.81, 174.61, 220.0],
      [146.83, 174.61, 220.0, 293.66],
      [123.47, 164.81, 207.65, 246.94],
    ],
    wave: 'sawtooth',
    filterFreq: 560,
    decay: 2.0,
    subGain: 0.22,
  },
  'Alt-Rap': {
    // Em - C - G - B7 tension progression
    chords: [
      [82.41, 123.47, 196.0, 246.94],
      [65.41, 130.81, 196.0, 261.63],
      [98.0, 146.83, 196.0, 246.94],
      [92.5, 146.83, 185.0, 246.94],
    ],
    wave: 'square',
    filterFreq: 480,
    decay: 0.9,
    subGain: 0.24,
  },
  Instrumental: {
    // F - Dm - Bb - C cinematic waltz piano shimmer
    chords: [
      [174.61, 220.0, 261.63, 349.23],
      [146.83, 220.0, 261.63, 329.63],
      [116.54, 174.61, 233.08, 293.66],
      [130.81, 196.0, 261.63, 329.63],
    ],
    wave: 'sine',
    filterFreq: 1600,
    decay: 1.9,
    subGain: 0.12,
  },
};

/**
 * Lightweight Web Audio synthesizer producing gentle, genre-matched
 * ambient musical previews when the user hits Play in the browser.
 */
class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private stepTimer: number | null = null;
  private stepIndex = 0;
  private volume = 0.5;
  private muted = false;
  private activeTrackId: string | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.82;
      this.masterGain.gain.value = this.muted ? 0 : this.volume * 0.28;
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Autoplay restriction handled cleanly on next gesture
      });
    }
    return this.ctx;
  }

  public setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.masterGain && this.ctx) {
      const target = this.muted ? 0 : this.volume * 0.28;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.setVolume(this.volume);
  }

  public getFrequencyData(): Uint8Array | null {
    if (!this.analyser) return null;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    return data;
  }

  public start(track: Track): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    if (this.activeTrackId !== track.id) {
      this.stepIndex = 0;
      this.activeTrackId = track.id;
    }

    this.stopTimer();
    const palette = GENRE_PALETTES[track.genre];
    const beatMs = Math.round((60 / Math.max(60, track.bpm)) * 1000);
    const subStepMs = track.genre === 'Instrumental' ? Math.round(beatMs * 0.95) : Math.round(beatMs * 0.5);

    const triggerNote = () => {
      if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const notesPerBar = track.genre === 'Instrumental' ? 6 : 8;
      const barIndex = Math.floor(this.stepIndex / notesPerBar) % palette.chords.length;
      const notePos = this.stepIndex % notesPerBar;
      const chord = palette.chords[barIndex];

      // Subtle fingerpicked / arpeggiated voice
      const freq = chord[notePos % chord.length] * (notePos >= 4 && track.genre === 'Country' ? 2 : 1);
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();

      osc.type = palette.wave;
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(palette.filterFreq * (notePos === 0 ? 1.25 : 0.92), now);
      filter.Q.value = track.genre === 'Dark Pop' ? 2.4 : 1.1;

      const accent = notePos === 0 ? 0.32 : notePos % 2 === 0 ? 0.18 : 0.12;
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(accent, now + (track.genre === 'Dark Pop' ? 0.08 : 0.018));
      env.gain.exponentialRampToValueAtTime(0.0001, now + palette.decay);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + palette.decay + 0.05);

      // Gentle bass root on downbeat
      if (notePos === 0) {
        const sub = this.ctx.createOscillator();
        const subEnv = this.ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(chord[0] / 2, now);
        subEnv.gain.setValueAtTime(0.0001, now);
        subEnv.gain.linearRampToValueAtTime(palette.subGain, now + 0.03);
        subEnv.gain.exponentialRampToValueAtTime(0.0001, now + palette.decay * 1.4);
        sub.connect(subEnv);
        subEnv.connect(this.masterGain);
        sub.start(now);
        sub.stop(now + palette.decay * 1.45);
      }

      // Soft percussive pulse for Alt-Rap and Dark Pop
      if (
        (track.genre === 'Alt-Rap' && (notePos === 0 || notePos === 3 || notePos === 6)) ||
        (track.genre === 'Dark Pop' && notePos === 4)
      ) {
        const kick = this.ctx.createOscillator();
        const kickEnv = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(118, now);
        kick.frequency.exponentialRampToValueAtTime(42, now + 0.11);
        kickEnv.gain.setValueAtTime(0.28, now);
        kickEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        kick.connect(kickEnv);
        kickEnv.connect(this.masterGain);
        kick.start(now);
        kick.stop(now + 0.18);
      }

      this.stepIndex += 1;
    };

    triggerNote();
    this.stepTimer = window.setInterval(triggerNote, subStepMs);
  }

  public stop(): void {
    this.stopTimer();
  }

  private stopTimer(): void {
    if (this.stepTimer !== null) {
      window.clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
  }
}

export const audioEngine = new AmbientAudioEngine();
