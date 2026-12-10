// Live spectrum display: log-frequency axis, dB scale, harmonic markers.
const F_MIN = 30;
const F_MAX = 8000;
const DB_MIN = -100;
const DB_MAX = -10;

export class Spectrum {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.analyser = null;
    this.markers = []; // frequencies of the tonic's harmonics
    this.raf = 0;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    if (!this.raf) this.draw(null);
  }

  x(f) {
    return (Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN)) * this.canvas.width;
  }

  start(analyser) {
    this.analyser = analyser;
    this.data = new Float32Array(analyser.frequencyBinCount);
    const loop = () => {
      analyser.getFloatFrequencyData(this.data);
      this.draw(this.data);
      this.raf = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.draw(null);
  }

  draw(data) {
    const { g, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const css = getComputedStyle(canvas);
    g.clearRect(0, 0, W, H);

    // Harmonic markers of the tonic, labelled 1, 2, 3 ...
    g.strokeStyle = css.getPropertyValue('--marker').trim() || '#444';
    g.fillStyle = g.strokeStyle;
    g.lineWidth = 1;
    g.font = `${10 * (window.devicePixelRatio || 1)}px system-ui, sans-serif`;
    const dpr = window.devicePixelRatio || 1;
    let lastLabel = -Infinity;
    this.markers.forEach((f, i) => {
      if (f < F_MIN || f > F_MAX) return;
      const x = Math.round(this.x(f)) + 0.5;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, H);
      g.stroke();
      if (x - lastLabel > 16 * dpr) {
        g.fillText(String(i + 1), x + 3, 12 * dpr);
        lastLabel = x;
      }
    });

    if (!data || !this.analyser) return;
    const sr = this.analyser.context.sampleRate;
    const binHz = sr / 2 / data.length;
    g.beginPath();
    g.moveTo(0, H);
    let lastX = -1;
    for (let b = 1; b < data.length; b++) {
      const f = b * binHz;
      if (f < F_MIN) continue;
      if (f > F_MAX) break;
      const x = this.x(f);
      const db = Math.min(DB_MAX, Math.max(DB_MIN, data[b]));
      const y = H - ((db - DB_MIN) / (DB_MAX - DB_MIN)) * H;
      if (x - lastX < 0.5) continue; // many bins per pixel at the top end
      g.lineTo(x, y);
      lastX = x;
    }
    g.lineTo(W, H);
    g.closePath();
    const accent = css.getPropertyValue('--accent').trim() || '#d9a441';
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, accent);
    grad.addColorStop(1, 'transparent');
    g.fillStyle = grad;
    g.globalAlpha = 0.85;
    g.fill();
    g.globalAlpha = 1;
  }
}
