// Built-in Sounds: each sets the whole character of the drone in one pick
// (overtone shape, colours, body, motion). Pitch and drones are left alone.
import { SHAPES, shapeProfile } from './synth/shapes.js';

export const BASE_SOUND = {
  shape: { name: 'Warm', ...SHAPES.Warm },
  brightness: 0.5,
  body: 'none',
  stretch: 0,
  colour: { breath: 0.15, reed: 0, bow: 0, ensemble: 0.2, space: 0.3 },
  tempo: 60,
  motion: { shimmer: 0.45, sweep: 0, pluck: 0, drift: 0.2, vibrato: 2, vibratoRate: 4.5 },
  rhythm: {
    subdivision: 'quarter', pattern: 'random', chance: 0.7, count: 1, low: 6, high: 16,
    attack: 0.3, release: 1.5,
    sweepLow: 3, sweepHigh: 12, sweepBeats: 8,
    pluckEvery: 1, jawari: 0.5, pluckDecay: 2.5,
  },
};

const SCENE_DEFS = {
  'Warm Drone': {},
  Brass: {
    shape: 'Brass', brightness: 0.55, body: 'bell',
    colour: { breath: 0.2, ensemble: 0.1, space: 0.25 },
    motion: { shimmer: 0.3, vibrato: 3 },
  },
  Cello: {
    shape: 'Sawtooth', brightness: 0.45, body: 'cello',
    colour: { breath: 0, bow: 0.6, ensemble: 0.35, space: 0.35 },
    motion: { shimmer: 0.15, sweep: 0.2, drift: 0.25, vibrato: 6, vibratoRate: 5.2 },
    rhythm: { sweepBeats: 16 },
  },
  'Reed Organ': {
    shape: 'Hollow', body: 'bassoon',
    colour: { breath: 0.1, reed: 0.55, ensemble: 0.4, space: 0.4 },
    motion: { shimmer: 0.2, sweep: 0.15, drift: 0.1, vibrato: 0 },
  },
  Tanpura: {
    shape: 'Bright', brightness: 0.6, body: 'cello', tempo: 50,
    colour: { breath: 0, ensemble: 0.25, space: 0.45 },
    motion: { shimmer: 0, sweep: 0.15, pluck: 0.7, drift: 0.15, vibrato: 0 },
    rhythm: { pluckEvery: 1, jawari: 0.6, pluckDecay: 3 },
  },
  Cathedral: {
    shape: 'Warm', body: 'voice', tempo: 40,
    colour: { breath: 0.1, ensemble: 0.6, space: 1 },
    motion: { shimmer: 0.35, sweep: 0.35, drift: 0.3, vibrato: 1 },
    rhythm: { subdivision: 'half', release: 2 },
  },
  'Glass Bells': {
    shape: 'Bright', stretch: 0.5, tempo: 72,
    colour: { breath: 0, ensemble: 0.3, space: 0.7 },
    motion: { shimmer: 0.55, pluck: 0.45, drift: 0.1, vibrato: 0 },
    rhythm: { subdivision: 'eighth', chance: 0.5, attack: 0.05, release: 3, low: 4, high: 20, pluckEvery: 4, jawari: 0, pluckDecay: 4 },
  },
  Plain: {
    shape: 'Pure',
    colour: { breath: 0, ensemble: 0, space: 0 },
    motion: { shimmer: 0, drift: 0, vibrato: 0 },
  },
};

export const SCENE_NAMES = Object.keys(SCENE_DEFS);
export const DEFAULT_SCENE = 'Warm Drone';

// A complete sound snapshot for a built-in scene.
export function buildScene(name) {
  const d = SCENE_DEFS[name] ?? {};
  const shapeName = d.shape ?? BASE_SOUND.shape.name;
  const shape = { name: shapeName, ...SHAPES[shapeName] };
  return {
    shape,
    harmonics: shapeProfile(shape),
    brightness: d.brightness ?? BASE_SOUND.brightness,
    body: d.body ?? BASE_SOUND.body,
    stretch: d.stretch ?? BASE_SOUND.stretch,
    tempo: d.tempo ?? BASE_SOUND.tempo,
    colour: { ...BASE_SOUND.colour, ...d.colour },
    motion: { ...BASE_SOUND.motion, ...d.motion },
    rhythm: { ...BASE_SOUND.rhythm, ...d.rhythm },
  };
}
