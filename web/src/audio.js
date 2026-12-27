/**
 * Stadium audio, synthesised at runtime.
 *
 * There are no sound files in this build: every noise here is generated with
 * the Web Audio API, which keeps the APK small and lets the crowd react to the
 * match (swells before a shot, roars on a goal, groans on a near miss).
 *
 * Everything is created lazily after the first tap, because mobile browsers
 * only allow audio once the user has interacted with the page.
 */

function noiseBuffer(ctx, seconds, kind) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  if (kind === 'pink') {
    // Voss-ish pink noise: closer to a crowd than flat white noise.
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else {
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  return buf;
}

export class StadiumAudio {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.crowdVol = 0.7;
    this.sfxVol = 0.85;
    this._lastKick = 0;
    this._lastClap = 0;
    this._excitement = 0.15;
    this._goalBoost = 0;
    this._chantPhase = 0;
  }

  init() {
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      return;
    }
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 24;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    this.crowdBus = ctx.createGain();
    this.crowdBus.gain.value = 0;
    this.crowdBus.connect(this.master);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxVol;
    this.sfxBus.connect(this.master);

    this._buildCrowd();
    this.ready = true;
  }

  resume() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  setCrowdVolume(v) {
    this.crowdVol = Math.max(0, Math.min(1, v));
    if (this.ctx) this._applyCrowdGain();
  }

  /* ------------------------------------------------------------- crowd ---- */
  _buildCrowd() {
    const ctx = this.ctx;
    const pink = noiseBuffer(ctx, 6, 'pink');
    const white = noiseBuffer(ctx, 3, 'white');

    // A wide, distant wash of voices.
    this.bedGain = ctx.createGain();
    this.bedGain.gain.value = 0.55;
    this.bedGain.connect(this.crowdBus);

    const bedA = ctx.createBufferSource();
    bedA.buffer = pink;
    bedA.loop = true;
    const bpA = ctx.createBiquadFilter();
    bpA.type = 'bandpass';
    bpA.frequency.value = 620;
    bpA.Q.value = 0.55;
    bedA.connect(bpA); bpA.connect(this.bedGain);
    bedA.start();

    const bedB = ctx.createBufferSource();
    bedB.buffer = pink;
    bedB.loop = true;
    bedB.playbackRate.value = 1.13;
    const bpB = ctx.createBiquadFilter();
    bpB.type = 'bandpass';
    bpB.frequency.value = 1500;
    bpB.Q.value = 0.7;
    const gB = ctx.createGain();
    gB.gain.value = 0.32;
    bedB.connect(bpB); bpB.connect(gB); gB.connect(this.bedGain);
    bedB.start();

    // Slow swell so the bed breathes instead of hissing.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.16;
    lfo.connect(lfoGain); lfoGain.connect(this.bedGain.gain);
    lfo.start();

    // Near-side "surge" layer used for goals and big chances.
    this.surgeGain = ctx.createGain();
    this.surgeGain.gain.value = 0.0;
    this.surgeGain.connect(this.crowdBus);
    const surge = ctx.createBufferSource();
    surge.buffer = white;
    surge.loop = true;
    const bpS = ctx.createBiquadFilter();
    bpS.type = 'bandpass';
    bpS.frequency.value = 1150;
    bpS.Q.value = 0.4;
    surge.connect(bpS); bpS.connect(this.surgeGain);
    surge.start();

    // Distant drum / clap pulse, the thing that makes it read as a stadium.
    this.clapBus = ctx.createGain();
    this.clapBus.gain.value = 0.0;
    this.clapBus.connect(this.crowdBus);

    this._applyCrowdGain();
  }

  _applyCrowdGain() {
    if (!this.ctx) return;
    const base = 0.28 * this.crowdVol;
    this.crowdBus.gain.setTargetAtTime(base + this._goalBoost * 0.5 * this.crowdVol, this.ctx.currentTime, 0.25);
    if (this.clapBus) this.clapBus.gain.setTargetAtTime((0.06 + this._excitement * 0.22) * this.crowdVol, this.ctx.currentTime, 0.4);
  }

  /** 0 = dead quiet, 1 = frantic. Called from the match loop. */
  setExcitement(x) {
    this._excitement = Math.max(0, Math.min(1, x));
    if (this.ctx && Math.random() < 0.02) this._applyCrowdGain();
  }

  startCrowd() {
    this.init();
    if (!this.ctx) return;
    this._applyCrowdGain();
  }

  /* --------------------------------------------------------------- sfx ---- */
  _env(node, t0, attack, decay, peak) {
    const g = node.gain;
    g.cancelScheduledValues(t0);
    g.setValueAtTime(0.0001, t0);
    g.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    g.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  }

  _noiseBurst(dur, filterType, freq, q, gain, when = 0) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this._white || (this._white = noiseBuffer(ctx, 1.2, 'white'));
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    src.connect(f); f.connect(g); g.connect(this.sfxBus);
    this._env(g, t0, 0.004, dur, gain);
    src.start(t0, Math.random() * 0.6, dur + 0.08);
    src.stop(t0 + dur + 0.1);
  }

  kick(power = 0.6) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (now - this._lastKick < 0.045) return;
    this._lastKick = now;
    const t0 = now;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const p = 0.35 + power * 0.65;
    osc.frequency.setValueAtTime(180 * p + 70, t0);
    osc.frequency.exponentialRampToValueAtTime(52, t0 + 0.09);
    const g = ctx.createGain();
    osc.connect(g); g.connect(this.sfxBus);
    this._env(g, t0, 0.005, 0.11, 0.32 * p);
    osc.start(t0); osc.stop(t0 + 0.16);
    this._noiseBurst(0.05, 'highpass', 2400, 0.8, 0.10 * p, 0);
  }

  net() {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1750, t0);
    osc.frequency.exponentialRampToValueAtTime(900, t0 + 0.18);
    const g = ctx.createGain();
    osc.connect(g); g.connect(this.sfxBus);
    this._env(g, t0, 0.003, 0.22, 0.10);
    osc.start(t0); osc.stop(t0 + 0.3);
    this._noiseBurst(0.18, 'bandpass', 1500, 0.6, 0.14, 0);
  }

  tackle() {
    this._noiseBurst(0.13, 'lowpass', 700, 0.9, 0.22, 0);
    this._noiseBurst(0.07, 'bandpass', 2600, 0.7, 0.07, 0.01);
  }

  save() {
    this._noiseBurst(0.09, 'bandpass', 900, 0.8, 0.16, 0);
  }

  post() {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, t0);
    const g = ctx.createGain();
    osc.connect(g); g.connect(this.sfxBus);
    this._env(g, t0, 0.002, 0.5, 0.12);
    osc.start(t0); osc.stop(t0 + 0.6);
  }

  whistle(kind = 'short') {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const pattern = kind === 'long' ? [[0, 0.55]]
      : kind === 'full' ? [[0, 0.28], [0.36, 0.28], [0.72, 0.7]]
        : kind === 'double' ? [[0, 0.16], [0.24, 0.16]]
          : [[0, 0.22]];
    for (const [delay, dur] of pattern) {
      const start = t0 + delay;
      const g = ctx.createGain();
      g.connect(this.sfxBus);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.11, start + 0.015);
      g.gain.setValueAtTime(0.11, start + dur * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      for (const [f, det] of [[2380, 0], [3170, 8]]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(f, start);
        o.detune.setValueAtTime(det, start);
        // pea-whistle trill
        const vib = ctx.createOscillator();
        vib.frequency.value = 26 + Math.random() * 6;
        const vibG = ctx.createGain();
        vibG.gain.value = 90;
        vib.connect(vibG); vibG.connect(o.frequency);
        o.connect(g);
        o.start(start); o.stop(start + dur + 0.05);
        vib.start(start); vib.stop(start + dur + 0.05);
      }
      this._noiseBurst(0.05, 'bandpass', 3000, 1.2, 0.03, delay);
    }
  }

  ui(kind = 'move') {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(kind === 'select' ? 1180 : 720, t0);
    if (kind === 'select') osc.frequency.exponentialRampToValueAtTime(1560, t0 + 0.07);
    const g = ctx.createGain();
    osc.connect(g); g.connect(this.sfxBus);
    this._env(g, t0, 0.004, kind === 'select' ? 0.16 : 0.07, 0.06);
    osc.start(t0); osc.stop(t0 + 0.2);
  }

  /** Crowd roar, layered so it grows instead of just getting louder. */
  goal() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    this._goalBoost = 1;
    this._applyCrowdGain();
    this.surgeGain.gain.cancelScheduledValues(t0);
    this.surgeGain.gain.setValueAtTime(0.02, t0);
    this.surgeGain.gain.exponentialRampToValueAtTime(0.55, t0 + 0.28);
    this.surgeGain.gain.setTargetAtTime(0.18, t0 + 1.6, 0.9);
    this.surgeGain.gain.setTargetAtTime(0.02, t0 + 4.2, 1.4);
    // three big claps under the roar
    for (let i = 0; i < 3; i++) this._noiseBurst(0.09, 'bandpass', 900 + i * 120, 0.7, 0.10, i * 0.13);
    setTimeout(() => { this._goalBoost = 0.35; this._applyCrowdGain(); }, 3200);
    setTimeout(() => { this._goalBoost = 0; this._applyCrowdGain(); }, 8000);
  }

  /** The "ooooh" of a near miss: a quick swell that falls away. */
  groan() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    this.surgeGain.gain.cancelScheduledValues(t0);
    this.surgeGain.gain.setValueAtTime(this.surgeGain.gain.value, t0);
    this.surgeGain.gain.exponentialRampToValueAtTime(0.30, t0 + 0.16);
    this.surgeGain.gain.setTargetAtTime(0.01, t0 + 0.3, 0.45);
  }

  /** Anticipation before a shot on goal. */
  tense() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    this.surgeGain.gain.cancelScheduledValues(t0);
    this.surgeGain.gain.setValueAtTime(this.surgeGain.gain.value, t0);
    this.surgeGain.gain.linearRampToValueAtTime(0.16, t0 + 0.5);
    this.surgeGain.gain.setTargetAtTime(0.01, t0 + 1.1, 0.6);
  }
}

export const Audio = new StadiumAudio();
