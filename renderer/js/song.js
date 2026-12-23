import { widenMono, findCutoff, FRAME, HOP } from './dsp.js';
import { RATE } from './brir.js';
const scratch = new OfflineAudioContext(2, 1, RATE);
let pool = null;
// One message to one worker, one answer back.
const ask = (w, msg, transfer, onProgress) => new Promise((ok, no) => { w.onerror = e => no(new Error(e.message)); w.onmessage = ({ data }) => { if (data.id !== msg.id) return; if (data.progress !== undefined) onProgress?.(data.progress); else ok(data); }; w.postMessage(msg, transfer); });
const workers = () => pool ||= Array.from({ length: Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)) }, () => new Worker(new URL('./split-worker.js', import.meta.url), { type: 'module' }));

export const decode = data => scratch.decodeAudioData(data);

// Down to two channels, whatever came in.
function stereo(buf) {
  const c = i => buf.getChannelData(i), n = buf.numberOfChannels; if (n === 1) return { L: c(0), R: c(0), mono: true };
  if (n < 6) return { L: c(0).slice(), R: c(1).slice() };
  const mix = (a, s) => a.map((v, i) => v + .71 * c(2)[i] + .71 * s[i] + .5 * c(3)[i]); return { L: mix(c(0), c(4)), R: mix(c(1), c(5)) };
}

let serial = 0, queue = Promise.resolve();
const alone = fn => { const r = queue.then(fn); queue = r.catch(() => {}); return r; };     // the workers do one song at a time
export const convertRate = (chans, up, down) => alone(async () => { const ws = workers(), out = []; let next = 0; await Promise.all(ws.map(async w => { while (next < chans.length) { const i = next++, x = chans[i].slice(); out[i] = (await ask(w, { id: 'r' + serial++, x, resample: [up, down] }, [x.buffer])).out; } })); return out; });

// Splits what is left once voices, bass and drums are taken out into instruments (O) and ambience (A), for the samples [a, b).
export const partsLeft = (L, R, a, b) => alone(async () => { const from = Math.max(0, Math.floor((a - FRAME) / HOP) * HOP), to = Math.min(L.length, b + FRAME), { layers, start } = await ask(workers()[0], { id: 'l' + serial++, L, R, base: 0, from, to, length: L.length, quick: false }, [L.buffer, R.buffer]), cut = x => x.slice(a - start, b - start), [ol, or, al, ar] = layers.map(cut); return { O: [ol, or], A: [al, ar] }; });

// The song as the AI model wants it: stereo at 44.1 kHz.
export const forModel = buf => { const { L, R } = stereo(buf); return convertRate(L === R ? [L] : [L, R], 147, 160).then(o => [o[0], o[1] || o[0]]); };

// Splits a decoded song into its eight layers, using every spare processor core.
// stems, when the AI model has finished: { vocals, side, bass, drumsL, drumsR } at 48 kHz. The voice's own echo and width (side) goes to the ambience,
// so none of the singing is left in the instruments.
export const fromStems = true;
export const prepare = (buf, onProgress, signal, stems) => alone(() => split(buf, onProgress, signal, stems));
async function split(buf, onProgress = () => {}, signal, stems) {
  signal?.throwIfAborted(); if (stems && stems.vocals.getChannelData) { const m = b => b.getChannelData(0).map((v, i) => (v + b.getChannelData(1)[i]) / 2); stems = { vocals: m(stems.vocals), bass: m(stems.bass), drumsL: stems.drums.getChannelData(0), drumsR: stems.drums.getChannelData(1) }; }
  let { L, R, mono } = stereo(buf); const n = L.length;
  if (!mono) { let d = 0, e = 0; for (let i = 0; i < n; i += 7) { d += (L[i] - R[i]) ** 2; e += L[i] ** 2 + R[i] ** 2; } mono = d < e * 1e-5; }
  let full = [L, R]; if (stems) { const { vocals: v, side: e = [], bass: b, drumsL: dl, drumsR: dr } = stems, g = (x, i) => x[i] || 0; L = L.map((x, i) => x - g(v, i) - g(e, i) - g(b, i) - g(dl, i)); R = R.map((x, i) => x - g(v, i) + g(e, i) - g(b, i) - g(dr, i)); if (mono) L = R = L.map((x, i) => (x + R[i]) / 2); }
  if (mono) { [L, R] = widenMono(L); if (!stems) full = [L, R]; }
  const layers = new AudioBuffer({ length: n, numberOfChannels: 8, sampleRate: RATE }), out = Array.from({ length: 8 }, (_, i) => layers.getChannelData(i)), spectrum = new Float64Array(FRAME / 2 + 1);
  const ws = workers(), piece = HOP * Math.max(200, Math.ceil(n / HOP / (ws.length * 3))), jobs = []; for (let a = 0; a < n; a += piece) jobs.push([a, Math.min(n, a + piece)]);
  const done = jobs.map(() => 0), tell = () => onProgress(done.reduce((a, b) => a + b, 0) / jobs.length); let next = 0;
  await Promise.all(ws.map(async w => {
    while (next < jobs.length && !signal?.aborted) {
      const j = next++, [from, to] = jobs[j], a = Math.max(0, from - 40000), b = Math.min(n, to + 12000), l = L.slice(a, b), r = R.slice(a, b);
      const res = await ask(w, { id: 's' + serial++, L: l, R: r, base: a, from, to, length: n, quick: !stems }, [l.buffer, r.buffer], p => { done[j] = p; tell(); });
      res.layers.forEach((x, k) => { const o = out[stems ? k + 4 : k]; for (let i = Math.max(0, -res.start), e = Math.min(x.length, n - res.start); i < e; i++) o[res.start + i] += x[i]; });
      res.spectrum.forEach((v, i) => spectrum[i] += v); done[j] = 1; tell();
    }
  }));
  signal?.throwIfAborted(); if (stems) { const put = (c, x) => out[c].set(x.length > n ? x.subarray(0, n) : x); put(0, stems.vocals); put(1, stems.bass); put(2, stems.drumsL); put(3, stems.drumsR); if (stems.side && !mono) { const e = stems.side, m = Math.min(n, e.length); for (let i = 0; i < m; i++) { out[6][i] += e[i]; out[7][i] -= e[i]; } } [L, R] = full; }
  // overview for the waveform, and the loudest stretch for level matching
  const cols = 1200, wave = new Float32Array(cols), step = n / cols; let peak = 0; for (let c = 0; c < cols; c++) { let s = 0, k = 0; for (let i = Math.floor(c * step); i < (c + 1) * step && i < n; i += 5) { s += L[i] ** 2 + R[i] ** 2; k++; } wave[c] = Math.sqrt(s / (2 * k || 1)); peak = Math.max(peak, wave[c]); }
  const span = Math.max(1, Math.round(4 * RATE / step)); let best = -1, loudest = 0, run = 0; for (let c = 0; c < cols; c++) { run += wave[c] ** 2 - (c >= span ? wave[c - span] ** 2 : 0); if (run > best) { best = run; loudest = Math.max(0, (c - span + 1) * step / RATE); } }
  const energy = out.map(x => { let s = 0; for (let i = 0; i < n; i += 3) s += x[i] * x[i]; return s; });
  return { layers, duration: n / RATE, wave: wave.map(v => v / (peak || 1)), loudest, mono, energy, studio: !!stems, cutoff: stems ? null : findCutoff(spectrum, RATE) };
}
