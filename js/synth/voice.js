// One drone note built by additive synthesis: a sine oscillator per harmonic,
// each with its own gains, so every overtone can be shaped independently.
// Colour layers (breath, reed, bow) are noise-based textures on top.
import { MAX_HARMONICS, MAX_FREQ } from './constants.js';
import { bodyGain } from './shapes.js';

export { MAX_HARMONICS };
const TARGET_RMS = 0.2; // loudness normalisation so sounds are equally loud

export class Voice {
  // buffers: { noise: white noise, slow: smooth random ±1 at ~20 Hz }
  constructor(ctx, destination, buffers) {
    this.ctx = ctx;
    this.freq = 110;
    this.level = 1;
    this.stretch = 0; // inharmonicity coefficient B
    this.timbre = { harmonics: [], brightness: 0.5, body: 'none', reed: 0, bow: 0 };
    this.base = new Float32Array(MAX_HARMONICS);
    this.drift = new Float32Array(MAX_HARMONICS).fill(1);
    this.driftTarget = new Float32Array(MAX_HARMONICS).fill(1);
    this.lastGain = new Float32Array(MAX_HARMONICS).fill(-1);
    this.driftAmount = 0;
    this.driftClock = 0;
    this.norm = 1;
    this.breathAmount = 0;
    this.stopped = false;
    this.sources = [];

    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(destination);

    // Harmonics sum through a "flutter" gain that the bow layer wobbles.
    this.flutter = ctx.createGain();
    this.flutter.connect(this.out);

    // Pitch modulators, all in cents on every oscillator's detune:
    // vibrato LFO, plus smooth random bow jitter.
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 4.5;
    this.lfoDepth = ctx.createGain();
    this.lfoDepth.gain.value = 0;
    this.lfo.connect(this.lfoDepth);
    this.sources.push(this.lfo);

    const slow = this.loopSource(buffers.slow);
    this.jitterDepth = ctx.createGain();
    this.jitterDepth.gain.value = 0;
    this.flutterDepth = ctx.createGain();
    this.flutterDepth.gain.value = 0;
    slow.connect(this.jitterDepth);
    slow.connect(this.flutterDepth).connect(this.flutter.gain);

    this.oscs = [];
    this.hGains = []; // steady level (preset, drift, sweep)
    this.sGains = []; // shimmer swells
    this.pGains = []; // plucks
    for (let i = 0; i < MAX_HARMONICS; i++) {
      const osc = ctx.createOscillator();
      osc.frequency.value = this.partialFreq(i + 1);
      this.lfoDepth.connect(osc.detune);
      this.jitterDepth.connect(osc.detune);
      for (const list of [this.hGains, this.sGains, this.pGains]) {
        const g = ctx.createGain();
        g.gain.value = 0;
        osc.connect(g).connect(this.flutter);
        list.push(g);
      }
      this.oscs.push(osc);
      this.sources.push(osc);
    }

    // Breath: band-passed noise, wandering slightly in level.
    this.breathFilter = ctx.createBiquadFilter();
    this.breathFilter.type = 'bandpass';
    this.breathFilter.Q.value = 1.2;
    this.breathGain = ctx.createGain();
    this.breathGain.gain.value = 0;
    this.loopSource(buffers.noise).connect(this.breathFilter).connect(this.breathGain).connect(this.out);

    // Reed: noise ring-modulated by a sawtooth at the fundamental, so the
    // noise buzzes at the note's pitch, then band-passed into the reedy range.
    this.reedRing = ctx.createGain();
    this.reedRing.gain.value = 0;
    this.reedOsc = ctx.createOscillator();
    this.reedOsc.type = 'sawtooth';
    this.lfoDepth.connect(this.reedOsc.detune);
    this.reedOsc.connect(this.reedRing.gain);
    this.sources.push(this.reedOsc);
    this.reedFilter = ctx.createBiquadFilter();
    this.reedFilter.type = 'bandpass';
    this.reedFilter.frequency.value = 1800;
    this.reedFilter.Q.value = 0.9;
    this.reedGain = ctx.createGain();
    this.reedGain.gain.value = 0;
    this.loopSource(buffers.noise).connect(this.reedRing).connect(this.reedFilter).connect(this.reedGain).connect(this.out);

    // Bow hair: high, airy scratch noise.
    this.bowFilter = ctx.createBiquadFilter();
    this.bowFilter.type = 'highpass';
    this.bowFilter.frequency.value = 2500;
    this.bowGain = ctx.createGain();
    this.bowGain.gain.value = 0;
    this.loopSource(buffers.noise).connect(this.bowFilter).connect(this.bowGain).connect(this.out);
  }

