// Overtone shapes and instrument-body resonances.
import { MAX_HARMONICS } from './constants.js';

// Build a harmonic amplitude profile from a few knobs:
//   rolloff  – how fast overtones fade (amplitude ∝ n^-rolloff)
//   even     – level of the even harmonics, 0 (hollow, clarinet-like) .. 1 (full)
//   peakPos / peakWidth / peakGain – a resonance bump centred on a harmonic number
export function shapeProfile({ rolloff = 1, even = 1, peakPos = 4, peakWidth = 2, peakGain = 0 }) {
  const out = [];
  for (let n = 1; n <= MAX_HARMONICS; n++) {
    let a = Math.pow(n, -rolloff);
    if (n % 2 === 0) a *= even;
    a *= 1 + peakGain * Math.exp(-0.5 * ((n - peakPos) / peakWidth) ** 2);
    out.push(a);
  }
  const max = Math.max(...out);
  return out.map((a) => +(a / max).toFixed(4));
}

// Character shapes: knob settings for shapeProfile.
export const SHAPES = {
  Warm: { rolloff: 1.15, even: 1, peakPos: 2, peakWidth: 1.2, peakGain: 0.6 },
  Bright: { rolloff: 0.6, even: 1, peakPos: 6, peakWidth: 3, peakGain: 0.5 },
  Brass: { rolloff: 1.5, even: 1, peakPos: 4, peakWidth: 2.2, peakGain: 7 },
  Hollow: { rolloff: 1.0, even: 0.06, peakPos: 3, peakWidth: 2, peakGain: 0 },
  Sawtooth: { rolloff: 1.0, even: 1, peakPos: 4, peakWidth: 2, peakGain: 0 },
  Reedy: { rolloff: 0.9, even: 0.2, peakPos: 9, peakWidth: 2, peakGain: 2.5 },
  Pure: { rolloff: 2.6, even: 1, peakPos: 2, peakWidth: 1, peakGain: 0 },
};

// Instrument bodies: resonances fixed in Hz (not in harmonic number), so the
// tone colour changes naturally as the pitch moves, like a real instrument.
// Each formant: centre f (Hz), gain g (dB), bandwidth bw (Hz).
export const BODIES = {
  none: { name: 'None', formants: [] },
  cello: {
    name: 'Wood: cello',
    formants: [{ f: 220, g: 6, bw: 70 }, { f: 450, g: 5, bw: 150 }, { f: 1200, g: 3, bw: 450 }, { f: 2600, g: 4, bw: 600 }, { f: 6000, g: -8, bw: 2500 }],
  },
  bassoon: {
    name: 'Wood: bassoon',
    formants: [{ f: 480, g: 9, bw: 140 }, { f: 1150, g: 5, bw: 250 }, { f: 2500, g: 2, bw: 500 }, { f: 5000, g: -8, bw: 2000 }],
  },
  bell: {
    name: 'Brass bell',
    formants: [{ f: 1100, g: 6, bw: 600 }, { f: 2800, g: 3, bw: 900 }, { f: 120, g: -4, bw: 80 }],
  },
  voice: {
    name: 'Voice “ah”',
    formants: [{ f: 700, g: 10, bw: 110 }, { f: 1220, g: 8, bw: 130 }, { f: 2600, g: 6, bw: 180 }, { f: 4500, g: -6, bw: 1500 }],
  },
};

// Linear gain multiplier for a partial at freqHz in the given body.
export function bodyGain(freqHz, bodyId) {
  const body = BODIES[bodyId];
  if (!body?.formants.length) return 1;
  let db = 0;
  for (const { f, g, bw } of body.formants) db += g * Math.exp(-0.5 * ((freqHz - f) / bw) ** 2);
  return Math.pow(10, db / 20);
}
