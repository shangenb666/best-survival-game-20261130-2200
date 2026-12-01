// Ashenvale — sound.
//
// Every sound is synthesised with the Web Audio API at play time: no audio
// files are shipped, nothing is fetched, and the game stays silent until
// the player first interacts (browsers require a user gesture before audio
// may start). A tiny noise buffer stands in for fire crackle and rain.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.crackleTimer = 0;
  }

  // Call from the first user gesture; safe to call repeatedly.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
    } catch (e) {
      this.ctx = null;
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.32;
  }

  // One short oscillator blip with a pitch slide and an exponential fade.
  blip(freqA, freqB, dur, type, vol) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freqA, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqB), t + dur);
    g.gain.setValueAtTime(vol || 0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // A burst of filtered noise: used for chops, thuds and crackles.
  // Durations stay under 0.2s so effects never overlap into a drone.
  noise(dur, filterFreq, vol, type) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type || 'lowpass';
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol || 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
  }

  chop() {
    this.noise(0.09, 900, 0.5);
    this.blip(180, 70, 0.08, 'triangle', 0.3);
  }

  pickup() {
    this.blip(660, 990, 0.09, 'sine', 0.22);
  }

  craft() {
    this.blip(520, 520, 0.07, 'triangle', 0.2);
    setTimeout(() => this.blip(780, 780, 0.09, 'triangle', 0.2), 70);
    setTimeout(() => this.blip(1040, 1040, 0.12, 'sine', 0.18), 140);
  }

  eat() {
    this.blip(300, 180, 0.1, 'square', 0.12);
    setTimeout(() => this.blip(260, 150, 0.1, 'square', 0.12), 110);
  }

  drink() {
    this.blip(500, 700, 0.12, 'sine', 0.15);
    setTimeout(() => this.blip(600, 850, 0.12, 'sine', 0.15), 130);
  }

  hurt() {
    this.blip(140, 60, 0.18, 'sawtooth', 0.3);
    this.noise(0.12, 400, 0.3);
  }

  wolfBite() {
    this.noise(0.15, 1200, 0.4, 'bandpass');
    this.blip(220, 90, 0.15, 'sawtooth', 0.25);
  }

  // A wolf howl: a sine that rises, holds, then falls away.
  howl() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, t);
    osc.frequency.linearRampToValueAtTime(520, t + 0.5);
    osc.frequency.linearRampToValueAtTime(470, t + 0.9);
    osc.frequency.linearRampToValueAtTime(300, t + 1.4);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 1.6);
  }

  build() {
    this.noise(0.12, 700, 0.4);
    this.blip(240, 320, 0.1, 'triangle', 0.2);
  }

  click() {
    this.blip(800, 800, 0.04, 'square', 0.1);
  }

  achievement() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => setTimeout(() => this.blip(f, f, 0.16, 'triangle', 0.2), i * 90));
  }

  daySting() {
    this.blip(392, 392, 0.2, 'triangle', 0.15);
    setTimeout(() => this.blip(523, 523, 0.3, 'triangle', 0.15), 160);
  }

  nightSting() {
    this.blip(220, 165, 0.35, 'triangle', 0.18);
    setTimeout(() => this.blip(165, 110, 0.4, 'triangle', 0.15), 220);
  }

  // Ambient fire crackle, called from the game loop while a lit campfire
  // is on screen; throttled internally so it stays a soft patter.
  maybeCrackle(dt, nearFire) {
    if (!this.ctx || this.muted || !nearFire) return;
    this.crackleTimer -= dt;
    if (this.crackleTimer <= 0) {
      this.crackleTimer = 0.12 + Math.random() * 0.35;
      this.noise(0.05, 2400, 0.05 + Math.random() * 0.06, 'highpass');
    }
  }
}
