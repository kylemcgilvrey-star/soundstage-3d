// One speaker pushed for real. Works on every sample. At low levels it does nothing you could hear, only the fraction of a percent every cone adds.
export class Driver {
  constructor(rate) { this.rate = rate; this.hot = 0; this.a = this.b = 0; this.was = 0; this.low = 0; }
  // Nothing to play: once the cone has come to rest only the coil cools down, so a silent speaker costs next to nothing.
  rest(n) { if (Math.abs(this.a) + Math.abs(this.b) + Math.abs(this.was) > 1e-5) return false; this.a = this.b = this.was = 0; this.hot *= Math.exp(-n / (2.2 * this.rate)); return true; }
  run(x, y, n, drive, low, heat) {
    if (drive < 1e-4) { for (let i = 0; i < n; i++) y[i] = x[i]; return; }
    if (low !== this.low) { this.low = low; const w = 2 * Math.PI * low / this.rate; this.f = 2 * Math.sin(w / 2); } const cool = 1 / (2.2 * this.rate), worst = 10 ** (heat / 10) - 1, L = 1.2, L2 = L * L;
    for (let i = 0; i < n; i++) {
      // The coil warms up over a few seconds and then plays quieter.
      let u = x[i] * drive; this.hot += (Math.min(1.5, u * u / .1) - this.hot) * cool; const tired = 1 / Math.sqrt(1 + worst * this.hot); u *= tired;
      // Deep notes move the cone furthest. Near the end of its travel the magnet loses its grip, on everything it plays at that moment.
      this.b += this.f * this.a; this.a += this.f * (u - this.b - 1.4 * this.a); const d = this.b, q = 1 / (1 + .7 * d * d) + .05 * d / (1 + d * d); let v = u * q;
      // Then the amplifier runs out. Only the bent part is smoothed between samples, which keeps false tones away and leaves the treble alone.
      const w = this.was, bent = Math.abs(v - w) > 1e-4 ? (L2 * Math.sqrt(1 + v * v / L2) - L2 * Math.sqrt(1 + w * w / L2)) / (v - w) - (v + w) / 2 : (z => z / Math.sqrt(1 + z * z / L2) - z)((v + w) / 2); this.was = v; y[i] = (v + bent) / drive;
    }
  }
}
