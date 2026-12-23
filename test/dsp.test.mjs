import { resample, splitPiece, FFT, findCutoff, widenMono, HOP, FRAME } from '../renderer/js/dsp.js';
import assert from 'node:assert';
const fs = 48000, n = HOP * 560; const rnd = (s => () => (s = (s * 16807) % 2147483647) / 1073741823.5 - 1)(7);
const pow = (a, b = 24000, e = n - 24000) => { let s = 0; for (let i = b; i < e; i++) s += a[i] * a[i]; return s / (e - b); };
const db = x => 10 * Math.log10(x + 1e-20);
function split(L, R, cuts = [0, n]) {
  const out = Array.from({ length: 8 }, () => new Float32Array(n)); let sp;
  for (let c = 0; c + 1 < cuts.length; c++) {
    const from = cuts[c], to = cuts[c + 1], a = Math.max(0, from - 40000), b = Math.min(n, to + 40000);
    const r = splitPiece(L.subarray(a, b), R.subarray(a, b), a, from, to, n);
    r.layers.forEach((l, k) => { for (let i = 0; i < l.length; i++) { const j = r.start + i; if (j >= 0 && j < n) out[k][j] += l[i]; } });
    sp = r.spectrum;
  } return { out, sp };
}
const tone = (f, a = .2) => Float32Array.from({ length: n }, (_, i) => a * Math.sin(2 * Math.PI * f * i / fs));
const noise = (a = .1) => Float32Array.from({ length: n }, () => a * rnd());
const clicks = Float32Array.from({ length: n }, (_, i) => { const t = i % 12000; return t < 1500 ? .7 * rnd() * Math.exp(-t / 250) : 0; });
const add = (...x) => x[0].map((_, i) => x.reduce((s, a) => s + a[i], 0));
const mul = (x, g) => x.map(v => v * g);
const share = o => { const p = o.map(x => pow(x)), t = p.reduce((a, b) => a + b); return p.map(v => +(100 * v / t).toFixed(1)); };

const vocal = tone(440), left = tone(1200), right = tone(1900), nl = noise(), nr = noise();
const mixL = add(vocal, left, nl, clicks), mixR = add(vocal, right, nr, clicks);
const t0 = performance.now(); const { out } = split(mixL, mixR); const el = performance.now() - t0;
let worst = 0; for (let i = 0; i < n; i++) worst = Math.max(worst, Math.abs(out[0][i] + out[1][i] + out[2][i] + out[4][i] + out[6][i] - mixL[i]), Math.abs(out[0][i] + out[1][i] + out[3][i] + out[5][i] + out[7][i] - mixR[i]));
console.log('layers add back to the song, worst error', db(worst * worst).toFixed(1), 'dB'); assert(worst < 1e-5);
const cut = split(mixL, mixR, [0, HOP * 200, HOP * 401, n]).out; let seam = 0; for (let k = 0; k < 8; k++) for (let i = 0; i < n; i++) seam = Math.max(seam, Math.abs(cut[k][i] - out[k][i]));
console.log('cut into 3 pieces vs whole, worst difference', db(seam * seam).toFixed(1), 'dB'); assert(seam < 1e-3);
console.log('speed', (n / fs / (el / 1000)).toFixed(0) + 'x real time');
const cases = { 'centre tone → V': [vocal, vocal, [0]], 'low centre tone → B': [tone(70), tone(70), [1]], 'hard left tone → OL': [left, tone(1200, 0), [4]], 'hard right tone → OR': [tone(1, 0), right, [5]], 'unrelated noise → AL+AR': [nl, nr, [6, 7]], 'clicks → DL+DR': [clicks, clicks, [2, 3]] };
for (const [name, [L, R, want]] of Object.entries(cases)) { const s = share(split(L, R).out), got = want.reduce((a, k) => a + s[k], 0); console.log(name.padEnd(28), got.toFixed(1) + '%', s.join(' ')); assert(got > 65, name); }
// lossy cutoff detection: brickwall noise at 16 kHz through a long windowed-sinc
const taps = 401, h = Array.from({ length: taps }, (_, i) => { const m = i - 200, w = .5 - .5 * Math.cos(2 * Math.PI * i / 400), c = 16000 / fs; return w * (m ? Math.sin(2 * Math.PI * c * m) / (Math.PI * m) : 2 * c); });
const w = noise(.3), cutN = new Float32Array(n); for (let i = 400; i < n; i++) { let s = 0; for (let k = 0; k < taps; k++) s += h[k] * w[i - k]; cutN[i] = s; }
const c1 = findCutoff(split(cutN, cutN).sp, fs), c2 = findCutoff(split(w, w).sp, fs); console.log('cutoff of 16 kHz-limited noise', c1, '| full-range noise', c2); assert(Math.abs(c1 - 16000) < 400 && c2 === null);
const [ml, mr] = widenMono(mixL); let e = 0; for (let i = 0; i < n; i++) e = Math.max(e, Math.abs((ml[i] + mr[i]) / 2 - mixL[i])); console.log('mono spread sums back, error', e.toExponential(1)); assert(e < 1e-6);
{ const x = tone(997, .5), t = performance.now(), y = resample(resample(x, 147, 160), 160, 147); let e = 0; for (let i = 4000; i < n - 4000; i++) e = Math.max(e, Math.abs(x[i] - y[i])); console.log('48k → 44.1k → 48k error', db(e * e).toFixed(1), 'dB,', (performance.now() - t).toFixed(0), 'ms'); assert(e < 1e-3); }
console.log('ok');
