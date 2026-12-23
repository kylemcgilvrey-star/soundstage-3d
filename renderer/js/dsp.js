// Song splitting. Pure maths with no browser APIs, so it runs in workers and in the tests.
//
// A stereo song becomes eight layers that always add back up to the exact original:
//   L = V + B + DL + OL + AL        R = V + B + DR + OR + AR
// V vocals, B bass, D drums, O other instruments, A ambience. The AI model supplies V, B and D when it has
// finished; until then this file makes a quick estimate of all of them.
export const LAYERS = ['V', 'B', 'DL', 'DR', 'OL', 'OR', 'AL', 'AR'];
export const FRAME = 2048, HOP = 512;
const HALF = FRAME / 2, BINS = HALF + 1, REACH = 8, SPAN = REACH * 2 + 1;

export class FFT {
  constructor(n) {
    this.n = n; this.cos = new Float64Array(n / 2); this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos(2 * Math.PI * i / n); this.sin[i] = Math.sin(2 * Math.PI * i / n); }
    this.rev = new Uint32Array(n); const bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i >> b & 1) r |= 1 << (bits - 1 - b); this.rev[i] = r; }
  }
  // In-place forward transform. Swap re and im to get the (unscaled) inverse.
  run(re, im) {
    const { n, rev, cos, sin } = this;
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let i = 0; i < n; i += 2) { const a = re[i + 1], b = im[i + 1]; re[i + 1] = re[i] - a; im[i + 1] = im[i] - b; re[i] += a; im[i] += b; }
    for (let size = 4; size <= n; size <<= 1) {
      const h = size >> 1, step = n / size;
      for (let k = 0, t = 0; k < h; k++, t += step) {
        const c = cos[t], s = sin[t];
        for (let i = k; i < n; i += size) {
          const j = i + h, x = re[j] * c + im[j] * s, y = im[j] * c - re[j] * s;
          re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y;
        }
      }
    }
  }
}

