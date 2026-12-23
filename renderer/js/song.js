import { widenMono, findCutoff, FRAME, HOP } from './dsp.js';
import { RATE } from './brir.js';
const scratch = new OfflineAudioContext(2, 1, RATE);
let pool = null;
const workers = () => pool ||= Array.from({ length: Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)) }, () => new Worker(new URL('./split-worker.js', import.meta.url), { type: 'module' }));

export const decode = data => scratch.decodeAudioData(data);

// Down to two channels, whatever came in.
function stereo(buf) {
  const c = i => buf.getChannelData(i), n = buf.numberOfChannels; if (n === 1) return { L: c(0), R: c(0), mono: true };
  if (n < 6) return { L: c(0).slice(), R: c(1).slice() };
  const mix = (a, s) => a.map((v, i) => v + .71 * c(2)[i] + .71 * s[i] + .5 * c(3)[i]); return { L: mix(c(0), c(4)), R: mix(c(1), c(5)) };
}

// Splits a decoded song into its seven layers, using every spare processor core.
export async function prepare(buf, onProgress = () => {}, signal) {
  let { L, R, mono } = stereo(buf); const n = L.length;
  if (!mono) { let d = 0, e = 0; for (let i = 0; i < n; i += 7) { d += (L[i] - R[i]) ** 2; e += L[i] ** 2 + R[i] ** 2; } mono = d < e * 1e-5; }
  if (mono) [L, R] = widenMono(L);
  const layers = new AudioBuffer({ length: n, numberOfChannels: 7, sampleRate: RATE }), out = Array.from({ length: 7 }, (_, i) => layers.getChannelData(i)), spectrum = new Float64Array(FRAME / 2 + 1);
  const ws = workers(), piece = HOP * Math.max(200, Math.ceil(n / HOP / (ws.length * 3))), jobs = []; for (let a = 0; a < n; a += piece) jobs.push([a, Math.min(n, a + piece)]);
  const done = jobs.map(() => 0), tell = () => onProgress(done.reduce((a, b) => a + b, 0) / jobs.length); let next = 0;
  await Promise.all(ws.map(async w => {
    while (next < jobs.length && !signal?.aborted) {
      const id = next++, [from, to] = jobs[id], a = Math.max(0, from - 40000), b = Math.min(n, to + 12000), l = L.slice(a, b), r = R.slice(a, b);
      const res = await new Promise((ok, no) => { w.onerror = e => no(new Error(e.message)); w.onmessage = ({ data }) => { if (data.id !== id) return; if (data.progress !== undefined) { done[id] = data.progress; tell(); } else ok(data); }; w.postMessage({ id, L: l, R: r, base: a, from, to, length: n }, [l.buffer, r.buffer]); });
      res.layers.forEach((x, k) => { const o = out[k]; for (let i = Math.max(0, -res.start), e = Math.min(x.length, n - res.start); i < e; i++) o[res.start + i] += x[i]; });
      res.spectrum.forEach((v, i) => spectrum[i] += v); done[id] = 1; tell();
    }
  }));
  signal?.throwIfAborted();
  // overview for the waveform, and the loudest stretch for level matching
  const cols = 1200, wave = new Float32Array(cols), step = n / cols; let peak = 0; for (let c = 0; c < cols; c++) { let s = 0, k = 0; for (let i = Math.floor(c * step); i < (c + 1) * step && i < n; i += 5) { s += L[i] ** 2 + R[i] ** 2; k++; } wave[c] = Math.sqrt(s / (2 * k || 1)); peak = Math.max(peak, wave[c]); }
  const span = Math.max(1, Math.round(4 * RATE / step)); let best = -1, loudest = 0, run = 0; for (let c = 0; c < cols; c++) { run += wave[c] ** 2 - (c >= span ? wave[c - span] ** 2 : 0); if (run > best) { best = run; loudest = Math.max(0, (c - span + 1) * step / RATE); } }
  const energy = out.map(x => { let s = 0; for (let i = 0; i < n; i += 3) s += x[i] * x[i]; return s; });
  return { layers, duration: n / RATE, wave: wave.map(v => v / (peak || 1)), loudest, mono, energy, cutoff: findCutoff(spectrum, RATE) };
}
