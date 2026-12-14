export const REPLAY_SOUNDTRACKS = [
  { id: 'apex-horizon', name: 'Apex Horizon (Synth Drive)' },
  { id: 'veloce-strings', name: 'Veloce Ostinato (Cinematic)' },
  { id: 'midnight-drift', name: 'Midnight Wangan (Deep Bass)' },
  { id: 'pure-engine', name: 'Pure Engine & Track Ambience' }
];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.exportDest = null;
    this.initialized = false;
    this.muted = false;
    this.engineVol = 0.72;
    this.musicVol = 0.52;
    this.musicPlaying = null;
    this.musicTimer = null;
    this.musicStep = 0;

    // Engine voices
    this.osc1 = null;
    this.osc2 = null;
    this.subOsc = null;
    this.turboOsc = null;
    this.turboGain = null;
    this.engineFilter = null;
    this.engineGain = null;

    // Tire / rain noise
    this.tireFilter = null;
    this.tireGain = null;
    this.rainFilter = null;
    this.rainGain = null;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);

      if (this.ctx.createMediaStreamDestination) {
        this.exportDest = this.ctx.createMediaStreamDestination();
        this.masterGain.connect(this.exportDest);
      }

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.engineVol;
      this.sfxGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVol * 0.4;
      this.musicGain.connect(this.masterGain);

      this._setupEngineNodes();
      this._setupNoiseNodes();
      this.initialized = true;
    } catch {
      // Headless / blocked audio context safely ignored
    }
  }

  _setupEngineNodes() {
    const ctx = this.ctx;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 320;
    this.engineFilter.Q.value = 2.6;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc1.frequency.value = 65;

    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'triangle';
    this.osc2.frequency.value = 130;

    this.subOsc = ctx.createOscillator();
    this.subOsc.type = 'sine';
    this.subOsc.frequency.value = 32.5;

    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 1400;
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0.0;

    this.osc1.connect(this.engineFilter);
    this.osc2.connect(this.engineFilter);
    this.subOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);

    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.sfxGain);

    this.osc1.start();
    this.osc2.start();
    this.subOsc.start();
    this.turboOsc.start();
  }

  _setupNoiseNodes() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const tireSrc = ctx.createBufferSource();
    tireSrc.buffer = buf;
    tireSrc.loop = true;
    this.tireFilter = ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 1150;
    this.tireFilter.Q.value = 3.2;
    this.tireGain = ctx.createGain();
    this.tireGain.gain.value = 0.0;
    tireSrc.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.sfxGain);
    tireSrc.start();

    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = buf;
    rainSrc.loop = true;
    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'highpass';
    this.rainFilter.frequency.value = 1800;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0.0;
    rainSrc.connect(this.rainFilter);
    this.rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.sfxGain);
    rainSrc.start();
  }

  setVolumes(engineVol, musicVol) {
    this.engineVol = engineVol;
    this.musicVol = musicVol;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(engineVol, this.ctx.currentTime, 0.05);
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(musicVol * 0.4, this.ctx.currentTime, 0.05);
    }
  }

  updateDriving(rpm, maxRpm, throttle, tireSlip, speedKmh, rainIntensity = 0, turbo = false, active = true) {
    if (!this.initialized || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      this.tireGain.gain.setTargetAtTime(0, t, 0.08);
      this.rainGain.gain.setTargetAtTime(0, t, 0.08);
      this.turboGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }

    const rpmNorm = Math.max(0.1, Math.min(1.1, rpm / Math.max(4000, maxRpm)));
    const baseHz = 36 + rpmNorm * 165;
    this.osc1.frequency.setTargetAtTime(baseHz, t, 0.03);
    this.osc2.frequency.setTargetAtTime(baseHz * 1.995, t, 0.03);
    this.subOsc.frequency.setTargetAtTime(baseHz * 0.5, t, 0.03);
    this.engineFilter.frequency.setTargetAtTime(220 + rpmNorm * 1450 + throttle * 520, t, 0.04);
    this.engineGain.gain.setTargetAtTime(0.11 + throttle * 0.11 + rpmNorm * 0.06, t, 0.04);

    if (turbo && rpmNorm > 0.45) {
      this.turboOsc.frequency.setTargetAtTime(1100 + rpmNorm * 2400, t, 0.05);
      this.turboGain.gain.setTargetAtTime(throttle * (rpmNorm - 0.4) * 0.035, t, 0.05);
    } else {
      this.turboGain.gain.setTargetAtTime(0, t, 0.05);
    }

    const slipLvl = Math.max(0, Math.min(1, (tireSlip - 0.14) * 1.8)) * Math.min(1, speedKmh / 45);
    this.tireFilter.frequency.setTargetAtTime(rainIntensity > 0.3 ? 1900 : 1120 + slipLvl * 350, t, 0.04);
    this.tireGain.gain.setTargetAtTime(slipLvl * 0.16, t, 0.04);

    const rainLvl = rainIntensity * (0.04 + Math.min(0.1, speedKmh / 2400));
    this.rainGain.gain.setTargetAtTime(rainLvl, t, 0.08);
  }

  playTone(freq, duration = 0.12, type = 'sine', vol = 0.25) {
    if (!this.initialized || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  playShiftPop() {
    this.playTone(95, 0.07, 'triangle', 0.16);
  }

  playImpact(strength = 0.5) {
    if (!this.initialized || !this.ctx) return;
    const s = Math.min(1, Math.max(0.15, strength));
    this.playTone(68, 0.18, 'sawtooth', 0.3 * s);
    this.playTone(138, 0.12, 'square', 0.14 * s);
  }

  playPitCue() {
    this.playTone(580, 0.08, 'square', 0.14);
    setTimeout(() => this.playTone(760, 0.1, 'square', 0.14), 110);
  }

  playCountdown(go = false) {
    this.playTone(go ? 880 : 440, go ? 0.34 : 0.14, 'triangle', 0.24);
  }

  startSoundtrack(trackId = 'apex-horizon') {
    this.stopSoundtrack();
    if (!this.initialized || !this.ctx || trackId === 'pure-engine') return;
    this.musicPlaying = trackId;
    this.musicStep = 0;

    const scales = {
      'apex-horizon': { bpm: 124, bass: [55, 55, 65.4, 73.4, 55, 55, 82.4, 73.4], lead: [220, 261.6, 293.7, 329.6, 392, 329.6, 293.7, 261.6], wave: 'sawtooth' },
      'veloce-strings': { bpm: 108, bass: [65.4, 65.4, 58.3, 58.3, 49.0, 49.0, 55.0, 61.7], lead: [261.6, 329.6, 392, 440, 392, 329.6, 293.7, 246.9], wave: 'triangle' },
      'midnight-drift': { bpm: 132, bass: [49.0, 49.0, 49.0, 65.4, 55.0, 55.0, 58.3, 61.7], lead: [196, 233.1, 293.7, 349.2, 293.7, 233.1, 220, 196], wave: 'square' }
    };
    const cfg = scales[trackId] || scales['apex-horizon'];
    const stepMs = (60 / cfg.bpm / 2) * 1000;

    this.musicTimer = setInterval(() => {
      if (!this.ctx || !this.musicPlaying) return;
      const t = this.ctx.currentTime;
      const i = this.musicStep % cfg.bass.length;
      const bFreq = cfg.bass[i];
      const lFreq = cfg.lead[(this.musicStep * 2 + (i % 3)) % cfg.lead.length];

      const bOsc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bOsc.type = 'triangle';
      bOsc.frequency.setValueAtTime(bFreq, t);
      bGain.gain.setValueAtTime(0.24, t);
      bGain.gain.exponentialRampToValueAtTime(0.001, t + stepMs / 1000 * 0.9);
      bOsc.connect(bGain);
      bGain.connect(this.musicGain);
      bOsc.start(t);
      bOsc.stop(t + stepMs / 1000);

      if (this.musicStep % 2 === 0) {
        const lOsc = this.ctx.createOscillator();
        const lFilter = this.ctx.createBiquadFilter();
        const lGain = this.ctx.createGain();
        lOsc.type = cfg.wave;
        lOsc.frequency.setValueAtTime(lFreq, t);
        lFilter.type = 'lowpass';
        lFilter.frequency.setValueAtTime(980, t);
        lGain.gain.setValueAtTime(0.1, t);
        lGain.gain.exponentialRampToValueAtTime(0.001, t + stepMs / 1000 * 1.6);
        lOsc.connect(lFilter);
        lFilter.connect(lGain);
        lGain.connect(this.musicGain);
        lOsc.start(t);
        lOsc.stop(t + stepMs / 1000 * 1.7);
      }
      this.musicStep += 1;
    }, stepMs);
  }

  stopSoundtrack() {
    this.musicPlaying = null;
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  getExportAudioStream() {
    if (!this.exportDest) return null;
    return this.exportDest.stream;
  }
}
