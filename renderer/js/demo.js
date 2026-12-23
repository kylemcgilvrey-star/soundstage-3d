// A short original piece, made from scratch, so the app has something to play before a song is imported.
export function demoSong(rate = 48000) {
  const bpm = 92, beat = 60 / bpm, bars = 12, n = Math.round(bars * 4 * beat * rate), L = new Float32Array(n), R = new Float32Array(n), T = 2 * Math.PI;
  let seed = 99; const rnd = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1, hz = m => 440 * 2 ** ((m - 69) / 12);
  const put = (at, len, l, r, fn) => { const s = Math.round(at * rate), e = Math.round(len * rate); for (let i = 0; i < e; i++) { const v = fn(i / rate, i), j = (s + i) % n; L[j] += v * l; R[j] += v * r; } };
  const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 69]], roots = [33, 29, 36, 31];
  for (let bar = 0; bar < bars; bar++) {
    const t0 = bar * 4 * beat, ch = chords[bar % 4], root = roots[bar % 4];
    ch.forEach((m, k) => [-1, 1].forEach(side => { const f = hz(m) * (1 + side * .0022 * (k + 1)), p = rnd() * 3; put(t0, 4 * beat + .5, side < 0 ? .05 : .012, side > 0 ? .05 : .012, t => { const env = Math.min(1, t / .6) * Math.min(1, (4 * beat + .5 - t) / .5); let v = 0; for (let h = 1; h < 7; h++) v += Math.sin(T * f * h * t + p * h) / h ** 1.5; return v * env; }); }));
    [0, 1.5, 2, 3.5].forEach(b => put(t0 + b * beat, .5, .24, .24, t => { const f = hz(root + 12); return (Math.sin(T * f * t) + .35 * Math.sin(T * 2 * f * t) + .15 * Math.sin(T * 3 * f * t)) * Math.min(1, t / .006) * Math.exp(-t * 5); }));
    if (bar > 0) [0, 2, 2.75].forEach(b => put(t0 + b * beat, .35, .6, .6, t => Math.sin(T * (48 * t + 9 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 11)));
    if (bar > 0) [1, 3].forEach(b => { let y = 0; put(t0 + b * beat, .28, .34, .34, t => { const x = rnd(); y = .6 * y + .4 * x; return (x - y) * Math.exp(-t * 19) + .5 * Math.sin(T * 190 * t) * Math.exp(-t * 26); }); });
    if (bar > 1) for (let k = 0; k < 8; k++) { let y = 0; put(t0 + k * beat / 2, .07, k & 1 ? .05 : .13, k & 1 ? .13 : .05, t => { const x = rnd(); y = .2 * y + .8 * x; return (x - y) * 1.8 * Math.exp(-t * (k % 4 === 3 ? 28 : 70)); }); }
    if (bar > 1) for (let k = 0; k < 8; k++) { const f = hz(ch[[0, 2, 1, 3, 2, 1, 3, 2][k]] + 12), s = k & 1; [0, 1, 2].forEach(e => put(t0 + k * beat / 2 + e * beat * .75, .7, (s ^ e & 1 ? .015 : .11) * .5 ** e, (s ^ e & 1 ? .11 : .015) * .5 ** e, t => (Math.sin(T * f * t) + .4 * Math.sin(T * 3.01 * f * t) * Math.exp(-t * 9)) * Math.min(1, t / .003) * Math.exp(-t * 6))); }
    if (bar > 3) [[0, 76, 1.4], [1.5, 74, .45], [2, 72, 1.3], [3.5, 71, .5]].forEach(([b, m, len], i) => { const f = hz(m - (bar % 4 === 3 ? 2 : bar % 2) - (i === 3 && bar % 2 ? 2 : 0)); let ph = 0; put(t0 + b * beat, len * beat + .15, .13, .13, t => { ph += T * f * (1 + .005 * Math.sin(T * 5.2 * t) * Math.min(1, t / .4)) / rate; const env = Math.min(1, t / .05) * Math.min(1, (len * beat + .15 - t) / .15); return (Math.sin(ph) + .45 * Math.sin(2 * ph) + .28 * Math.sin(3 * ph) + .12 * Math.sin(5 * ph)) * env; }); });
  }
  // open, unrelated reverb in each channel for a sense of space
  for (const x of [L, R]) { const src = x.slice(), taps = Array.from({ length: 34 }, (_, i) => [Math.round((.02 + Math.abs(rnd()) * .5 + i * .012) * rate), rnd() * .11 * Math.exp(-i / 15)]); for (const [d, g] of taps) for (let i = 0; i < n; i++) x[i] += src[(i - d + n) % n] * g; }
  let p = 0; for (let i = 0; i < n; i++) p = Math.max(p, Math.abs(L[i]), Math.abs(R[i])); for (let i = 0; i < n; i++) { L[i] *= .89 / p; R[i] *= .89 / p; }
  return [L, R];
}
