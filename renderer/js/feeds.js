import { bearing } from './brir.js'; import { CHANNELS } from './game.js';
// What each speaker plays, as amounts of the eight song layers [V, B, DL, DR, OL, OR, AL, AR].
export const LAYER_NAMES = ['Vocals', 'Bass', 'Left drums', 'Right drums', 'Left instruments', 'Right instruments', 'Left ambience', 'Right ambience'];
export const FEEDS = {
  auto: { name: 'Its own share' },
  vocals: { name: 'Vocals', mix: [1.41, 0, 0, 0, 0, 0, 0, 0] }, drums: { name: 'Drums', mix: [0, 0, 1, 1, 0, 0, 0, 0] }, bass: { name: 'Bass', mix: [0, 1.41, 0, 0, 0, 0, 0, 0] },
  inst: { name: 'All instruments', mix: [0, 0, 0, 0, 1, 1, .7, .7] }, sideL: { name: 'Left instruments', mix: [0, 0, 0, 0, 1, 0, 0, 0] }, sideR: { name: 'Right instruments', mix: [0, 0, 0, 0, 0, 1, 0, 0] },
  roomL: { name: 'Left ambience', mix: [0, 0, 0, 0, 0, 0, 1.5, 0] }, roomR: { name: 'Right ambience', mix: [0, 0, 0, 0, 0, 0, 0, 1.5] },
  surL: { name: 'Left surround', mix: [0, 0, 0, 0, .8, 0, 1.4, 0] }, surR: { name: 'Right surround', mix: [0, 0, 0, 0, 0, .8, 0, 1.4] },
  left: { name: 'Whole left channel', mix: [1, 1, 1, 0, 1, 0, 1, 0] }, right: { name: 'Whole right channel', mix: [1, 1, 0, 1, 0, 1, 0, 1] },
  all: { name: 'Everything', mix: [1.41, 1.41, .71, .71, .71, .71, .71, .71] },
  ...Object.fromEntries(CHANNELS.map((name, i) => ['ch' + i, { name, game: true, mix: CHANNELS.map((_, k) => +(k === i)) }])), chAll: { name: 'Every channel', game: true, mix: [.71, .71, .71, .5, .71, .71, .71, .71] },
  custom: { name: 'My own mix' },
};
// With 7.1 from a game, the eight amounts are the game's own channels instead of parts of a song.
export const namesOf = state => state.channels ? CHANNELS : LAYER_NAMES;
export const feedsOf = state => Object.entries(FEEDS).filter(([k, f]) => k === 'auto' || k === 'custom' || !!f.game === !!state.channels);
// Where each layer likes to sit: [directions as [azimuth, height]..., focus, loudness].
const WANT = [[[[0, 0]], 12, 1.41], [[[30, 0], [-30, 0]], 8, 1.41], [[[33, 0]], 12, 1], [[[-33, 0]], 12, 1], [[[84, 5]], 7, 1.05], [[[-84, 5]], 7, 1.05], [[[138, 30]], 3, 1.5], [[[-138, 30]], 3, 1.5]];
const WANT_GAME = [30, -30, 0, null, 142, -142, 95, -95].map(a => [a === null ? [[30, 0], [-30, 0]] : [[a, 0]], 12, 1]);
const unit = (az, el) => { const a = az * Math.PI / 180, e = el * Math.PI / 180; return [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)]; };

// With one or two speakers there is nothing to surround you with. They play the plain left and right of the recording, as any pair does.
const mains = state => state.speakers.filter(s => s.type !== 'sub'), DOWN = [[1, 0, .71, .2, .71, 0, .71, 0], [0, 1, .71, .2, 0, .71, 0, .71]];
export const few = state => mains(state).length < 3;
function dealStereo(state) {
  const me = { ...state.listener, yaw: 0 }, list = mains(state).filter(s => s.feed === 'auto'); if (!list.length || list.length < mains(state).length) return false;
  const pair = state.channels ? DOWN : [FEEDS.left.mix, FEEDS.right.mix], side = s => Math.sin(bearing(s, me).az * Math.PI / 180); if (list.length === 1) list[0].mix = pair[0].map((v, i) => +((v + pair[1][i]) / 1.41).toFixed(3)); else { const [l, r] = list.sort((a, b) => side(b) - side(a)); l.mix = [...pair[0]]; r.mix = [...pair[1]]; }
  for (const s of state.speakers) if (s.feed === 'auto' && s.type === 'sub') s.mix = [...FEEDS[state.channels ? 'ch3' : 'all'].mix]; return true;
}

// Deals the song out between the speakers. Each part goes to the speaker nearest its natural spot, and is shared only
// when two are about equally close. This runs when a layout is set up, never while a speaker is being moved: a part
// has to travel with its speaker, or moving it would hardly be heard.
export function dealParts(state, only) {
  if (few(state) && !only && dealStereo(state)) return state;
  const me = { ...state.listener, yaw: 0 }, auto = state.speakers.filter(s => s.feed === 'auto' && s.type !== 'sub'), front = auto.every(s => Math.cos(bearing(s, me).az * Math.PI / 180) > .25), dirs = auto.map(s => { const b = bearing(s, me); return unit(b.az, b.el); }), mix = auto.map(() => new Array(8).fill(0));
  const subs = state.speakers.some(s => s.type === 'sub'); (state.channels ? WANT_GAME : WANT).forEach(([spots, focus, loud], layer) => {
    if (state.channels && layer === 3 && subs) return;
    const w = dirs.map(d => Math.max(...spots.map(p => { const u = unit(...p); return ((1 + d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / 2) ** focus; }))), top = Math.max(...w, 1e-9), c = w.map(v => v / top < .6 ? 0 : v / top), n = Math.sqrt(c.reduce((a, v) => a + v * v, 0)) || 1;
    c.forEach((v, i) => { mix[i][layer] = +(v / n * (front ? Math.min(loud, 1.41) * (layer > 5 && !state.channels ? .75 : 1) : loud)).toFixed(3); });
  });
  auto.forEach((s, i) => { if (!only || s.id === only) s.mix = mix[i]; });
  for (const s of state.speakers) if (s.feed === 'auto' && s.type === 'sub') s.mix = [...FEEDS[state.channels ? 'ch3' : 'all'].mix];
  return state;
}
export const partsOf = s => s.feed === 'custom' || s.feed === 'auto' ? s.mix : FEEDS[s.feed].mix;
// Parts of the song that no speaker is playing any more.
export const missingParts = state => namesOf(state).filter((_, i) => !state.speakers.some(s => (s.type !== 'sub' || (state.channels && i === 3)) && partsOf(s)[i] > .05));
