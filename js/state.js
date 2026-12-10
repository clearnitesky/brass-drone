// App state: defaults, sound snapshots, persistence and migration from v1.
import { BASE_SOUND, buildScene, DEFAULT_SCENE } from './scenes.js';
import { MAX_HARMONICS } from './synth/constants.js';
import { hasUserSoundStore, saveUserSound } from './presets.js';

const KEY = 'brassDrone.state.v2';
const V1_KEY = 'brassDrone.state.v1';
const V1_PRESETS = 'brassDrone.userPresets.v1';

// Fields that make up a "Sound" (everything except pitch, drones, options).
const SOUND_KEYS = ['shape', 'harmonics', 'brightness', 'body', 'stretch', 'tempo', 'colour', 'motion', 'rhythm'];

const clone = (x) => JSON.parse(JSON.stringify(x));

export function soundSnapshot(state) {
  return clone(Object.fromEntries(SOUND_KEYS.map((k) => [k, state[k]])));
}

// Apply a sound snapshot, filling anything missing from the base sound.
export function applySound(state, snap) {
  const s = clone(snap);
  state.shape = { ...BASE_SOUND.shape, ...s.shape };
  state.harmonics = padHarmonics(s.harmonics ?? buildScene(DEFAULT_SCENE).harmonics);
  state.brightness = s.brightness ?? BASE_SOUND.brightness;
  state.body = s.body ?? BASE_SOUND.body;
  state.stretch = s.stretch ?? BASE_SOUND.stretch;
  state.tempo = s.tempo ?? BASE_SOUND.tempo;
  state.colour = { ...BASE_SOUND.colour, ...s.colour };
  state.motion = { ...BASE_SOUND.motion, ...s.motion };
  state.rhythm = { ...BASE_SOUND.rhythm, ...s.rhythm };
}

function padHarmonics(h) {
  const out = Array.isArray(h) ? h.slice(0, MAX_HARMONICS) : [];
  while (out.length < MAX_HARMONICS) out.push(0);
  return out;
}

export function defaultState() {
  const state = {
    tonic: 46, // concert B♭2 (MIDI note number)
    a4: 440,
    temperament: 'just',
    transposition: 'Bb',
    voices: [{ id: 1, interval: 'unison', level: 1, cents: 0 }],
    volume: 0.8,
    keepAwake: true,
    mediaMode: false,
    sound: `b:${DEFAULT_SCENE}`,
    soundModified: false,
  };
  applySound(state, buildScene(DEFAULT_SCENE));
  return state;
}

export function loadState() {
  migrateV1Presets();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved) {
      const s = { ...defaultState(), ...saved };
      applySound(s, saved);
      if (!Array.isArray(s.voices) || !s.voices.length) s.voices = defaultState().voices;
      return s;
    }
    const v1 = JSON.parse(localStorage.getItem(V1_KEY));
    if (v1) return fromV1(v1);
  } catch {
    /* fall through to defaults */
  }
  return defaultState();
}

let timer = 0;
export function saveState(state) {
  clearTimeout(timer);
  timer = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(state)), 300);
}

// ---------- v1 migration ----------
function v1Sound(o) {
  const st = defaultState();
  const snap = soundSnapshot(st);
  if (Array.isArray(o.harmonics)) {
    snap.harmonics = o.harmonics;
    snap.shape = { ...snap.shape, name: '' };
  }
  snap.brightness = o.dynamic ?? snap.brightness;
  // v1 had no ensemble or reverb: keep it sounding the same.
  snap.colour = { ...snap.colour, ensemble: 0, space: 0, breath: o.movement?.breath ?? snap.colour.breath };
  if (o.movement) {
    snap.motion.drift = o.movement.drift ?? snap.motion.drift;
    snap.motion.vibrato = o.movement.vibratoDepth ?? snap.motion.vibrato;
    snap.motion.vibratoRate = o.movement.vibratoRate ?? snap.motion.vibratoRate;
  }
  const sh = o.shimmer;
  if (sh) {
    snap.tempo = sh.bpm ?? snap.tempo;
    snap.motion.shimmer = sh.enabled === false ? 0 : sh.intensity ?? snap.motion.shimmer;
    for (const k of ['subdivision', 'pattern', 'chance', 'count', 'low', 'high', 'attack', 'release']) {
      if (sh[k] != null) snap.rhythm[k] = sh[k];
    }
  }
  return snap;
}

function fromV1(o) {
  const s = defaultState();
  for (const k of ['tonic', 'a4', 'temperament', 'transposition', 'voices', 'volume', 'keepAwake', 'mediaMode']) {
    if (o[k] != null) s[k] = o[k];
  }
  applySound(s, v1Sound(o));
  s.sound = '';
  return s;
}

function migrateV1Presets() {
  if (hasUserSoundStore()) return;
  try {
    const old = JSON.parse(localStorage.getItem(V1_PRESETS));
    if (old) for (const [name, p] of Object.entries(old)) saveUserSound(name, v1Sound(p));
  } catch {
    /* ignore */
  }
}
