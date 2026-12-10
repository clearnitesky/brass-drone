// Master effects: Ensemble (stereo chorus) and Space (convolution reverb).

// Ensemble: slowly modulated short delays on each side. Mixed with the dry
// signal they beat gently, like several players on the same note, and spread
// the sound into stereo.
export function createEnsemble(ctx) {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  wet.gain.value = 0;
  input.connect(dry).connect(output);
  const merger = ctx.createChannelMerger(2);
  // [base delay s, LFO rate Hz, channel]
  const taps = [[0.011, 0.13, 0], [0.017, 0.21, 0], [0.013, 0.17, 1], [0.019, 0.27, 1]];
  const sources = [];
  for (const [base, rate, ch] of taps) {
    const delay = ctx.createDelay(0.05);
    delay.delayTime.value = base;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rate;
    const depth = ctx.createGain();
    depth.gain.value = 0.004; // ±4 ms ≈ ±10 cents of pitch movement
    lfo.connect(depth).connect(delay.delayTime);
    lfo.start();
    sources.push(lfo);
    const tapGain = ctx.createGain();
    tapGain.gain.value = 0.7;
    input.connect(delay).connect(tapGain).connect(merger, 0, ch);
  }
  merger.connect(wet).connect(output);
  return {
    input,
    output,
    setAmount(a) {
      const t = ctx.currentTime;
      wet.gain.setTargetAtTime(a * 0.9, t, 0.1);
      dry.gain.setTargetAtTime(1 - a * 0.35, t, 0.1);
    },
  };
}

// Space: reverb from a synthesised impulse (stereo decaying noise, highs
// fading faster). Bigger amount = larger room as well as wetter mix.
export function createSpace(ctx) {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  wet.gain.value = 0;
  const convolver = ctx.createConvolver();
  input.connect(dry).connect(output);
  input.connect(convolver).connect(wet).connect(output);
  let size = null;

  function impulse(seconds) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const pre = Math.floor(sr * 0.02);
    const buf = ctx.createBuffer(2, len + pre, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let y = 0;
      for (let i = 0; i < len; i++) {
        const p = i / len;
        const x = (Math.random() * 2 - 1) * Math.exp(-6.9 * p); // −60 dB at the end
        const c = 0.55 - 0.45 * p; // one-pole low-pass, darker as it decays
        y += c * (x - y);
        d[pre + i] = y;
      }
    }
    return buf;
  }

  return {
    input,
    output,
    setAmount(a) {
      const t = ctx.currentTime;
      const next = a <= 0 ? 0 : a < 0.35 ? 1.3 : a < 0.7 ? 3 : 6;
      if (next !== size) {
        size = next;
        // No buffer = no convolution work when Space is off (saves phone CPU).
        convolver.buffer = next ? impulse(next) : null;
      }
      wet.gain.setTargetAtTime(a * 0.8, t, 0.1);
      dry.gain.setTargetAtTime(1 - a * 0.45, t, 0.1);
    },
  };
}
