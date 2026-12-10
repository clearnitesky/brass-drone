// Tempo-locked events: shimmer swells and tanpura-style plucks.
// Lookahead scheduler: a JS timer wakes often and schedules events slightly
// ahead on the audio clock, so timing stays tight even if the UI is busy.

export const SUBDIVISIONS = [
  { id: 'half', name: 'Half notes', perBeat: 0.5 },
  { id: 'quarter', name: 'Quarter notes', perBeat: 1 },
  { id: 'eighth', name: 'Eighth notes', perBeat: 2 },
  { id: 'triplet', name: 'Triplets', perBeat: 3 },
  { id: 'sixteenth', name: 'Sixteenths', perBeat: 4 },
];

export const PATTERNS = [
  { id: 'random', name: 'Random' },
  { id: 'regular', name: 'Regular (rising)' },
  { id: 'updown', name: 'Up and down' },
  { id: 'walk', name: 'Walk (neighbours)' },
];

export const PLUCK_RATES = [
  { id: 0.5, name: 'Twice a beat' },
  { id: 1, name: 'Every beat' },
  { id: 2, name: 'Every 2 beats' },
  { id: 4, name: 'Every 4 beats' },
];

const LOOKAHEAD = 0.12; // seconds scheduled ahead
const INTERVAL_MS = 25;

export class Rhythm {
  constructor(engine) {
    this.engine = engine;
    this.s = null; // { tempo, shimmer, pluck, rhythm: {...} }
    this.timer = null;
    this.ptr = 0;
    this.dir = 1;
    this.step = 0;
    this.pluckIndex = 0;
    this.onTick = null; // (delaySeconds, isBeat, fired) for the UI light
  }

  configure(settings) {
    this.s = settings;
  }

  start() {
    this.stop();
    const t = this.engine.ctx.currentTime + 0.1;
    this.nextShimmer = t;
    this.nextPluck = t;
    this.step = 0;
    this.timer = setInterval(() => this.schedule(), INTERVAL_MS);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  perBeat() {
    return SUBDIVISIONS.find((d) => d.id === this.s.rhythm.subdivision)?.perBeat ?? 1;
  }

  schedule() {
    const now = this.engine.ctx.currentTime;
    const s = this.s;
    if (!s) return;
    const beat = 60 / s.tempo;
    const horizon = now + LOOKAHEAD;
    // After a stall (tab asleep), skip ahead rather than fire a burst.
    if (this.nextShimmer < now - 0.2) this.nextShimmer = now + 0.02;
    if (this.nextPluck < now - 0.2) this.nextPluck = now + 0.02;

    while (this.nextShimmer < horizon) {
      this.fireShimmer(this.nextShimmer);
      this.nextShimmer += beat / this.perBeat();
      this.step++;
    }
    while (this.nextPluck < horizon) {
      if (s.pluck > 0) this.firePluck(this.nextPluck);
      this.nextPluck += beat * (+s.rhythm.pluckEvery || 1);
    }
  }

  fireShimmer(time) {
    const s = this.s;
    const r = s.rhythm;
    const per = this.perBeat();
    const isBeat = per <= 1 || this.step % per === 0;
    const fired = s.shimmer > 0 && Math.random() < r.chance;
    if (fired) {
      const voices = [...this.engine.voices.values()];
      const len = 60 / s.tempo / per;
      const used = new Set();
      for (let k = 0; k < r.count && voices.length; k++) {
        const n = this.pick(used);
        used.add(n);
        voices[Math.floor(Math.random() * voices.length)].swell(n, time, s.shimmer, r.attack * len, r.release * len);
      }
    }
    this.onTick?.(time - this.engine.ctx.currentTime, isBeat, fired);
  }

  // Tanpura order: the other drone notes first, then the tonic(s) repeated.
  firePluck(time) {
    const entries = [...this.engine.voices.values()];
    if (!entries.length) return;
    const tonic = entries.filter((v) => v.interval === 'unison');
    const others = entries.filter((v) => v.interval !== 'unison');
    const cycle = tonic.length && others.length ? [...others, ...tonic, ...tonic, ...tonic] : entries;
    const v = cycle[this.pluckIndex++ % cycle.length];
    const r = this.s.rhythm;
    v.pluck(time, this.s.pluck, r.pluckDecay, r.jawari);
  }

  pick(used) {
    const r = this.s.rhythm;
    const lo = Math.min(r.low, r.high);
    const hi = Math.max(r.low, r.high);
    const span = hi - lo + 1;
    if (span <= 1) return lo;
    if (this.ptr < lo || this.ptr > hi) this.ptr = lo;
    switch (r.pattern) {
      case 'regular': {
        const n = this.ptr;
        this.ptr = n >= hi ? lo : n + 1;
        return n;
      }
      case 'updown': {
        const n = this.ptr;
        if (n + this.dir > hi || n + this.dir < lo) this.dir = -this.dir;
        this.ptr = n + this.dir;
        return n;
      }
      case 'walk': {
        const stepSize = Math.random() < 0.7 ? 1 : 2;
        let n = this.ptr + (Math.random() < 0.5 ? -stepSize : stepSize);
        if (n > hi) n = hi - (n - hi);
        if (n < lo) n = lo + (lo - n);
        this.ptr = Math.min(hi, Math.max(lo, n));
        return this.ptr;
      }
      default: {
        let n;
        let tries = 0;
        do {
          n = lo + Math.floor(Math.random() * span);
        } while ((n === this.ptr || used.has(n)) && ++tries < 8);
        this.ptr = n;
        return n;
      }
    }
  }
}
