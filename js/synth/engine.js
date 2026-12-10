// Owns the AudioContext, the effects chain and the sounding voices;
// applies app state.
import { Voice } from './voice.js';
import { Rhythm } from './rhythm.js';
import { createEnsemble, createSpace } from './effects.js';
import { voiceFrequency } from '../tuning.js';

const MOD_INTERVAL_MS = 50;

// Stretch slider (0..1) → inharmonicity coefficient B.
export const stretchToB = (v) => 0.0015 * v * v;

export class Engine {
  constructor() {
    this.ctx = null;
    this.voices = new Map(); // state voice id -> Voice
    this.running = false;
    this.rhythm = null;
    this.mediaMode = false;
    this.state = null;
  }

  ensureContext() {
    if (this.ctx) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    this.ensemble = createEnsemble(ctx);
    this.space = createSpace(ctx);
    // Gentle limiter: stacked drones, sweeps and plucks could otherwise clip.
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -8;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 8;
    this.limiter.attack.value = 0.01;
    this.limiter.release.value = 0.25;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 8192;
    this.analyser.smoothingTimeConstant = 0.7;
    this.master.connect(this.ensemble.input);
    this.ensemble.output.connect(this.space.input);
    this.space.output.connect(this.limiter).connect(this.analyser);
    this.connectOutput();

    this.buffers = { noise: whiteNoise(ctx, 3), slow: smoothNoise(ctx, 10, 18) };
    this.rhythm = new Rhythm(this);
  }

  // Normal mode plays straight to the speakers. Media mode routes through an
  // <audio> element, which on Android shows media controls and is less likely
  // to be paused when the screen turns off.
  connectOutput() {
    this.analyser.disconnect();
    if (this.mediaMode) {
      this.streamDest ??= this.ctx.createMediaStreamDestination();
      this.analyser.connect(this.streamDest);
      this.audioEl ??= new Audio();
      this.audioEl.srcObject = this.streamDest.stream;
      if (this.running) this.audioEl.play().catch(() => {});
    } else {
      this.analyser.connect(this.ctx.destination);
      this.audioEl?.pause();
    }
  }

  setMediaMode(on) {
    if (on === this.mediaMode) return;
    this.mediaMode = on;
    if (this.ctx) this.connectOutput();
  }

  async start(state) {
    this.ensureContext();
    await this.ctx.resume();
    this.running = true;
    if (this.mediaMode) this.audioEl?.play().catch(() => {});
    this.apply(state);
    let last = performance.now();
    this.modTimer = setInterval(() => {
      const now = performance.now();
      this.modulate(Math.min(0.5, (now - last) / 1000));
      last = now;
    }, MOD_INTERVAL_MS);
    this.rhythm.start();
  }

  stop() {
    this.running = false;
    for (const v of this.voices.values()) v.stop();
    this.voices.clear();
    clearInterval(this.modTimer);
    this.rhythm?.stop();
    if (this.mediaMode) setTimeout(() => !this.running && this.audioEl?.pause(), 600);
  }

  // Resonance sweep: a peak glides between two harmonics, one cycle every
  // `sweepBeats` beats, eased at the ends.
  sweepAt(time) {
    const s = this.state;
    if (!s || !(s.motion.sweep > 0)) return null;
    const r = s.rhythm;
    const lo = Math.min(r.sweepLow, r.sweepHigh);
    const hi = Math.max(r.sweepLow, r.sweepHigh);
    const cycles = (time * s.tempo) / 60 / r.sweepBeats;
    const centre = lo + (hi - lo) * (0.5 - 0.5 * Math.cos(2 * Math.PI * cycles));
    return { amount: s.motion.sweep, centre, width: 1.3 };
  }

  modulate(dt) {
    if (!this.running) return;
    const sweep = this.sweepAt(this.ctx.currentTime);
    for (const v of this.voices.values()) v.modulate(dt, sweep);
  }

  // Bring the sound in line with the app state. Cheap enough to call on every change.
  apply(state) {
    this.state = state;
    if (!this.running) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(state.volume, t, 0.05);
    this.ensemble.setAmount(state.colour.ensemble);
    this.space.setAmount(state.colour.space);
    const m = state.motion;
    const timbre = {
      harmonics: state.harmonics,
      brightness: state.brightness,
      body: state.body,
      reed: state.colour.reed,
      bow: state.colour.bow,
    };
    const B = stretchToB(state.stretch);

    const wanted = new Set();
    for (const sv of state.voices) {
      wanted.add(sv.id);
      const freq = voiceFrequency(state.tonic, state.a4, sv.interval, state.temperament, sv.cents);
      let v = this.voices.get(sv.id);
      if (!v) {
        v = new Voice(this.ctx, this.master, this.buffers);
        v.level = sv.level;
        v.vibratoJitter = 1 + (Math.random() - 0.5) * 0.12; // voices don't wobble in lockstep
        v.stretch = B;
        v.timbre = timbre;
        v.setFrequency(freq, false);
        v.start();
        this.voices.set(sv.id, v);
      } else {
        v.setLevel(sv.level);
        const timbreChanged = !sameTimbre(v.timbre, timbre);
        v.timbre = timbre; // retuning below re-applies the current timbre
        v.setStretch(B);
        if (Math.abs(v.freq - freq) > 1e-6) v.setFrequency(freq);
        else if (timbreChanged) v.setTimbre(timbre);
      }
      v.interval = sv.interval;
      v.setVibrato(m.vibrato, m.vibratoRate * v.vibratoJitter);
      v.setColours(state.colour);
      v.setDrift(m.drift);
    }
    for (const [id, v] of this.voices) {
      if (!wanted.has(id)) {
        v.stop();
        this.voices.delete(id);
      }
    }
    this.rhythm.configure({ tempo: state.tempo, shimmer: m.shimmer, pluck: m.pluck, rhythm: state.rhythm });
  }
}

function sameTimbre(a, b) {
  return a.harmonics === b.harmonics && a.brightness === b.brightness && a.body === b.body && a.reed === b.reed && a.bow === b.bow;
}

function whiteNoise(ctx, seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

// Smooth random wander in ±1: random points `rate` times a second, joined by
// cosine interpolation. Loops seamlessly (last point = first point).
function smoothNoise(ctx, seconds, rate) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const points = Math.floor(seconds * rate);
  const p = Array.from({ length: points }, () => Math.random() * 2 - 1);
  p.push(p[0]);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const x = (i / len) * points;
    const k = Math.floor(x);
    const f = (1 - Math.cos((x - k) * Math.PI)) / 2;
    d[i] = p[k] + (p[k + 1] - p[k]) * f;
  }
  return buf;
}
