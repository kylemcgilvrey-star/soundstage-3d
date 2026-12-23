// Real 7.1 from games. Takes the eight channels as Windows recorded them, evens out the arrival times, and passes each channel
// on untouched. Sound that is only stereo is spread over the eight channels instead, so films and music still surround you.
import { LiveSplit } from './live.js';
export const CHANNELS = ['Front left', 'Front right', 'Centre', 'Rumble', 'Rear left', 'Rear right', 'Side left', 'Side right'];      // the order Windows uses
// How much of each stereo layer [V, B, DL, DR, OL, OR, AL, AR] goes to each channel.
export const SPREAD = [[.2, .9, .95, 0, .85, 0, .25, 0], [.2, .9, 0, .95, 0, .85, 0, .25], [1.3, .5, .1, .1, 0, 0, 0, 0], [0, .2, .08, .08, 0, 0, 0, 0], [0, 0, .15, 0, .25, 0, 1.05, 0], [0, 0, 0, .15, 0, .25, 0, 1.05], [0, 0, .3, 0, .5, 0, .95, 0], [0, 0, 0, .3, 0, .5, 0, .95]];

// A waiting line between two clocks. Sound arrives in bursts from one sound device and leaves steadily for another, and no two
// devices run at exactly the same speed, so it is replayed very slightly faster or slower to keep the wait short and even.
const TAPS = 24, STEPS = 128, KERNEL = (() => { const k = new Float32Array((STEPS + 1) * TAPS); for (let s = 0; s <= STEPS; s++) { let sum = 0; for (let t = 0; t < TAPS; t++) { const x = t - (TAPS / 2 - 1) - s / STEPS, w = Math.abs(x) < TAPS / 2 ? .5 + .5 * Math.cos(2 * Math.PI * x / TAPS) : 0, v = (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w; k[s * TAPS + t] = v; sum += v; } for (let t = 0; t < TAPS; t++) k[s * TAPS + t] /= sum; } return k; })();
export class Waiting {
  constructor(rate = 48000) { Object.assign(this, { rate, size: 1 << 16, from: rate, margin: .006 * rate, ready: false, w: 0, r: 0, low: 1e9, count: 0, speed: 1, gain: 0, slips: 0, quietFor: 0 }); this.ring = Array.from({ length: 8 }, () => new Float32Array(this.size)); this.map = [0, 1, 2, 3, 4, 5, 6, 7]; }
  // Which channel sits where, from the format Windows reported.
  format({ channels, mask, rate }) { this.from = rate; const spot = { 1: 0, 2: 1, 4: 2, 8: 3, 0x10: 4, 0x20: 5, 0x200: 6, 0x400: 7 }, m = []; for (let bit = 1; bit && bit < 0x40000 && m.length < channels; bit *= 2) if (mask & bit) m.push(spot[bit] ?? -1); while (m.length < channels) m.push(channels === 1 ? 2 : m.length < 8 && !mask ? m.length : -1); this.map = m; this.ready = false; this.w = this.r = 0; }
  put(x) {
    const ch = this.map.length, n = x.length / ch | 0, mask = this.size - 1; if (this.w - this.r + n > this.size - 64) { this.r = this.w; this.ready = false; }
    for (let c = 0; c < 8; c++) if (!this.map.includes(c)) for (let i = 0; i < n; i++) this.ring[c][(this.w + i) & mask] = 0;
    for (let c = 0; c < ch; c++) { const o = this.map[c]; if (o < 0) continue; const b = this.ring[o]; for (let i = 0; i < n; i++) b[(this.w + i) & mask] = x[i * ch + c]; } this.w += n; this.idle = 0;
  }
  // Fills n samples of each output. Returns false while there is nothing to play.
  take(out, n) {
    const need = n * this.from / this.rate * 1.01 + TAPS, wait = this.w - this.r; this.idle = (this.idle || 0) + n;
    if (!this.ready) { if (wait < need + this.margin + .01 * this.rate) { for (const o of out) o.fill(0, 0, n); return false; } this.ready = true; this.gain = 0; this.r = Math.floor(this.w - need - this.margin - .01 * this.rate); this.low = 1e9; this.count = 0; this.goal = this.speed = 1 + (this.learnt || 0); }
    if (wait < need) {      // ran dry: a pause in the sound, or a burst that came late
      this.late = true; for (const o of out) o.fill(0, 0, n); if (this.idle > .1 * this.rate) { this.ready = false; this.late = false; } return false;
    }
    if (this.late) { this.late = false; this.slips++; this.margin = Math.min(.06 * this.rate, this.margin + .004 * this.rate); this.gain = 0; }
    this.speed += (this.goal - this.speed) * .01; const step = this.from / this.rate * this.speed, mask = this.size - 1; let r = this.r; for (let i = 0; i < n; i++) {
      const a = Math.floor(r), f = (r - a) * STEPS, s = Math.floor(f), t = f - s, k0 = s * TAPS, k1 = k0 + TAPS; this.gain = Math.min(1, this.gain + 1 / 240);
      for (let c = 0; c < 8; c++) { const b = this.ring[c]; let v = 0; if (t < 1e-6 && s === 0) v = b[(a + TAPS / 2 - 1) & mask]; else for (let j = 0; j < TAPS; j++) v += b[(a + j) & mask] * (KERNEL[k0 + j] * (1 - t) + KERNEL[k1 + j] * t); out[c][i] = v * this.gain; } r += step;
    }
    this.r = r; const left = this.w - this.r - TAPS; if (left < this.low) this.low = left; this.count += n;
    if (this.count > this.rate) { const over = this.low - this.margin; if (over > .08 * this.rate) { this.r += Math.floor(over); this.gain = 0; } const e = over / this.rate; this.learnt = Math.max(-.002, Math.min(.002, (this.learnt || 0) + e * .0005)); this.goal = 1 + this.learnt + Math.max(-.002, Math.min(.002, e * (Math.abs(e) > .012 ? .12 : .03))); this.low = 1e9; this.count = 0; }
    return true;
  }
  get delay() { return this.ready ? (this.w - this.r - TAPS / 2) / this.from : 0; }
}

export class GameMix {
  constructor(size = 1024, rate = 48000) {
    this.rate = rate; this.split = new LiveSplit(size, rate); this.spread = true; this.layers = Array.from({ length: 8 }, () => new Float32Array(128)); this.surround = 0; this.warm = 0; this.last = { front: -1e9, side: -1e9, rear: -1e9, other: -1e9 }; this.t = 0; this.pairs = 0; this.peak = new Float32Array(8); this.kind = 'quiet'; this.size = size; this.volume = 1; this.vol = 1;
    const w = 2 * Math.PI * 120 / rate, a = Math.sin(w) / Math.SQRT2; this.lp = [(1 - Math.cos(w)) / 2, 1 - Math.cos(w), (1 - Math.cos(w)) / 2, -2 * Math.cos(w), 1 - a].map(v => v / (1 + a)); this.z = [0, 0];
  }
  // x: eight channels, changed in place.
  run(x, n = 128) {
    const T = this.t += n, L = this.last, R = this.rate, p = this.peak; let front = 0, centre = 0, side = 0, rear = 0; for (let c = 0; c < 8; c++) { let m = 0; const b = x[c]; for (let i = 0; i < n; i++) { const v = b[i] < 0 ? -b[i] : b[i]; if (v > m) m = v; } if (m > p[c]) p[c] = m; if (c < 2) front = Math.max(front, m); else if (c < 4) centre = Math.max(centre, m); else if (c < 6) rear = Math.max(rear, m); else side = Math.max(side, m); }
    const E = 3e-5; if (front > E) L.front = T; if (centre > E || side > E || rear > E) L.other = T; if (side > E) L.side = T; if (rear > E) L.rear = T; if (side > E && rear > E) this.alone = 0; else if (side > E) this.alone = this.alone > 0 ? this.alone + n : n; else if (rear > E) this.alone = this.alone < 0 ? this.alone - n : -n;
    // Only the front pair, for a while: a stereo source. The first sound in any other channel settles it the other way at once.
    const lately = (t, s) => T - t < s * R, real = lately(L.other, 12); if (real) this.kind = lately(L.side, 20) && lately(L.rear, 20) ? '7.1' : lately(L.side, 20) || lately(L.rear, 20) ? '5.1' : '3.1'; else if (lately(L.front, 1)) this.kind = 'stereo'; else if (!lately(L.front, 5)) this.kind = 'quiet';
    const goal = !real && this.spread ? 1 : 0; if (goal || this.surround > 0) { this.split.push(x[0], x[1], this.layers, n); this.warm += n; } else this.warm = 0;
    // 5.1 has one surround pair for two pairs of speakers, so both play it, as a receiver does.
    // It takes a while of one pair playing alone to be sure: in real 7.1, a sound may simply be at the side.
    const one = real && this.kind === '5.1' && Math.abs(this.alone || 0) > 12 * R ? Math.sign(this.alone) : 0, ds = n / (.04 * R), move = (v, g) => v < g ? Math.min(g, v + ds) : Math.max(g, v - ds), s0 = this.surround, s1 = this.surround = goal && this.warm < this.size + 1024 ? s0 : move(s0, goal), p0 = this.pairs, p1 = this.pairs = move(p0, one);
    if (p0 || p1) for (const k of [0, 1]) { const S = x[6 + k], B = x[4 + k]; for (let i = 0; i < n; i++) { const q = p0 + (p1 - p0) * i / n, s = S[i], b = B[i]; if (q > 0) { S[i] = s * (1 - .29 * q); B[i] = b + s * .71 * q; } else { B[i] = b * (1 + .29 * q); S[i] = s - b * .71 * q; } } }
    if (s0 || s1) { const [b0, b1, b2, a1, a2] = this.lp, z = this.z; for (let i = 0; i < n; i++) { const g = s0 + (s1 - s0) * i / n; for (let c = 0; c < 8; c++) { const m = SPREAD[c]; let v = 0; for (let k = 0; k < 8; k++) v += m[k] * this.layers[k][i]; if (c === 3) { const o = b0 * v + z[0]; z[0] = b1 * v - a1 * o + z[1]; z[1] = b2 * v - a2 * o; v = o; } x[c][i] = x[c][i] * (1 - g) + v * g; } } }
    if (this.vol !== this.volume || this.vol !== 1) { const a = this.vol, b = this.vol + (this.volume - this.vol) * .2; this.vol = Math.abs(b - this.volume) < 1e-5 ? this.volume : b; for (let c = 0; c < 8; c++) for (let i = 0; i < n; i++) x[c][i] *= a + (this.vol - a) * i / n; }
  }
  // For live PC sound: the two channels are taken apart into the same eight layers a song has.
  runLayers(x, n = 128) {
    const p = this.peak, L = x[0], R = x[1]; let m = 0; for (let i = 0; i < n; i++) { L[i] += .707 * (x[2][i] + x[4][i] + x[6][i]); R[i] += .707 * (x[2][i] + x[5][i] + x[7][i]); const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (a > m) m = a; } p[0] = Math.max(p[0], m);
    this.kind = m > 3e-5 ? 'stereo' : this.kind; const more = this.studio ? this.studio.push(L, R, this.layers, n) : void this.split.push(L, R, this.layers, n); const a = this.vol, b = a + (this.volume - a) * .2; this.vol = Math.abs(b - this.volume) < 1e-5 ? this.volume : b; for (let c = 0; c < 8; c++) for (let i = 0; i < n; i++) x[c][i] = this.layers[c][i] * (a + (this.vol - a) * i / n); return more;
  }
  levels() { const p = Array.from(this.peak); this.peak.fill(0); return p; }
}
