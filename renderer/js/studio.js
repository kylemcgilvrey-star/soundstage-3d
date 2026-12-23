// The careful separation: feeds the song to the AI model piece by piece and joins the results up.
import { convertRate, forModel } from './song.js';
const SIZE = 343980, LAP = SIZE / 4, STEP = SIZE - LAP, NAMES = ['vocals', 'bass', 'drumsL', 'drumsR'];
export const LONGEST = 12 * 60;      // seconds. Longer songs would need too much memory while the two versions swap over
const ramp = (i, n) => i < LAP ? (i + 1) / (LAP + 1) : i >= n - LAP ? (n - i) / (LAP + 1) : 1;

// piece(l, r) runs the model on SIZE samples. Resolves to the four parts at 44.1 kHz, exactly as long as the song.
export async function separate(L, R, piece, onProgress, signal) {
  const n = L.length, out = NAMES.map(() => new Float32Array(n)), sum = new Float32Array(n), starts = []; for (let a = 0; a === 0 || a + LAP < n; a += STEP) starts.push(a);
  for (const [k, a] of starts.entries()) {
    signal?.throwIfAborted(); const l = new Float32Array(SIZE), r = new Float32Array(SIZE); l.set(L.subarray(a, a + SIZE)); r.set(R.subarray(a, a + SIZE));
    const got = await piece(l, r), end = Math.min(SIZE, n - a); for (let i = 0; i < end; i++) { const w = ramp(i, SIZE); sum[a + i] += w; out.forEach((o, c) => { o[a + i] += got[NAMES[c]][i] * w; }); }
    onProgress?.((k + 1) / starts.length, got.on);
  }
  for (const o of out) for (let i = 0; i < n; i++) o[i] /= sum[i]; return out;
}
const at48 = async parts => Object.fromEntries((await convertRate(parts, 160, 147)).map((x, i) => [NAMES[i], x]));
const weave = parts => { const n = parts[0].length, o = new Float32Array(n * 4); parts.forEach((x, c) => { for (let i = 0; i < n; i++) o[i * 4 + c] = x[i]; }); return o; };
const unweave = all => NAMES.map((_, c) => { const n = all.length >> 2, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = all[i * 4 + c]; return x; });

// A separation done earlier, if it is still on disk.
export async function recall(pc, path) { const kept = await pc.partsGet(path).catch(() => null); return kept && { stems: await at48(unweave(new Float32Array(kept.data))), cutoff: kept.meta.cutoff ?? null }; }
export async function studioParts(pc, buf, path, meta, onProgress, signal) {
  const [L, R] = await forModel(buf); signal?.throwIfAborted(); const parts = await separate(L, R, pc.partsRun, onProgress, signal); signal?.throwIfAborted();
  if (path) pc.partsPut(path, weave(parts).buffer, meta).catch(() => {}); return at48(parts);
}