  loopSource(buffer) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.startOffset = Math.random() * buffer.duration; // decorrelate voices/layers
    this.sources.push(src);
    return src;
  }

  // Frequency of partial n, including inharmonic stretch.
  partialFreq(n) {
    return this.freq * n * Math.sqrt(1 + this.stretch * n * n);
  }

  audible(n) {
    return this.partialFreq(n) < MAX_FREQ;
  }

  start() {
    const t = this.ctx.currentTime;
    for (const s of this.sources) s.start(t, s.startOffset ?? 0);
    this.out.gain.setTargetAtTime(this.level, t, 0.15);
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    const t = this.ctx.currentTime;
    const g = this.out.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.setTargetAtTime(0, t, 0.12);
    for (const s of this.sources) s.stop(t + 1);
    setTimeout(() => this.out.disconnect(), 1200);
  }

  setFrequency(freq, glide = true) {
    this.freq = freq;
    this.retune(glide);
  }

  setStretch(b) {
    if (b === this.stretch) return;
    this.stretch = b;
    this.retune(true);
  }

  retune(glide) {
    const t = this.ctx.currentTime;
    this.oscs.forEach((o, i) => {
      const f = Math.min(this.partialFreq(i + 1), this.ctx.sampleRate / 2 - 100);
      if (glide) o.frequency.setTargetAtTime(f, t, 0.03);
      else o.frequency.setValueAtTime(f, t);
    });
    if (glide) this.reedOsc.frequency.setTargetAtTime(this.freq, t, 0.03);
    else this.reedOsc.frequency.setValueAtTime(this.freq, t);
    this.breathFilter.frequency.setTargetAtTime(Math.min(6000, Math.max(800, this.freq * 8)), t, 0.05);
    this.setTimbre(this.timbre);
  }

  // Static spectrum: profile, bow fill towards 1/n, reed hollowing of the even
  // harmonics, brightness tilt (louder brass is brighter), body resonances.
  setTimbre({ harmonics = [], brightness = 0.5, body = 'none', reed = 0, bow = 0 }) {
    this.timbre = { harmonics, brightness, body, reed, bow };
    const k = (brightness - 0.5) * 1.8;
    let sumSq = 0;
    for (let i = 0; i < MAX_HARMONICS; i++) {
      const n = i + 1;
      let a = 0;
      if (this.audible(n)) {
        a = harmonics[i] ?? 0;
        a += (1 / n - a) * bow * 0.6;
        if (n % 2 === 0) a *= 1 - 0.85 * reed;
        a *= Math.pow(n, k) * bodyGain(this.partialFreq(n), body);
      }
      this.base[i] = a;
      sumSq += a * a;
    }
    this.norm = sumSq > 0 ? TARGET_RMS / Math.sqrt(sumSq / 2) : 0;
    this.writeGains(null, 0.05);
  }

  // Colour layer levels, each 0..1.
  setColours({ breath = 0, reed = 0, bow = 0 }) {
    const t = this.ctx.currentTime;
    this.breathAmount = breath;
    this.breathGain.gain.setTargetAtTime(breath * 0.06, t, 0.2);
    this.reedGain.gain.setTargetAtTime(reed * 0.12, t, 0.2);
    this.bowGain.gain.setTargetAtTime(bow * 0.012, t, 0.2);
    this.jitterDepth.gain.setTargetAtTime(bow * 4, t, 0.2); // cents
    this.flutterDepth.gain.setTargetAtTime(bow * 0.08, t, 0.2);
  }

  setLevel(level) {
    this.level = level;
    if (!this.stopped) this.out.gain.setTargetAtTime(level, this.ctx.currentTime, 0.08);
  }

  setVibrato(depthCents, rateHz) {
    const t = this.ctx.currentTime;
    this.lfoDepth.gain.setTargetAtTime(depthCents, t, 0.1);
    this.lfo.frequency.setTargetAtTime(rateHz, t, 0.1);
  }

  setDrift(amount) {
    this.driftAmount = amount;
  }

  // Called by the engine ~20×/s: drift, the resonance sweep, breath wander.
  // sweep: { amount, centre (harmonic number), width } or null.
  modulate(dt, sweep) {
    if (this.stopped) return;
    this.driftClock += dt;
    if (this.driftClock > 0.3) {
      this.driftClock = 0;
      const d = this.driftAmount;
      for (let i = 0; i < MAX_HARMONICS; i++) {
        if (d === 0) this.driftTarget[i] = 1;
        else if (Math.random() < 0.3) this.driftTarget[i] = Math.max(0, 1 + (Math.random() * 2 - 1) * d);
      }
      if (this.breathAmount > 0) {
        const wander = 0.6 + Math.random() * 0.8;
        this.breathGain.gain.setTargetAtTime(this.breathAmount * 0.06 * wander, this.ctx.currentTime, 0.5);
      }
    }
    const k = Math.min(1, dt * 1.5);
    for (let i = 0; i < MAX_HARMONICS; i++) this.drift[i] += (this.driftTarget[i] - this.drift[i]) * k;
    this.writeGains(sweep, 0.06);
  }

  writeGains(sweep, timeConstant) {
    const t = this.ctx.currentTime;
    for (let i = 0; i < MAX_HARMONICS; i++) {
      let g = this.base[i] * this.drift[i] * this.norm;
      if (sweep?.amount > 0) {
        const z = (i + 1 - sweep.centre) / sweep.width;
        g *= 1 + sweep.amount * 4 * Math.exp(-0.5 * z * z);
      }
      const last = this.lastGain[i];
      if (Math.abs(g - last) > 1e-5 + 0.004 * last) {
        this.hGains[i].gain.setTargetAtTime(g, t, timeConstant);
        this.lastGain[i] = g;
      }
    }
  }

  // Shimmer: swell harmonic n in and out, starting at `time`.
  swell(n, time, intensity, attack, release) {
    if (this.stopped || n < 1 || n > MAX_HARMONICS || !this.audible(n)) return false;
    const g = this.sGains[n - 1].gain;
    const peak = intensity * 0.6 * this.norm;
    g.setTargetAtTime(peak, time, Math.max(0.003, attack / 3));
    g.setTargetAtTime(0, time + attack, Math.max(0.003, release / 3));
    return true;
  }

  // Pluck: a bright strike that decays, higher partials faster. `jawari`
  // staggers the partial onsets upward, giving the tanpura's buzzing sweep.
  pluck(time, strength, decay, jawari) {
    if (this.stopped) return;
    let max = 0;
    for (let i = 0; i < MAX_HARMONICS; i++) max = Math.max(max, this.base[i]);
    if (max === 0) return;
    for (let i = 0; i < MAX_HARMONICS; i++) {
      const n = i + 1;
      if (!this.audible(n)) continue;
      // Plucks are brighter than the steady tone: lift the upper partials.
      const shape = Math.min(1, (this.base[i] / max) * Math.sqrt(n)) * (0.6 + 0.4 / n);
      const peak = strength * shape * this.norm * 1.4;
      if (peak < 1e-5) continue;
      const onset = time + (n - 1) * jawari * 0.012;
      const life = decay * (1.6 / (1 + 0.12 * n)) * (1 + jawari * 0.5);
      const g = this.pGains[i].gain;
      g.setTargetAtTime(peak, onset, 0.002 + jawari * 0.01);
      g.setTargetAtTime(0, onset + 0.015 + jawari * 0.03, life / 3);
    }
  }
}
