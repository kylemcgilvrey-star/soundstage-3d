// Splits sound as it arrives, for games and video. The same idea as the quick split in dsp.js, but it can only look back,
// never ahead. The eight layers [V, B, DL, DR, OL, OR, AL, AR] always add back up to the input, `size` samples late.
import { FFT } from './dsp.js';
const PAST = 9, REACH = 6, smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class LiveSplit {
  constructor(size = 2048, rate = 48000) {
    const bins = size / 2 + 1, mk = () => new Float32Array(bins), hop = size / 4; Object.assign(this, { size, hop, bins }); this.fft = new FFT(size); this.win = Float64Array.from({ length: size }, (_, i) => Math.sin(Math.PI * (i + .5) / size));
    this.inL = new Float32Array(size); this.inR = new Float32Array(size); this.fill = 0; this.sum = Array.from({ length: 8 }, () => new Float32Array(size)); this.ready = Array.from({ length: 8 }, () => new Float32Array(hop));
    this.re = new Float64Array(size); this.im = new Float64Array(size); this.lr = mk(); this.li = mk(); this.rr = mk(); this.ri = mk(); this.m = mk(); this.perc = mk(); this.amb = mk(); this.cen = mk(); this.sll = mk(); this.srr = mk(); this.slr = mk(); this.sli = mk(); this.pll = mk(); this.prr = mk(); this.plr = mk(); this.pli = mk();
    this.past = new Float32Array(bins * PAST); this.sorted = new Float32Array(bins * PAST); this.turn = 0; this.col = new Float32Array(2 * REACH + 1);
    this.low = Float32Array.from({ length: bins }, (_, k) => 1 - smooth(110, 220, k * rate / size)); this.keep = Math.exp(-hop / rate / .048);
  }
  // Takes any number of samples and writes as many to each of the eight outputs.
  push(L, R, out, n = L.length) {
    const { size, hop } = this; for (let i = 0; i < n;) {
      const k = Math.min(n - i, hop - this.fill), at = size - hop + this.fill; for (let j = 0; j < k; j++) { this.inL[at + j] = L[i + j]; this.inR[at + j] = R[i + j]; } for (let c = 0; c < 8; c++) for (let j = 0; j < k; j++) out[c][i + j] = this.ready[c][this.fill + j];
      this.fill += k; i += k; if (this.fill === hop) { this.frame(); this.fill = 0; }
    }
  }
  swap(o, n, gone, add) { const a = this.sortIn; let i = o; const end = o + n - 1; while (i < end && a[i] !== gone) i++; while (i < end && a[i + 1] < add) { a[i] = a[i + 1]; i++; } while (i > o && a[i - 1] > add) { a[i] = a[i - 1]; i--; } a[i] = add; }
  frame() {
    const { size, hop, bins, fft, win, re, im, lr, li, rr, ri, m, perc, amb, cen, sll, srr, slr, sli, pll, prr, plr, pli, past, sorted, col, low, keep, inL, inR } = this;
    for (let i = 0; i < size; i++) { re[i] = inL[i] * win[i]; im[i] = inR[i] * win[i]; } fft.run(re, im);
    this.sortIn = sorted; const slot = this.turn++ % PAST;
    for (let k = 0; k < bins; k++) {
      const j = (size - k) % size; lr[k] = (re[k] + re[j]) / 2; li[k] = (im[k] - im[j]) / 2; rr[k] = (im[k] + im[j]) / 2; ri[k] = (re[j] - re[k]) / 2;
      m[k] = Math.sqrt(lr[k] ** 2 + li[k] ** 2 + rr[k] ** 2 + ri[k] ** 2); const p = k * PAST + slot; this.swap(k * PAST, PAST, past[p], m[k]); past[p] = m[k];
    }
    // Hits: much louder than a moment ago, and across many pitches at once.
    this.sortIn = col; col.fill(0); const span = col.length; for (let i = 0; i < REACH; i++) this.swap(0, span, 0, m[i]);
    for (let k = 0; k < bins; k++) { this.swap(0, span, k > REACH ? m[k - REACH - 1] : 0, k + REACH < bins ? m[k + REACH] : 0); const a = col[REACH] ** 2, b = 2 * sorted[k * PAST + (PAST >> 1)] ** 2; perc[k] = a + b > 1e-14 ? a / (a + b) : 0; }
    for (let k = 0; k < bins; k++) { const g = (1 - perc[k]) ** 2 + 1e-3, a = lr[k], b = li[k], c = rr[k], d = ri[k]; pll[k] = g * (a * a + b * b); prr[k] = g * (c * c + d * d); plr[k] = g * (a * c + b * d); pli[k] = g * (b * c - a * d); }
    for (let k = 0; k < bins; k++) {
      const a = k ? k - 1 : 0, b = k < bins - 1 ? k + 1 : k; sll[k] = keep * sll[k] + pll[a] + 2 * pll[k] + pll[b]; srr[k] = keep * srr[k] + prr[a] + 2 * prr[k] + prr[b]; slr[k] = keep * slr[k] + plr[a] + 2 * plr[k] + plr[b]; sli[k] = keep * sli[k] + pli[a] + 2 * pli[k] + pli[b];
      const sum = sll[k] + srr[k]; if (sum < 1e-14) { amb[k] = cen[k] = 0; continue; }
      const diff = sll[k] - srr[k], weak = Math.max(0, (sum - Math.sqrt(diff * diff + 4 * (slr[k] ** 2 + sli[k] ** 2))) / 2); amb[k] = smooth(.06, .8, 2 * weak / sum);
      const lean = Math.abs(diff) / Math.max(1e-14, sum - 2 * weak); cen[k] = slr[k] > 0 ? (1 - smooth(.12, .55, lean)) * smooth(.2, .7, slr[k] / Math.sqrt(sll[k] * srr[k] + 1e-20)) : 0;
    }
    const scale = 1 / (size * 2), v = this.v ||= new Float64Array(4), put = (a, b, fill) => {      // two layers per inverse transform
      for (let k = 0; k < bins; k++) { fill(k); re[k] = v[0] - v[3]; im[k] = v[1] + v[2]; if (k && k < bins - 1) { re[size - k] = v[0] + v[3]; im[size - k] = v[2] - v[1]; } }
      fft.run(im, re); const A = this.sum[a], B = this.sum[b]; for (let i = 0; i < size; i++) { const w = win[i] * scale; A[i] += re[i] * w; B[i] += im[i] * w; }
    }, pair = (k, p) => { v[0] = lr[k] * p; v[1] = li[k] * p; v[2] = rr[k] * p; v[3] = ri[k] * p; };
    put(6, 7, k => pair(k, (1 - perc[k]) * amb[k])); put(2, 3, k => pair(k, perc[k]));
    put(4, 5, k => { const p = (1 - perc[k]) * (1 - amb[k]), g = p * cen[k] / 2, x = (lr[k] + rr[k]) * g, y = (li[k] + ri[k]) * g; v[0] = lr[k] * p - x; v[1] = li[k] * p - y; v[2] = rr[k] * p - x; v[3] = ri[k] * p - y; });
    put(0, 1, k => { const g = (1 - perc[k]) * (1 - amb[k]) * cen[k] / 2, x = (lr[k] + rr[k]) * g, y = (li[k] + ri[k]) * g; v[0] = x * (1 - low[k]); v[1] = y * (1 - low[k]); v[2] = x * low[k]; v[3] = y * low[k]; });
    for (let c = 0; c < 8; c++) { const s = this.sum[c]; this.ready[c].set(s.subarray(0, hop)); s.copyWithin(0, hop); s.fill(0, size - hop); } inL.copyWithin(0, hop); inR.copyWithin(0, hop);
  }
}

