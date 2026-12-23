import { bearing } from './brir.js';
// What each speaker plays, as amounts of the seven song layers [C, SL, SR, AL, AR, DL, DR].
export const LAYER_NAMES = ['Vocals and centre', 'Left instruments', 'Right instruments', 'Left ambience', 'Right ambience', 'Left drums', 'Right drums'];
export const FEEDS = {
  auto: { name: 'Automatic by position' },
  left: { name: 'Whole left channel', mix: [1, 1, 0, 1, 0, 1, 0] }, right: { name: 'Whole right channel', mix: [1, 0, 1, 0, 1, 0, 1] },
  all: { name: 'Everything', mix: [1.41, .71, .71, .71, .71, .71, .71] },
  vocals: { name: 'Vocals and centre', mix: [1.41, 0, 0, 0, 0, 0, 0] }, drums: { name: 'Drums', mix: [0, 0, 0, 0, 0, 1, 1] },
  sideL: { name: 'Left instruments', mix: [0, 1, 0, 0, 0, 0, 0] }, sideR: { name: 'Right instruments', mix: [0, 0, 1, 0, 0, 0, 0] },
  roomL: { name: 'Left ambience', mix: [0, 0, 0, 1.2, 0, 0, 0] }, roomR: { name: 'Right ambience', mix: [0, 0, 0, 0, 1.2, 0, 0] },
  surL: { name: 'Left surround', mix: [0, .4, 0, 1.2, 0, .3, 0] }, surR: { name: 'Right surround', mix: [0, 0, .4, 0, 1.2, 0, .3] },
  custom: { name: 'My own mix' },
};
// Where each layer would like to come from, how tightly it holds to that spot, and its loudness.
const WANT = [[0, 0, 9, 1.41], [50, 8, 7, 1], [-50, 8, 7, 1], [118, 30, 2.5, 1], [-118, 30, 2.5, 1], [36, 0, 8, 1], [-36, 0, 8, 1]];
const unit = (az, el) => { const a = az * Math.PI / 180, e = el * Math.PI / 180; return [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)]; };

// Works out every speaker's mix. Automatic speakers share each layer by how close they sit to its natural spot,
// so nothing in the song goes missing however the speakers are arranged.
export function resolveFeeds(state) {
  const me = { ...state.listener, yaw: 0 }, auto = state.speakers.filter(s => s.feed === 'auto' && s.type !== 'sub'), out = new Map();
  const dirs = auto.map(s => { const b = bearing(s, me); return unit(b.az, b.el); });
  const mix = auto.map(() => new Array(7).fill(0));
  WANT.forEach(([az, el, k, loud], layer) => {
    const u = unit(az, el), w = dirs.map(d => ((1 + d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / 2) ** k), top = Math.max(...w, 1e-9);
    const c = w.map(v => v / top < .12 ? 0 : v / top), n = Math.sqrt(c.reduce((a, v) => a + v * v, 0)) || 1;
    c.forEach((v, i) => { mix[i][layer] = v / n * loud; });
  });
  auto.forEach((s, i) => out.set(s.id, mix[i]));
  for (const s of state.speakers) if (!out.has(s.id)) out.set(s.id, s.feed === 'custom' ? s.mix : s.feed === 'auto' ? FEEDS.all.mix : FEEDS[s.feed].mix);
  return out;
}
