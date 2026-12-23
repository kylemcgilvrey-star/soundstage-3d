// Keeps music sounding the way it was mixed. Many speakers and a room together thicken the bass and dull the treble, so the processed
// sound is compared with the original, range by range, and the broad difference is taken out again. The character of the speakers
// you chose is left alone, and so are your own tone settings.
import { FFT } from './dsp.js'; import { RATE } from './brir.js';
export const RANGES = Array.from({ length: 19 }, (_, i) => 35 * 2 ** (i / 2));      // half an octave apart, 35 Hz to 18 kHz
const N = 8192;
// How much of each range there is, in dB.
export function rangesOf(chans) {
  const fft = new FFT(N), P = new Float64Array(N / 2), re = new Float64Array(N), im = new Float64Array(N); for (const d of chans) for (let i = 0; i + N <= d.length; i += N / 2) { im.fill(0); for (let k = 0; k < N; k++) re[k] = d[i + k] * (.5 - .5 * Math.cos(2 * Math.PI * k / N)); fft.run(re, im); for (let k = 1; k < N / 2; k++) P[k] += re[k] ** 2 + im[k] ** 2; }
  return RANGES.map(f => { let s = 0; const a = Math.max(1, Math.round(f * 2 ** -.33 * N / RATE)), b = Math.min(N / 2 - 1, Math.round(f * 2 ** .33 * N / RATE)); for (let k = a; k <= b; k++) s += P[k]; return 10 * Math.log10(s + 1e-12); });
}
// What to add to each range so that `got` sounds like `want`. share: how much of the difference to take out.
export function toneFor(got, want, share) {
  const top = Math.max(...want), sure = want.map(v => Math.min(1, Math.max(0, (v - top + 62) / 12))), diff = got.map((v, i) => want[i] - v);      // ranges with nothing in them say nothing
  let m = 0, w = 0; for (let i = 7; i < 16; i++) { m += diff[i] * sure[i]; w += sure[i]; } m = w ? m / w : 0; const d = diff.map((v, i) => (v - m) * sure[i]); return d.map((v, i) => +(Math.max(-7, Math.min(5, ((d[i - 1] ?? v) + 2 * v + (d[i + 1] ?? v)) / 4 * share))).toFixed(2));
}
// Takes out bass that is louder than it should be, below about 300 Hz, and changes nothing else.
export const lessBass = (got, want) => toneFor(got, want, .9).map((v, i) => RANGES[i] < 300 ? Math.min(0, +v.toFixed(2)) : 0);
// The same as a filter that adds no delay (minimum phase).
export function toneFilter(tone, len = 2048) {
  const n = 8192, fft = new FFT(n), re = new Float64Array(n), im = new Float64Array(n); for (let k = 0; k <= n / 2; k++) { const x = Math.min(RANGES.length - 1, Math.max(0, 2 * Math.log2(Math.max(1, k * RATE / n) / RANGES[0]))), i = Math.min(RANGES.length - 2, Math.floor(x)), t = (1 - Math.cos((x - i) * Math.PI)) / 2; re[k] = re[(n - k) % n] = (tone[i] * (1 - t) + tone[i + 1] * t) / 8.685889638; }
  fft.run(im, re); for (let k = 0; k < n; k++) { const g = (k === 0 || k === n / 2 ? 1 : k < n / 2 ? 2 : 0) / n; re[k] *= g; im[k] *= g; }      // swapping the two parts runs the transform backwards
  fft.run(re, im); for (let k = 0; k < n; k++) { const a = Math.exp(re[k]), b = im[k]; re[k] = a * Math.cos(b); im[k] = a * Math.sin(b); } fft.run(im, re); return Float32Array.from({ length: len }, (_, k) => re[k] / n * (k < len * .75 ? 1 : Math.cos((k / len - .75) * 2 * Math.PI) ** 2));
}