// Live sound with the AI models doing the separating. They need to hear what comes next as well as what came before, so everything is played
// `delay` samples late. The quick split fills the waiting line at once, and the better layers replace it as they arrive. So if one is ever late,
// the sound simply goes on with the quick version for that moment.
export class StudioLine {
  constructor({ delay, hop, size = 2048 }, rate = 48000) { this.len = 1; while (this.len < delay + rate) this.len *= 2; Object.assign(this, { delay, hop, size, at: 0, good: 0, late: 0 }); this.ring = Array.from({ length: 8 }, () => new Float32Array(this.len)); this.quick = new LiveSplit(size, rate); this.tmp = Array.from({ length: 8 }, () => new Float32Array(128)); this.newL = new Float32Array(hop); this.newR = new Float32Array(hop); this.fill = 0; }
  // Returns the last `hop` samples each time that many have come in, for the models.
  push(L, R, out, n) {
    const { ring, tmp, len } = this, m = len - 1, w = this.at - this.size + len, r = this.at - this.delay; this.quick.push(L, R, tmp, n); let ready = null;
    for (let c = 0; c < 8; c++) { const b = ring[c], t = tmp[c], o = out[c]; for (let i = 0; i < n; i++) { b[(w + i) & m] = t[i]; o[i] = r + i < 0 ? 0 : b[(r + i) & m]; } }
    for (let i = 0; i < n; i++) { this.newL[this.fill] = L[i]; this.newR[this.fill] = R[i]; if (++this.fill === this.hop) { ready = { end: this.at + i + 1, l: this.newL.slice(), r: this.newR.slice() }; this.fill = 0; } }
    this.at += n; return ready;
  }
  // Better layers for the samples from `from` on. What has already been played is skipped, and each end fades into what is there.
  put(from, layers, fade) {
    const n = layers[0].length, to = from + n, start = Math.max(from, this.at - this.delay + 256, 0), m = this.len - 1; if (start > from + fade) this.late++; if (start >= to - 2 * fade) return; this.good = to;
    for (let c = 0; c < 8; c++) { const b = this.ring[c], x = layers[c]; for (let p = start; p < to; p++) { const g = Math.min(1, (p - start + 1) / fade, (to - p) / fade), q = p & m; b[q] += (x[p - from] - b[q]) * g; } }
  }
}

