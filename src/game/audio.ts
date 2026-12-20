import type { SimEvent, TimePhase } from './types.ts';

const MUTE_KEY = 'tiger_rush_muted';

export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private muted = false;
  private unlocked = false;
  private heartbeatAccum = 0;
  private natureAccum = 2.4;
  private active = false;
  private activeVoices = new Set<OscillatorNode>();

  constructor() {
    try {
      this.muted = window.localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
    try {
      window.localStorage.setItem(MUTE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage failures in sandboxed contexts
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(next ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Must be called strictly inside a user gesture handler (click/tap/keydown). */
  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.72;
      master.connect(ctx.destination);

      // Soft ambient jungle breeze (filtered brown/pink-ish noise loop)
      const bufSize = ctx.sampleRate * 3;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.03 * white) / 1.03;
        lastOut = data[i];
        data[i] *= 2.4;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 340;
      filter.Q.value = 0.7;

      const ambGain = ctx.createGain();
      ambGain.gain.value = 0.0;

      noiseSrc.connect(filter);
      filter.connect(ambGain);
      ambGain.connect(master);
      noiseSrc.start();

      this.ctx = ctx;
      this.masterGain = master;
      this.ambientGain = ambGain;
      this.ambientFilter = filter;
      this.unlocked = true;

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // Gracefully stay silent if audio cannot initialize
    }
  }

  public setPlaying(playing: boolean): void {
    this.active = playing;
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    this.ambientGain.gain.setTargetAtTime(playing ? 0.16 : 0.04, now, 0.35);
  }

  public reset(): void {
    this.heartbeatAccum = 0;
    this.natureAccum = 2.4;
    for (const osc of this.activeVoices) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Voice may have already ended
      }
    }
    this.activeVoices.clear();
    if (this.ctx && this.ambientFilter) {
      this.ambientFilter.frequency.setTargetAtTime(420, this.ctx.currentTime, 0.12);
    }
  }

  public update(dt: number, stress: number, phase: TimePhase, playing: boolean): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;

    // Modulate breeze filter slightly across day -> night
    if (this.ambientFilter) {
      const targetFreq = phase === 'day' ? 420 : phase === 'dusk' ? 300 : 210;
      this.ambientFilter.frequency.setTargetAtTime(targetFreq, now, 0.6);
    }

    if (!playing || !this.active) return;

    // Occasional distant bird (day) or soft cricket (dusk/night)
    this.natureAccum -= dt;
    if (this.natureAccum <= 0) {
      if (phase === 'day') {
        this.natureAccum = 3.2 + Math.random() * 4.5;
        this.playBirdChirp();
      } else {
        this.natureAccum = phase === 'night' ? 1.6 + Math.random() * 2.4 : 2.6 + Math.random() * 3.2;
        this.playCricket();
      }
    }

    // Heartbeat that speeds up with tiger stress
    if (stress > 20) {
      const intensity = Math.min(1, (stress - 20) / 80);
      const bpm = 54 + intensity * 86; // 54..140 BPM
      const interval = 60 / bpm;
      this.heartbeatAccum += dt;
      if (this.heartbeatAccum >= interval) {
        this.heartbeatAccum -= interval;
        this.playHeartbeat(0.08 + intensity * 0.28);
      }
    } else {
      this.heartbeatAccum = 0;
    }
  }

  public handleEvent(ev: SimEvent): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    if (this.ctx.state !== 'running') return;

    switch (ev.type) {
      case 'responderPlaced':
        this.playTone(260, 390, 0.11, 'triangle', 0.18);
        break;
      case 'responderRecalled':
        this.playTone(340, 210, 0.09, 'sine', 0.12);
        break;
      case 'ping':
        this.playPing();
        break;
      case 'lure':
        this.playLure();
        break;
      case 'tooClose':
        this.playTone(190, 150, 0.14, 'sawtooth', 0.08);
        break;
      case 'panic':
        this.playPanic();
        break;
      case 'guided':
        this.playTone(520 + Math.min(6, ev.value ?? 1) * 42, 660 + Math.min(6, ev.value ?? 1) * 42, 0.14, 'sine', 0.12);
        break;
      case 'calm':
      case 'calmingHold':
        this.playTone(440, 554.37, 0.22, 'sine', 0.14);
        break;
      case 'villagerSafe':
        this.playChord([523.25, 659.25, 783.99], 0.45, 0.14);
        break;
      case 'win':
        this.playWinFanfare();
        break;
      case 'lose':
        this.playLoseCadence();
        break;
      default:
        break;
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.02, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    this.activeVoices.add(osc);
    osc.onended = () => {
      this.activeVoices.delete(osc);
      try {
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playHeartbeat(volume: number): void {
    this.playTone(68, 42, 0.12, 'sine', volume, 0);
    this.playTone(62, 38, 0.14, 'sine', volume * 0.72, 0.14);
  }

  private playPing(): void {
    this.playTone(880, 1320, 0.16, 'sine', 0.18, 0);
    this.playTone(1320, 990, 0.65, 'sine', 0.14, 0.09);
  }

  private playLure(): void {
    // Gentle calming pentatonic chime
    this.playTone(392, 392, 0.7, 'sine', 0.14, 0);
    this.playTone(587.33, 587.33, 0.85, 'sine', 0.12, 0.12);
    this.playTone(493.88, 493.88, 0.9, 'triangle', 0.08, 0.26);
  }

  private playPanic(): void {
    this.playTone(140, 58, 0.42, 'sawtooth', 0.16, 0);
    this.playTone(98, 46, 0.48, 'triangle', 0.22, 0.06);
  }

  private playChord(freqs: number[], duration: number, volume: number): void {
    freqs.forEach((f, i) => {
      this.playTone(f, f, duration, 'sine', volume / Math.sqrt(freqs.length), i * 0.06);
    });
  }

  private playWinFanfare(): void {
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((n, i) => {
      this.playTone(n, n, 0.55, 'triangle', 0.18, i * 0.11);
      this.playTone(n * 2, n * 2, 0.4, 'sine', 0.06, i * 0.11 + 0.02);
    });
  }

  private playLoseCadence(): void {
    const notes = [349.23, 311.13, 261.63];
    notes.forEach((n, i) => {
      this.playTone(n, n * 0.98, 0.48, 'sine', 0.15, i * 0.16);
    });
  }

  private playBirdChirp(): void {
    const base = 1600 + Math.random() * 900;
    this.playTone(base, base * 1.28, 0.09, 'sine', 0.028, 0);
    this.playTone(base * 1.18, base * 1.42, 0.08, 'sine', 0.024, 0.12);
  }

  private playCricket(): void {
    const base = 3600 + Math.random() * 450;
    for (let i = 0; i < 3; i++) {
      this.playTone(base, base * 1.03, 0.032, 'sine', 0.015, i * 0.055);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.ambientGain = null;
      this.ambientFilter = null;
      this.unlocked = false;
    }
  }
}
