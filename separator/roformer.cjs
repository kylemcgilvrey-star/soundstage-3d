// The vocal model (Mel-Band RoFormer) works on a picture of the sound: how strong and at what phase each pitch is, 100 times a second.
// This makes that picture from the samples, and samples from the picture the model gives back.
const N = 2048, HOP = 441, BINS = N / 2 + 1, PIECE = 352800, FRAMES = PIECE / HOP + 1;
const WIN = Float64Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), COS = new Float64Array(N / 2), SIN = new Float64Array(N / 2), REV = new Uint32Array(N);
for (let i = 0; i < N / 2; i++) { COS[i] = Math.cos(2 * Math.PI * i / N); SIN[i] = Math.sin(2 * Math.PI * i / N); } for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 11; b++) if (i >> b & 1) r |= 1 << (10 - b); REV[i] = r; }
function fft(re, im) {
  for (let i = 0; i < N; i++) { const j = REV[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= N; size <<= 1) { const h = size >> 1, step = N / size; for (let k = 0, t = 0; k < h; k++, t += step) { const c = COS[t], s = SIN[t]; for (let i = k; i < N; i += size) { const j = i + h, x = re[j] * c + im[j] * s, y = im[j] * c - re[j] * s; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } } }
}
const re = new Float64Array(N), im = new Float64Array(N), mirror = i => i < 0 ? -i : i >= PIECE ? 2 * PIECE - 2 - i : i;
// Two channels at once: one as the real part, the other as the imaginary part. Out: left real, left imaginary, right real, right imaginary.
exports.toPicture = (l, r) => {
  const o = new Float32Array(4 * BINS * FRAMES), P = BINS * FRAMES;
  for (let t = 0; t < FRAMES; t++) {
    const a = t * HOP - N / 2; for (let i = 0; i < N; i++) { const j = mirror(a + i); re[i] = l[j] * WIN[i]; im[i] = r[j] * WIN[i]; } fft(re, im);
    for (let k = 0; k < BINS; k++) { const j = (N - k) % N, q = k * FRAMES + t; o[q] = (re[k] + re[j]) / 2; o[P + q] = (im[k] - im[j]) / 2; o[2 * P + q] = (im[k] + im[j]) / 2; o[3 * P + q] = (re[j] - re[k]) / 2; }
  } return o;
};
exports.toSound = o => {
  const P = BINS * FRAMES, len = PIECE + N, l = new Float64Array(len), r = new Float64Array(len), w = new Float64Array(len);
  for (let t = 0; t < FRAMES; t++) {
    for (let k = 0; k < BINS; k++) { const q = k * FRAMES + t, edge = k === 0 || k === N / 2, a = o[q], b = edge ? 0 : o[P + q], c = o[2 * P + q], d = edge ? 0 : o[3 * P + q]; re[k] = a - d; im[k] = b + c; if (!edge) { re[N - k] = a + d; im[N - k] = c - b; } }
    fft(im, re); const at = t * HOP; for (let i = 0; i < N; i++) { const v = WIN[i] / N; l[at + i] += re[i] * v; r[at + i] += im[i] * v; w[at + i] += WIN[i] ** 2; }
  }
  const L = new Float32Array(PIECE), R = new Float32Array(PIECE); for (let i = 0; i < PIECE; i++) { const j = i + N / 2, v = Math.max(1e-8, w[j]); L[i] = l[j] / v; R[i] = r[j] / v; } return [L, R];
};
Object.assign(exports, { BINS, FRAMES, PIECE });
