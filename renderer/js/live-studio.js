// The highest quality for live sound: every half second or so the last eight seconds go through the same AI models as your own songs.
import { convertRate, partsLeft } from './song.js';
const RATE = 48000, WINDOW = 384000, VOICE = 352800, SIZE = 343980, FADE = 4800;      // 384000 samples at 48 kHz are exactly 352800 at 44.1
const AFTER = .3;      // seconds the models get to hear beyond what is used. Without them the end of a piece is separated badly
export class LiveStudio {
  constructor(run) { this.run = run; this.L = new Float32Array(WINDOW); this.R = new Float32Array(WINDOW); this.end = 0; this.done = 0; }
  // All eight layers for the window's samples [a, b).
  async layers(L, R, a, b) {
    const [l, r] = await convertRate([L, R], 147, 160), cut = VOICE - SIZE, tail = x => x.subarray(cut), back = x => { const o = new Float32Array(VOICE); o.set(x, cut); return o; }; let v, d, s;
    if (this.best) { v = (await this.run('vocals', l, r)).parts; const q = [l, r].map((x, c) => tail(x).map((y, i) => y - v[c][cut + i])); d = (await this.run('drums', ...q)).parts.map(back); s = (await this.run('bass', ...q)).parts.map(back); }
    else { const p = (await this.run('base', tail(l), tail(r))).parts.map(back); v = p.slice(0, 2); s = p.slice(2, 4); d = p.slice(4, 6); }
    const mid = (x, k) => x[0].map((y, i) => (y + k * x[1][i]) / 2), [V, E, B, DL, DR] = await convertRate([mid(v, 1), mid(v, -1), mid(s, 1), ...d], 160, 147);
    const { O, A } = await partsLeft(L.map((x, i) => x - V[i] - E[i] - B[i] - DL[i]), R.map((x, i) => x - V[i] + E[i] - B[i] - DR[i]), a, b), pick = x => x.slice(a, b);
    return [pick(V), pick(B), pick(DL), pick(DR), ...O, A[0].map((x, i) => x + E[a + i]), A[1].map((x, i) => x - E[a + i])];
  }
  // took: seconds the models need for one piece. A game or a browser can slow them down, so there is room to spare.
  static plan(best, took) { const hop = Math.ceil(Math.max(.5, took * 1.3) * 100) / 100; return { best, took, hop: Math.round(hop * RATE), delay: Math.round((hop + took * 1.3 + AFTER + FADE / RATE + .15) * RATE) }; }
  // Finds out how fast this PC is, and from that the best models it can keep up with and the shortest safe delay. Returns null if it is too slow.
  async tune(canBest, most = 2) {
    const noise = () => Float32Array.from({ length: WINDOW }, () => (Math.random() - .5) * .1), L = noise(), R = noise();
    for (const best of canBest ? [true, false] : [false]) {
      this.best = best; let took = 0; for (let k = 0; k < 4; k++) { const t = performance.now(); await this.layers(L, R, WINDOW - 60000, WINDOW - 24000); const s = (performance.now() - t) / 1000; if (k > 1) took = Math.max(took, s); else if (k === 1 && s > most * 2) { took = s; break; } }
      if (took <= most) return this.plan = LiveStudio.plan(best, took);
    } return null;
  }
  // The newest sound from the worklet. If the models are still busy, they take a bigger bite next time.
  feed({ end, l, r }) { for (const [w, x] of [[this.L, l], [this.R, r]]) { w.copyWithin(0, x.length); w.set(x, WINDOW - x.length); } this.end = end; if (!this.busy) this.busy = this.work().catch(e => this.failed?.(e)).finally(() => { this.busy = null; }); }
  async work() {
    while (!this.stopped && this.did !== this.end) {
      const end = this.did = this.end, b = WINDOW - Math.round(AFTER * RATE), to = end - WINDOW + b, from = Math.max(0, this.done ? this.done - FADE : 0, to - 6 * RATE), a = from - end + WINDOW; if (to - from < 2 * FADE) return;
      const t = performance.now(), x = await this.layers(this.L.slice(), this.R.slice(), a, b); this.took = Math.max((performance.now() - t) / 1000, (this.took || 0) * .9); if (this.stopped) return; this.done = to; this.give(from, x, FADE);
    }
  }
}