// Keeps every channel under the ceiling with one shared gain, so the balance between speakers never shifts.
export class Limiter {
  constructor(channels, rate = 48000, top = .97, ahead = .003) { this.top = top; this.len = Math.round(ahead * rate); this.buf = Array.from({ length: channels }, () => new Float32Array(this.len)); this.want = new Float32Array(this.len).fill(1); this.at = 0; this.gain = 1; this.up = 1 - Math.exp(-1 / (.15 * rate)); this.low = 1; this.age = 0; }
  push(ins, outs, n) {
    const { buf, want, len, top } = this; for (let i = 0; i < n; i++) {
      let p = 0; for (let c = 0; c < buf.length; c++) p = Math.max(p, Math.abs(ins[c]?.[i] || 0)); const g = p > top ? top / p : 1; want[this.at] = g;
      if (g <= this.low) { this.low = g; this.age = 0; } else if (++this.age >= len) { this.low = 1; for (let k = 0; k < len; k++) { const q = want[(this.at + 1 + k) % len]; if (q <= this.low) { this.low = q; this.age = len - 1 - k; } } }
      if (this.low < this.gain) this.gain = Math.max(this.low, this.gain - (1 - this.low) / len * 1.6 - 1e-4); else this.gain += (this.low - this.gain) * this.up;
      const o = (this.at + 1) % len; for (let c = 0; c < buf.length; c++) { buf[c][this.at] = ins[c]?.[i] || 0; if (outs[c]) outs[c][i] = Math.max(-1, Math.min(1, buf[c][o] * this.gain)); } this.at = o;
    }
  }
}
