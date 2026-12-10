import { Engine, stretchToB } from './synth/engine.js';
import { createUI } from './ui.js';
import { Spectrum } from './spectrum.js';
import { MAX_HARMONICS } from './synth/constants.js';
import { noteLabel, transposition, voiceFrequency } from './tuning.js';
import { defaultState, loadState, saveState } from './state.js';

// ---------- app ----------
const engine = new Engine();
const playBtn = document.getElementById('play');
const info = document.getElementById('info');
const volume = document.getElementById('volume');
const spectrum = new Spectrum(document.getElementById('spectrum'));
let wakeLock = null;

const app = {
  state: loadState(),
  onRhythmTick: null,
  commit({ sound = false } = {}) {
    if (sound) app.state.soundModified = true;
    saveState(app.state);
    engine.setMediaMode(app.state.mediaMode);
    engine.apply(app.state);
    updateInfo();
    ui.refresh();
  },
  rebuild() {
    ui.render(document.getElementById('controls'));
    app.commit();
  },
  reset() {
    const playing = engine.running;
    app.state = defaultState();
    volume.value = app.state.volume;
    if (playing) engine.apply(app.state);
    app.rebuild();
  },
};

const ui = createUI(app);

function updateInfo() {
  const s = app.state;
  const f = voiceFrequency(s.tonic, s.a4, 'unison', s.temperament, 0);
  const t = transposition(s.transposition);
  let text = `Concert ${noteLabel(s.tonic)} · ${f.toFixed(2)} Hz`;
  if (t.offset) text += ` · written ${noteLabel(s.tonic + t.offset)} (${t.id})`;
  info.textContent = text;
  const B = stretchToB(s.stretch);
  spectrum.markers = Array.from({ length: MAX_HARMONICS }, (_, i) => f * (i + 1) * Math.sqrt(1 + B * (i + 1) ** 2));
  if ('mediaSession' in navigator && 'MediaMetadata' in window) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: `Drone ${noteLabel(s.tonic)}`, artist: 'Brass Drone' });
  }
}

async function requestWakeLock() {
  if (!app.state.keepAwake || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
  } catch {
    /* not allowed right now; ignore */
  }
}

async function play() {
  if (engine.running) return;
  engine.setMediaMode(app.state.mediaMode);
  await engine.start(app.state);
  engine.rhythm.onTick = (delay, isBeat, fired) =>
    setTimeout(() => app.onRhythmTick?.(isBeat, fired), Math.max(0, delay * 1000));
  spectrum.start(engine.analyser);
  playBtn.textContent = 'Stop';
  playBtn.setAttribute('aria-pressed', 'true');
  document.body.classList.add('playing');
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
  requestWakeLock();
}

function stop() {
  if (!engine.running) return;
  engine.stop();
  setTimeout(() => !engine.running && spectrum.stop(), 600);
  playBtn.textContent = 'Play';
  playBtn.setAttribute('aria-pressed', 'false');
  document.body.classList.remove('playing');
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

const toggle = () => (engine.running ? stop() : play());
playBtn.addEventListener('click', toggle);

volume.value = app.state.volume;
volume.addEventListener('input', () => {
  app.state.volume = +volume.value;
  app.commit();
});

document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat) return;
  if (e.target.closest('input, select, button, textarea, summary')) return;
  e.preventDefault();
  toggle();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && engine.running) requestWakeLock();
});

if ('mediaSession' in navigator) {
  for (const [action, fn] of [['play', play], ['pause', stop], ['stop', stop]]) {
    try {
      navigator.mediaSession.setActionHandler(action, fn);
    } catch {
      /* unsupported action */
    }
  }
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

app.rebuild();
