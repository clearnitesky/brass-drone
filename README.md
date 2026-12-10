# Brass Drone

A drone to practise along with. The tone is built by additive synthesis, with no samples. Each harmonic of the
note is its own sine oscillator with its own level. Colour layers, motion and space are added on top.

## Run on the computer

```sh
cd brass-drone
python3 -m http.server 8000
```

Then open <http://localhost:8000>. Space bar toggles play.

## Install on an Android phone

An installable PWA needs HTTPS or `localhost`. Either:

- **USB:** connect the phone with USB debugging on, run `adb reverse tcp:8000 tcp:8000`, open
  `http://localhost:8000` in Chrome on the phone, then menu → *Add to Home screen / Install app*; or
- **Host it:** put the folder on any HTTPS static host (e.g. GitHub Pages) and install it from there.

After one visit it works offline. When you change files, bump `VERSION` in `sw.js` so the phone picks
up the new copy.

If the sound stops when the screen locks, turn on **Options → Media playback mode**.

## Using it

- **Sound:** one pick sets the whole character. The built-in Sounds are Warm Drone, Brass, Cello, Reed Organ, Tanpura, Cathedral, Glass Bells and Plain.
  Then adjust **Body**, **Brightness**, **Breath**, **Reed**, **Bow**, **Ensemble** and **Space**.
  **Save…** keeps your own mixes.
- **Motion:** one **Tempo** drives everything rhythmic. The amount sliders are **Shimmer** (overtones popping in and out),
  **Sweep** (a resonance gliding through the overtones), **Pluck** (tanpura-style strikes; add a 5th drone),
  **Drift** and **Vibrato**.
- **More controls:**
  - **Overtones:** shapes and shaping knobs, inharmonic Stretch, and the 32 harmonic sliders.
  - **Rhythm details:** shimmer pattern and range, sweep range and cycle length, pluck rate, ring time and jawari buzz.

Every amount slider at 0 means off.

## How the sound works

- `js/synth/voice.js`: one drone note. It runs 32 sine partials, optionally stretched (√(1+B·n²)), each with three gains: steady
  (spectrum × drift × sweep), shimmer swells and plucks. The colour layers are:
  - breath: band-passed noise
  - reed: noise ring-modulated at the note's pitch, plus hollowed even harmonics
  - bow: hair noise, plus smooth random pitch and amplitude jitter
  - body: fixed formants in Hz, so the timbre changes with register
- `js/synth/shapes.js`: overtone shape generator and instrument-body formants.
- `js/synth/rhythm.js`: lookahead scheduler for shimmer and plucks on the shared tempo.
- `js/synth/effects.js`: Ensemble (stereo chorus) and Space (synthesised convolution reverb).
- `js/synth/engine.js`: the AudioContext and effects chain. It runs the modulation tick and keeps voices in sync with the settings.
- `js/scenes.js`: the built-in Sounds. `js/state.js`: settings, saving, and migration from v1.
