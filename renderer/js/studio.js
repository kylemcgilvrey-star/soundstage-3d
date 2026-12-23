// The careful separation: feeds the song to the AI models piece by piece and joins the results up.
//   standard   one model finds vocals, bass, drums and the rest
//   best       a large model finds the vocals, then two specialists find the drums and the bass in what is left
import { convertRate, forModel } from './song.js';
const SIZE = 343980, VOICE = 352800, NAMES = ['vocals', 'side', 'bass', 'drumsL', 'drumsR'];
export const LONGEST = 12 * 60;      // seconds. Longer songs would need too much memory while the two versions swap over

// Runs one model over a whole song in overlapping pieces, fading from each to the next. The song is mirrored past its ends, so the model never
// sees it start or stop suddenly. run(l, r) resolves to { parts, on }.
export async function cover(L, R, size, step, fade, run, tell = () => {}, signal) {
  const n = L.length, pad = Math.min(size - step, n - 1), from = i => i < 0 ? -i : i >= n ? 2 * n - 2 - i : i, starts = []; for (let a = -pad; ; a += step) { starts.push(a); if (a + size >= n + pad) break; } let out; const sum = new Float32Array(n);
  for (const [k, a] of starts.entries()) {
    signal?.throwIfAborted(); const l = new Float32Array(size), r = new Float32Array(size); for (let i = 0; i < size; i++) { const j = from(a + i); if (j >= 0 && j < n) { l[i] = L[j]; r[i] = R[j]; } }
    const { parts, on } = await run(l, r); out ||= parts.map(() => new Float32Array(n)); const lo = Math.max(0, -a), hi = Math.min(size, n - a); for (let i = lo; i < hi; i++) { const w = Math.min(1, (i + 1) / fade, (size - i) / fade); sum[a + i] += w; for (let c = 0; c < parts.length; c++) out[c][a + i] += parts[c][i] * w; } tell((k + 1) / starts.length, on);
  }
  for (const o of out) for (let i = 0; i < n; i++) o[i] /= sum[i]; return out;
}
const both = (a, b, k = 1) => a.map((v, i) => (v + k * b[i]) / 2), less = (a, b) => a.map((v, i) => v - b[i]);

// Resolves to the five parts at 44.1 kHz, exactly as long as the song. side: what differs between the left and right voice, such as their echo and backing singers.
export async function separate(L, R, runs, best, onProgress = () => {}, signal) {
  const run = m => (l, r) => runs(m, l, r);
  if (!best) { const [vl, vr, bl, br, dl, dr] = await cover(L, R, SIZE, SIZE * .75, SIZE / 4, run('base'), onProgress, signal); return [both(vl, vr), both(vl, vr, -1), both(bl, br), dl, dr]; }
  const [vl, vr] = await cover(L, R, VOICE, VOICE / 2, 35280, run('vocals'), (p, on) => onProgress(p * .6, on), signal), l = less(L, vl), r = less(R, vr);
  const [dl, dr] = await cover(l, r, SIZE, SIZE * .75, SIZE / 4, run('drums'), (p, on) => onProgress(.6 + p * .2, on), signal), [bl, br] = await cover(l, r, SIZE, SIZE * .75, SIZE / 4, run('bass'), (p, on) => onProgress(.8 + p * .2, on), signal);
  return [both(vl, vr), both(vl, vr, -1), both(bl, br), dl, dr];
}
const at48 = async parts => Object.fromEntries((await convertRate(parts, 160, 147)).map((x, i) => [NAMES[i], x])), W = NAMES.length;
const weave = parts => { const n = parts[0].length, o = new Float32Array(n * W); parts.forEach((x, c) => { for (let i = 0; i < n; i++) o[i * W + c] = x[i]; }); return o; };
const unweave = all => NAMES.map((_, c) => { const n = all.length / W | 0, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = all[i * W + c]; return x; });

// A separation done earlier, if it is still on disk.
export async function recall(pc, path, best) { for (const how of best ? ['best'] : ['base']) { const kept = await pc.partsGet(path, how).catch(() => null); if (kept) return { stems: await at48(unweave(new Float32Array(kept.data))), cutoff: kept.meta.cutoff ?? null }; } return null; }
export async function studioParts(pc, buf, path, meta, best, onProgress, signal) {
  const [L, R] = await forModel(buf); signal?.throwIfAborted(); let parts; try { parts = await separate(L, R, pc.partsRun, best, onProgress, signal); } catch (e) { if (!best || e.name === 'AbortError') throw e; console.warn('best separation', e.message); best = false; parts = await separate(L, R, pc.partsRun, false, onProgress, signal); } signal?.throwIfAborted();
  if (path) pc.partsPut(path, best ? 'best' : 'base', weave(parts).buffer, meta).catch(() => {}); return at48(parts);
}
