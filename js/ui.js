// Builds the control panels. Controls write into `app.state` and call
// `app.commit()`; structural changes call `app.rebuild()`.
// Layout, simplest first: Pitch → Sound → Motion → Drones, then the
// collapsed "more" panels (Overtones, Rhythm details, Options).
import { NOTE_NAMES, INTERVALS, TRANSPOSITIONS, transposition, noteLabel, voiceFrequency } from './tuning.js';
import { loadUserSounds, saveUserSound, deleteUserSound } from './presets.js';
import { SCENE_NAMES, buildScene } from './scenes.js';
import { soundSnapshot, applySound } from './state.js';
import { MAX_HARMONICS } from './synth/constants.js';
import { SHAPES, BODIES, shapeProfile } from './synth/shapes.js';
import { SUBDIVISIONS, PATTERNS, PLUCK_RATES } from './synth/rhythm.js';

export const MAX_VOICES = 4;

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) if (c != null) el.append(c);
  return el;
}

export function createUI(app) {
  const readouts = []; // functions refreshed after every change
  const openPanels = {}; // remembers open/closed across rebuilds

  // `sound: true` marks the chosen Sound as modified.
  function slider({ label, min, max, step, get, set, fmt = String, help, sound = false }) {
    const out = h('output', {}, fmt(get()));
    const input = h('input', { type: 'range', min, max, step, value: get(), 'aria-label': label });
    input.addEventListener('input', () => {
      set(+input.value);
      out.textContent = fmt(+input.value);
      app.commit({ sound });
    });
    readouts.push(() => (out.textContent = fmt(get())));
    return h('label', { class: 'ctl' },
      h('span', { class: 'ctl-label' }, label), input, out,
      help ? h('small', { class: 'help' }, help) : null);
  }

  function select({ label, options, get, set, rebuild = false, sound = false }) {
    const sel = h('select', { 'aria-label': label },
      options.map(([value, text]) => h('option', { value, selected: String(get()) === String(value) }, text)));
    sel.addEventListener('change', () => {
      set(sel.value);
      if (sound) app.state.soundModified = true;
      rebuild ? app.rebuild() : app.commit({ sound });
    });
    return h('label', { class: 'ctl' }, h('span', { class: 'ctl-label' }, label), sel);
  }

  function checkbox({ label, get, set, hint }) {
    const input = h('input', { type: 'checkbox', checked: get() });
    input.addEventListener('change', () => {
      set(input.checked);
      app.commit();
    });
    return h('label', { class: 'check', title: hint }, input, h('span', {}, label));
  }

  function panel(title, open, ...body) {
    const el = h('details', { class: 'panel', open: openPanels[title] ?? open },
      h('summary', {}, title), h('div', { class: 'panel-body' }, body));
    el.addEventListener('toggle', () => (openPanels[title] = el.open));
    return el;
  }

  const heading = (text) => h('h3', { class: 'sub' }, text);
  const pct = (v) => `${Math.round(v * 100)}%`;
  const amount = (v) => (v <= 0 ? 'off' : pct(v));

  // ---------- Pitch ----------
  function pitchPanel() {
    const s = app.state;
    const off = () => transposition(s.transposition).offset;
    const written = () => s.tonic + off();
    const setWritten = (w) => {
      s.tonic = Math.min(84, Math.max(24, w - off()));
    };
    const t = transposition(s.transposition);
    const tLabel = t.id === 'C' ? 'concert' : `written, ${t.id} instr.`;
    return panel('Pitch', true,
      h('div', { class: 'row' },
        select({
          label: `Note (${tLabel})`,
          options: NOTE_NAMES.map((n, i) => [i, n]),
          get: () => ((written() % 12) + 12) % 12,
          set: (v) => setWritten(Math.floor(written() / 12) * 12 + +v),
        }),
        select({
          label: 'Octave',
          options: [1, 2, 3, 4, 5].map((o) => [o, String(o)]),
          get: () => Math.floor(written() / 12) - 1,
          set: (v) => setWritten((+v + 1) * 12 + (((written() % 12) + 12) % 12)),
          rebuild: true,
        }),
      ),
      select({
        label: 'Show notes for',
        options: TRANSPOSITIONS.map((x) => [x.id, x.name]),
        get: () => s.transposition,
        set: (v) => (s.transposition = v),
        rebuild: true,
      }),
      slider({ label: 'A4 reference', min: 415, max: 466, step: 0.5, get: () => s.a4, set: (v) => (s.a4 = v), fmt: (v) => `${v} Hz` }),
      select({
        label: 'Tuning of added drones',
        options: [['just', 'Just intonation (pure intervals)'], ['equal', 'Equal temperament']],
        get: () => s.temperament,
        set: (v) => (s.temperament = v),
      }),
    );
  }

  // ---------- Sound ----------
  function soundPanel() {
    const s = app.state;
    const c = s.colour;
    const user = loadUserSounds();
    const picker = h('select', { 'aria-label': 'Sound' },
      h('option', { value: '', selected: !s.sound }, '— your own mix —'),
      h('optgroup', { label: 'Built in' },
        SCENE_NAMES.map((n) => h('option', { value: `b:${n}`, selected: s.sound === `b:${n}` }, n))),
      Object.keys(user).length
        ? h('optgroup', { label: 'Saved' },
          Object.keys(user).map((n) => h('option', { value: `u:${n}`, selected: s.sound === `u:${n}` }, n)))
        : null,
    );
    picker.addEventListener('change', () => {
      const v = picker.value;
      if (!v) return;
      const name = v.slice(2);
      applySound(s, v.startsWith('b:') ? buildScene(name) : user[name]);
      s.sound = v;
      s.soundModified = false;
      app.rebuild();
    });
    const modified = h('span', { class: 'tag' }, 'changed');
    readouts.push(() => (modified.hidden = !(s.sound && s.soundModified)));

    const save = h('button', {
      onclick: () => {
        const suggestion = s.sound?.startsWith('u:') ? s.sound.slice(2) : '';
        const name = prompt('Save this sound as:', suggestion)?.trim();
        if (!name) return;
        saveUserSound(name, soundSnapshot(s));
        s.sound = `u:${name}`;
        s.soundModified = false;
        app.rebuild();
      },
    }, 'Save…');
    const del = h('button', {
      disabled: !s.sound?.startsWith('u:'),
      onclick: () => {
        const name = s.sound.slice(2);
        if (!confirm(`Delete your sound “${name}”?`)) return;
        deleteUserSound(name);
        s.sound = '';
        app.rebuild();
      },
    }, 'Delete');

    const colour = (label, key, help) =>
      slider({ label, min: 0, max: 1, step: 0.01, get: () => c[key], set: (v) => (c[key] = v), fmt: amount, help, sound: true });

    return panel('Sound', true,
      h('div', { class: 'row' },
        h('label', { class: 'ctl' }, h('span', { class: 'ctl-label' }, 'Sound ', modified), picker),
        save, del),
      select({
        label: 'Body',
        options: Object.entries(BODIES).map(([id, b]) => [id, b.name]),
        get: () => s.body, set: (v) => (s.body = v), sound: true,
      }),
      slider({
        label: 'Brightness', min: 0, max: 1, step: 0.01, get: () => s.brightness, set: (v) => (s.brightness = v),
        fmt: (v) => ['very dark', 'dark', 'mellow', 'balanced', 'bright', 'brilliant'][Math.min(5, Math.floor(v * 6))],
        help: 'Like playing softer or louder: louder brings up the upper overtones.', sound: true,
      }),
      colour('Breath', 'breath', 'Air in the tone.'),
      colour('Reed', 'reed', 'Hollow, woody core with a reedy buzz.'),
      colour('Bow', 'bow', 'Bow-hair texture and the slight unsteadiness of a bowed string.'),
      colour('Ensemble', 'ensemble', 'Several players on the same note: slow, warm beating and width.'),
      colour('Space', 'space', 'From a small room to a cathedral.'),
    );
  }

  // ---------- Motion ----------
  function motionPanel() {
    const s = app.state;
    const m = s.motion;
    const light = h('span', { class: 'beat-light', 'aria-hidden': 'true' });
    app.onRhythmTick = (isBeat, fired) => {
      light.classList.remove('beat', 'sub', 'fired');
      void light.offsetWidth; // restart the CSS animation
      light.classList.add(isBeat ? 'beat' : 'sub');
      if (fired) light.classList.add('fired');
    };
    const amt = (label, key, help) =>
      slider({ label, min: 0, max: 1, step: 0.01, get: () => m[key], set: (v) => (m[key] = v), fmt: amount, help, sound: true });
    return panel('Motion', true,
      h('div', { class: 'row tempo' },
        slider({ label: 'Tempo', min: 20, max: 200, step: 1, get: () => s.tempo, set: (v) => (s.tempo = v), fmt: (v) => `${v} BPM`, sound: true }),
        light),
      amt('Shimmer', 'shimmer', 'Higher overtones pop in and out on the beat, always in tune with the drone.'),
      amt('Sweep', 'sweep', 'A resonance glides slowly up and down through the overtones.'),
      amt('Pluck', 'pluck', 'Tanpura-style plucked strikes on the drone notes. Add a 5th drone for the classic pattern.'),
      slider({
        label: 'Drift', min: 0, max: 0.6, step: 0.01, get: () => m.drift, set: (v) => (m.drift = v), fmt: (v) => amount(v / 0.6),
        help: 'Slow, organic wandering of the overtones.', sound: true,
      }),
      slider({
        label: 'Vibrato', min: 0, max: 30, step: 0.5, get: () => m.vibrato, set: (v) => (m.vibrato = v),
        fmt: (v) => (v <= 0 ? 'off' : `${v} ¢`), sound: true,
      }),
    );
  }

  // ---------- Drones ----------
  function dronesPanel() {
    const s = app.state;
    const rows = s.voices.map((v) => {
      const freqOut = h('span', { class: 'freq' });
      readouts.push(() => {
        const f = voiceFrequency(s.tonic, s.a4, v.interval, s.temperament, v.cents);
        const iv = INTERVALS.find((i) => i.id === v.interval);
        const midi = s.tonic + (iv?.semis ?? 0) + transposition(s.transposition).offset;
        freqOut.textContent = `${noteLabel(midi)} · ${f.toFixed(2)} Hz`;
      });
      return h('div', { class: 'voice' },
        h('div', { class: 'row' },
          select({ label: 'Interval', options: INTERVALS.map((i) => [i.id, i.name]), get: () => v.interval, set: (x) => (v.interval = x) }),
          freqOut,
          h('button', {
            class: 'icon', title: 'Remove this drone', 'aria-label': 'Remove this drone', disabled: s.voices.length <= 1,
            onclick: () => {
              s.voices = s.voices.filter((x) => x !== v);
              app.rebuild();
            },
          }, '✕'),
        ),
        h('div', { class: 'row' },
          slider({ label: 'Level', min: 0, max: 1, step: 0.01, get: () => v.level, set: (x) => (v.level = x), fmt: pct }),
          slider({
            label: 'Fine tune', min: -50, max: 50, step: 1, get: () => v.cents, set: (x) => (v.cents = x),
            fmt: (x) => `${x > 0 ? '+' : ''}${x} ¢`,
          }),
        ),
      );
    });
    return panel('Drones', true, rows,
      h('button', {
        disabled: s.voices.length >= MAX_VOICES,
        onclick: () => {
          const used = new Set(s.voices.map((v) => v.interval));
          const next = ['P5', 'oct', 'P4', 'oct-down', 'M3'].find((i) => !used.has(i)) ?? 'unison';
          s.voices.push({ id: Math.max(0, ...s.voices.map((v) => v.id)) + 1, interval: next, level: 0.7, cents: 0 });
          app.rebuild();
        },
      }, '+ Add drone'),
    );
  }

  // ---------- Overtones (more) ----------
  function overtonesPanel() {
    const s = app.state;
    const sh = s.shape;
    const toDb = (a) => (a <= 0.001 ? -60 : Math.max(-60, Math.round(20 * Math.log10(a))));
    const fromDb = (d) => (d <= -60 ? 0 : Math.pow(10, d / 20));
    const inputs = [];
    const cols = [];

    const shapeSel = h('select', { 'aria-label': 'Overtone shape' },
      h('option', { value: '', selected: !sh.name }, '— custom —'),
      Object.keys(SHAPES).map((n) => h('option', { value: n, selected: sh.name === n }, n)));
    shapeSel.addEventListener('change', () => {
      if (!shapeSel.value) return;
      s.shape = { name: shapeSel.value, ...SHAPES[shapeSel.value] };
      s.harmonics = shapeProfile(s.shape);
      app.state.soundModified = true;
      app.rebuild();
    });
    const markCustom = () => {
      sh.name = '';
      shapeSel.value = '';
    };
    const syncBank = () => inputs.forEach((inp, i) => (inp.value = toDb(s.harmonics[i] ?? 0)));
    const knob = (label, key, min, max, step, fmt, help) => slider({
      label, min, max, step, get: () => sh[key], fmt, help, sound: true,
      set: (v) => {
        sh[key] = v;
        markCustom();
        s.harmonics = shapeProfile(sh);
        syncBank();
      },
    });

    const bank = h('div', { class: 'harmonics', role: 'group', 'aria-label': 'Harmonic levels' });
    for (let i = 0; i < MAX_HARMONICS; i++) {
      const input = h('input', { type: 'range', min: -60, max: 0, step: 1, value: toDb(s.harmonics[i] ?? 0), 'aria-label': `Harmonic ${i + 1} level` });
      input.addEventListener('input', () => {
        const next = [...s.harmonics];
        next[i] = fromDb(+input.value);
        s.harmonics = next;
        markCustom();
        app.commit({ sound: true });
      });
      inputs.push(input);
      const col = h('div', { class: 'hcol' }, input, h('span', {}, String(i + 1)));
      cols.push(col);
      bank.append(col);
    }
    readouts.push(() => {
      const f0 = voiceFrequency(s.tonic, s.a4, 'unison', s.temperament, 0);
      const r = s.rhythm;
      const lo = Math.min(r.low, r.high);
      const hi = Math.max(r.low, r.high);
      cols.forEach((c, i) => {
        const n = i + 1;
        c.classList.toggle('shim', s.motion.shimmer > 0 && n >= lo && n <= hi);
        c.classList.toggle('mute', f0 * n >= 12000);
        c.title = `Harmonic ${n}: ${(f0 * n).toFixed(1)} Hz`;
      });
    });

    return panel('Overtones', false,
      h('p', { class: 'note' }, 'Pick a shape, then adjust it with the knobs, or set each harmonic by hand.'),
      h('label', { class: 'ctl' }, h('span', { class: 'ctl-label' }, 'Shape'), shapeSel),
      knob('Roll-off', 'rolloff', 0.3, 3, 0.05, (v) => (v < 0.8 ? 'gentle' : v < 1.4 ? 'medium' : 'steep'), 'How quickly the overtones fade with height.'),
      knob('Even harmonics', 'even', 0, 1, 0.01, pct, 'Turn down for a hollow, clarinet-like tone.'),
      knob('Peak at harmonic', 'peakPos', 1, 24, 0.5, (v) => String(v)),
      knob('Peak width', 'peakWidth', 0.5, 6, 0.1, (v) => v.toFixed(1)),
      knob('Peak height', 'peakGain', 0, 8, 0.1, (v) => (v <= 0 ? 'off' : `×${(1 + v).toFixed(1)}`)),
      slider({
        label: 'Stretch', min: 0, max: 1, step: 0.01, get: () => s.stretch, set: (v) => (s.stretch = v), fmt: amount, sound: true,
        help: 'Pulls the overtones slightly out of tune: piano-string or bell-like shimmer.',
      }),
      h('p', { class: 'note' }, 'Harmonic levels (dB). Highlighted ones can shimmer.'),
      bank,
    );
  }

  // ---------- Rhythm details (more) ----------
  function rhythmPanel() {
    const s = app.state;
    const r = s.rhythm;
    const stepMs = () => (60 / s.tempo / (SUBDIVISIONS.find((d) => d.id === r.subdivision)?.perBeat ?? 1)) * 1000;
    const steps = (v) => `${v} pulses · ${Math.round(v * stepMs())} ms`;
    const num = (label, key, min, max, step, fmt = String, help) =>
      slider({ label, min, max, step, get: () => r[key], set: (v) => (r[key] = v), fmt, help, sound: true });
    const sel = (label, key, options) =>
      select({ label, options, get: () => r[key], set: (v) => (r[key] = key === 'pluckEvery' ? +v : v), sound: true });
    return panel('Rhythm details', false,
      heading('Shimmer'),
      sel('Pulse', 'subdivision', SUBDIVISIONS.map((d) => [d.id, d.name])),
      sel('Pattern', 'pattern', PATTERNS.map((p) => [p.id, p.name])),
      num('Chance per pulse', 'chance', 0.05, 1, 0.05, pct),
      num('Tones at once', 'count', 1, 4, 1),
      h('div', { class: 'row' },
        num('Lowest harmonic', 'low', 2, MAX_HARMONICS, 1),
        num('Highest harmonic', 'high', 2, MAX_HARMONICS, 1)),
      num('Swell in', 'attack', 0.02, 1, 0.01, steps),
      num('Fade out', 'release', 0.1, 4, 0.05, steps),
      heading('Sweep'),
      h('div', { class: 'row' },
        num('From harmonic', 'sweepLow', 1, MAX_HARMONICS, 1),
        num('To harmonic', 'sweepHigh', 1, MAX_HARMONICS, 1)),
      num('Cycle length', 'sweepBeats', 1, 64, 1, (v) => `${v} beats`),
      heading('Pluck'),
      sel('Pluck rate', 'pluckEvery', PLUCK_RATES.map((p) => [p.id, p.name])),
      num('Ring time', 'pluckDecay', 0.3, 8, 0.1, (v) => `${v.toFixed(1)} s`),
      num('Jawari buzz', 'jawari', 0, 1, 0.01, amount, 'The tanpura bridge buzz: overtones bloom one after another.'),
      heading('Vibrato'),
      slider({
        label: 'Vibrato rate', min: 1, max: 8, step: 0.1, get: () => s.motion.vibratoRate, set: (v) => (s.motion.vibratoRate = v),
        fmt: (v) => `${v.toFixed(1)} Hz`, sound: true,
      }),
    );
  }

  // ---------- Options (more) ----------
  function optionsPanel() {
    const s = app.state;
    return panel('Options', false,
      checkbox({ label: 'Keep screen on while playing', get: () => s.keepAwake, set: (v) => (s.keepAwake = v) }),
      checkbox({
        label: 'Media playback mode (helps keep playing on Android)',
        get: () => s.mediaMode, set: (v) => (s.mediaMode = v),
        hint: 'Routes the sound through a media element, which gives notification controls',
      }),
      h('button', {
        onclick: () => {
          if (confirm('Reset all settings to defaults? Your saved sounds are kept.')) app.reset();
        },
      }, 'Reset settings'),
    );
  }

  function render(root) {
    readouts.length = 0;
    root.replaceChildren(
      pitchPanel(), soundPanel(), motionPanel(), dronesPanel(),
      h('h2', { class: 'more' }, 'More controls'),
      overtonesPanel(), rhythmPanel(), optionsPanel(),
    );
    refresh();
  }

  function refresh() {
    for (const r of readouts) r();
  }

  return { render, refresh };
}