const LOW = Float32Array.from({ length: BINS }, (_, k) => { const f = k * 48000 / FRAME, t = Math.min(1, Math.max(0, (f - 110) / 110)); return 1 - t * t * (3 - 2 * t); });
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Splits samples [from, to) of the song. `L` and `R` hold the song from sample `base` onwards and
// should include some extra audio either side so that neighbouring pieces join up without a seam.
// Pieces are summed into the result by the caller. from and to must be multiples of HOP.
// quick: estimate all eight layers. Otherwise L and R are only the "other instruments" and just layers O and A come back.
export function splitPiece(L, R, base, from, to, songLength, onProgress, quick = true) {
  const fft = new FFT(FRAME), win = new Float64Array(FRAME);
  for (let i = 0; i < FRAME; i++) win[i] = Math.sin(Math.PI * (i + .5) / FRAME);
  const scale = 1 / (FRAME * (FRAME / HOP) / 2);
  // Frame f starts at sample f*HOP - (FRAME-HOP), so every sample is covered by four frames.
  const lead = FRAME - HOP, f0 = from / HOP, f1 = Math.ceil(to / HOP) + (to >= songLength ? lead / HOP : 0);
  const warm = Math.max(0, f0 - 40), outStart = f0 * HOP - lead, outLen = (f1 - f0) * HOP + FRAME;
  const out = LAYERS.map((_, i) => quick || i > 3 ? new Float32Array(outLen) : null);
  const mk = () => new Float32Array(BINS);
  const ring = Array.from({ length: SPAN }, () => ({ lr: mk(), li: mk(), rr: mk(), ri: mk(), m: mk() }));
  const sorted = new Float32Array(BINS * SPAN);           // per bin, the last SPAN magnitudes in order
  const sll = mk(), srr = mk(), slr = mk(), sli = mk(), re = new Float64Array(FRAME), im = new Float64Array(FRAME);
  const pll = mk(), prr = mk(), plr = mk(), pli = mk(), perc = mk(), amb = mk(), cen = mk(), column = new Float32Array(SPAN);
  const replaceSorted = (a, o, n, gone, add) => {
    let i = o; const end = o + n - 1; while (i < end && a[i] !== gone) i++;
    while (i < end && a[i + 1] < add) { a[i] = a[i + 1]; i++; }
    while (i > o && a[i - 1] > add) { a[i] = a[i - 1]; i--; }
    a[i] = add;
  };
  const at = (x, i) => { i -= base; return i >= 0 && i < x.length ? x[i] : 0; };
  const spectrum = new Float64Array(BINS);
  let fed = 0;
  for (let f = warm - REACH; f < f1 + REACH; f++) {
    const s = ring[fed % SPAN], start = f * HOP - lead;
    for (let i = 0; i < FRAME; i++) { re[i] = at(L, start + i) * win[i]; im[i] = at(R, start + i) * win[i]; }
    fft.run(re, im);
    for (let k = 0; k < BINS; k++) {
      const j = (FRAME - k) % FRAME;
      const lr = (re[k] + re[j]) / 2, li = (im[k] - im[j]) / 2, rr = (im[k] + im[j]) / 2, ri = (re[j] - re[k]) / 2;
      s.lr[k] = lr; s.li[k] = li; s.rr[k] = rr; s.ri[k] = ri;
      const m = Math.fround(Math.sqrt(lr * lr + li * li + rr * rr + ri * ri)), old = s.m[k];
      replaceSorted(sorted, k * SPAN, SPAN, old, m); s.m[k] = m;
    }
    fed++;
    const cur = f - REACH; if (cur < warm) continue;
    const x = ring[(fed - 1 - REACH) % SPAN];
    // Drums: energy that is a vertical stripe (short in time) rather than a horizontal line (a held note).
    column.fill(0);
    for (let i = 0; i < REACH; i++) replaceSorted(column, 0, SPAN, 0, x.m[i]);
    for (let k = 0; k < BINS; k++) {
      replaceSorted(column, 0, SPAN, k - REACH - 1 >= 0 ? x.m[k - REACH - 1] : 0, k + REACH < BINS ? x.m[k + REACH] : 0);
      const across = column[REACH], along = sorted[k * SPAN + REACH], p2 = across * across, h2 = along * along * 2;
      perc[k] = quick && p2 + h2 > 1e-14 ? p2 / (p2 + h2) : 0;
    }
    // Position and spaciousness of what is left, from how alike the two channels are.
    const keep = cur === warm ? 0 : .8;
    for (let k = 0; k < BINS; k++) {
      const g = (1 - perc[k]) ** 2, a = x.lr[k], b = x.li[k], c = x.rr[k], d = x.ri[k];
      pll[k] = g * (a * a + b * b); prr[k] = g * (c * c + d * d); plr[k] = g * (a * c + b * d); pli[k] = g * (b * c - a * d);
    }
    for (let k = 0; k < BINS; k++) {
      const a = k ? k - 1 : 0, b = k < BINS - 1 ? k + 1 : k;
      sll[k] = keep * sll[k] + (pll[a] + 2 * pll[k] + pll[b]); srr[k] = keep * srr[k] + (prr[a] + 2 * prr[k] + prr[b]);
      slr[k] = keep * slr[k] + (plr[a] + 2 * plr[k] + plr[b]); sli[k] = keep * sli[k] + (pli[a] + 2 * pli[k] + pli[b]);
      const sum = sll[k] + srr[k];
      if (sum < 1e-14) { amb[k] = 0; cen[k] = 0; continue; }
      const diff = sll[k] - srr[k], cross2 = slr[k] * slr[k] + sli[k] * sli[k];
      const weak = Math.max(0, (sum - Math.sqrt(diff * diff + 4 * cross2)) / 2);     // the part both channels don't share
      amb[k] = smooth(.04, .8, 2 * weak / sum);
      const lean = Math.abs(diff) / Math.max(1e-14, sum - 2 * weak);
      cen[k] = quick && slr[k] > 0 ? (1 - smooth(.12, .55, lean)) * smooth(.2, .7, slr[k] / Math.sqrt(sll[k] * srr[k] + 1e-20)) : 0;
    }
    if (cur < f0 || cur >= f1) continue;
    for (let k = 0; k < BINS; k++) spectrum[k] += x.m[k] * x.m[k];
    const pos = cur * HOP - lead - outStart;
    // Two real layers per inverse transform: one rides in the real part, the other in the imaginary part.
    const put = (a, b, fill) => {
      for (let k = 0; k < BINS; k++) {
        fill(k); const [ar, ai, br, bi] = v;
        re[k] = ar - bi; im[k] = ai + br;
        if (k && k < HALF) { re[FRAME - k] = ar + bi; im[FRAME - k] = br - ai; }
      }
      fft.run(im, re);
      const A = out[a], B = out[b];
      for (let i = 0; i < FRAME; i++) { const w = win[i] * scale; A[pos + i] += re[i] * w; B[pos + i] += im[i] * w; }
    };
    const v = [0, 0, 0, 0], q = k => (1 - perc[k]) * amb[k], c = k => (1 - perc[k]) * (1 - amb[k]) * cen[k] / 2;
    const pair = m => k => { const p = m(k); v[0] = x.lr[k] * p; v[1] = x.li[k] * p; v[2] = x.rr[k] * p; v[3] = x.ri[k] * p; };
    put(6, 7, pair(q));
    if (quick) put(2, 3, pair(k => perc[k]));
    put(4, 5, k => {
      const p = (1 - perc[k]) * (1 - amb[k]), g = c(k), mr = (x.lr[k] + x.rr[k]) * g, mi = (x.li[k] + x.ri[k]) * g;
      v[0] = x.lr[k] * p - mr; v[1] = x.li[k] * p - mi; v[2] = x.rr[k] * p - mr; v[3] = x.ri[k] * p - mi;
    });
    if (quick) put(0, 1, k => { const g = c(k), r = (x.lr[k] + x.rr[k]) * g, i = (x.li[k] + x.ri[k]) * g, lo = LOW[k]; v[0] = r * (1 - lo); v[1] = i * (1 - lo); v[2] = r * lo; v[3] = i * lo; });
    if (onProgress && (cur & 255) === 0) onProgress((cur - f0) / (f1 - f0));
  }
  return { start: outStart, layers: out.filter(Boolean), spectrum };
}

// Finds where the treble stops dead, the fingerprint of MP3/AAC compression. Returns Hz, or null for a full-range file.
export function findCutoff(spectrum, rate) {
  const hz = rate / FRAME, dB = Array.from(spectrum, v => 10 * Math.log10(v + 1e-12));
  const mean = (a, b) => { let s = 0, n = 0; for (let k = Math.round(a / hz); k <= Math.min(BINS - 1, Math.round(b / hz)); k++) { s += dB[k]; n++; } return n ? s / n : -120; };
  let best = 0, where = null;
  for (let f = 9000; f <= 20200; f += hz) {
    const drop = mean(f - 900, f - 200) - mean(f + 200, f + 900);
    if (drop > best) { best = drop; where = f; }
  }
  return best > 14 && where < 20000 ? where : null;
}

// Mono songs get a gentle left/right spread that cancels perfectly when summed, so there is something to place in the room.
export function widenMono(x) {
  const fft = new FFT(FRAME), n = x.length, side = new Float32Array(n), win = new Float64Array(FRAME);
  for (let i = 0; i < FRAME; i++) win[i] = Math.sin(Math.PI * (i + .5) / FRAME);
  const g = Float64Array.from({ length: BINS }, (_, k) => k < 8 ? 0 : .55 * Math.sin(2 * Math.PI * 1.7 * Math.log2(k / 8)) * smooth(8, 24, k));
  const re = new Float64Array(FRAME), im = new Float64Array(FRAME), scale = 1 / (FRAME * 2);
  for (let s = HOP - FRAME; s < n; s += HOP) {
    im.fill(0); for (let i = 0; i < FRAME; i++) re[i] = (s + i >= 0 && s + i < n ? x[s + i] : 0) * win[i];
    fft.run(re, im);
    for (let k = 0; k < BINS; k++) { re[k] *= g[k]; im[k] *= g[k]; if (k && k < HALF) { re[FRAME - k] *= g[k]; im[FRAME - k] *= g[k]; } }
    fft.run(im, re);
    for (let i = 0; i < FRAME; i++) if (s + i >= 0 && s + i < n) side[s + i] += re[i] * win[i] * scale;
  }
  return [x.map((v, i) => v + side[i]), x.map((v, i) => v - side[i])];
}

// High-quality sample-rate conversion by the ratio up/down (windowed sinc, about 100 dB clean).
export function resample(x, up, down) {
  const n = Math.ceil(x.length * up / down), out = new Float32Array(n), cut = Math.min(1, up / down) * .955, half = Math.ceil(36 / Math.min(1, up / down)), len = 2 * half, table = new Float32Array(up * len);
  const bes = z => { let s = 1, t = 1; for (let k = 1; k < 30; k++) { t *= (z / (2 * k)) ** 2; s += t; } return s; }, b0 = bes(9.5);
  for (let p = 0; p < up; p++) { let sum = 0; for (let i = 0; i < len; i++) { const d = i - half + 1 - p / up, r = d / half, v = Math.abs(r) >= 1 ? 0 : (Math.abs(d) < 1e-9 ? cut : Math.sin(Math.PI * d * cut) / (Math.PI * d)) * bes(9.5 * Math.sqrt(1 - r * r)) / b0; table[p * len + i] = v; sum += v; } for (let i = 0; i < len; i++) table[p * len + i] /= sum; }
  for (let i = 0; i < n; i++) { const q = i * down, i0 = Math.floor(q / up), row = (q % up) * len, a = i0 - half + 1; let s = 0; if (a >= 0 && a + len <= x.length) for (let k = 0; k < len; k++) s += x[a + k] * table[row + k]; else for (let k = 0; k < len; k++) { const j = a + k; if (j >= 0 && j < x.length) s += x[j] * table[row + k]; } out[i] = s; }
  return out;
}
