import { subDesign, subStock, subSize, changedSub } from './sub.js';
// The speakers and their cabinets. Numbers follow published measurements; README lists which.
// hp and lp: where the bass and treble are 3 dB down, in Hz, straight ahead without a room. box: the usual cabinet.
// width: how wide the treble spreads (6 dB down at the edges, side to side), tall: the same up and down, as a share of width.
// mid: the same for the range between bass and treble, [side to side, up and down], in degrees.
// shape: what else its sound has of its own, as [filter, Hz, dB, Q].
// power: how loud it plays next to a floor tower, in dB. Small cones move less air.
export const TYPES = {
  monitor: { power: -6, name: 'Studio monitor', box: 'ported', hp: 56, lp: 20000, width: 110, tall: .8, mid: [140, 115], shape: [], size: [.19, .3, .18], note: '5-inch woofer. Flat, with bass down to about 56 Hz.' },
  monitor8: { power: -1.5, name: 'Large studio monitor', box: 'ported', hp: 37, lp: 20000, width: 100, tall: .8, mid: [125, 105], shape: [], size: [.29, .43, .28], note: '8-inch woofer. Flat, with bass down to about 37 Hz.' },
  nearfield: { power: -7, name: 'Classic nearfield', box: 'sealed', hp: 85, lp: 18000, width: 105, tall: .8, mid: [135, 110], shape: [['peaking', 1700, 4.5, .6], ['highshelf', 9000, -3, 0]], size: [.38, .22, .2], note: 'The old studio standard: a small sealed box, tight and light in the bass, forward in the middle.' },
  book: { power: -5, name: 'Bookshelf', box: 'ported', hp: 60, lp: 20000, width: 100, tall: .8, mid: [140, 115], shape: [['peaking', 110, 1, 1], ['peaking', 3000, -1, .8]], size: [.2, .34, .26], note: '6-inch woofer. Slightly warm, and a little relaxed where voices get sharp.' },
  tower: { power: 0, name: 'Floor tower', box: 'ported', hp: 40, lp: 20000, width: 125, tall: .7, mid: [135, 80], shape: [], size: [.23, 1.08, .34], note: 'Several woofers. Full bass down to about 40 Hz.' },
  sat: { power: -11, name: 'Small satellite', box: 'sealed', hp: 150, lp: 18000, width: 120, tall: 1, mid: [180, 180], shape: [['peaking', 5500, 2, 1]], size: [.12, .18, .13], note: '3-inch driver. Needs a subwoofer: there is little below 150 Hz.' },
  centre: { power: -2.5, name: 'Centre bar', box: 'ported', hp: 60, lp: 20000, width: 100, tall: .9, mid: [65, 130], shape: [], size: [.56, .18, .26], note: 'Two woofers side by side. Voices are clearest close to the middle and dull off to the sides.' },
  ceiling: { power: -6, name: 'Ceiling speaker', box: 'ported', hp: 90, lp: 17500, width: 110, tall: 1, mid: [130, 130], shape: [], size: [.3, .08, .3], note: 'A 6-inch woofer in a small can. Little below 90 Hz.' },
  sub: { power: 0, name: 'Subwoofer', box: 'ported', hp: 22, lp: 100, width: 360, tall: 1, mid: [360, 360], shape: [], size: [.44, .46, .44], note: 'Deep bass only, equally loud all round.' },
  horn: { power: 3, name: 'Stage horn', box: 'ported', hp: 56, lp: 18000, width: 90, tall: .55, mid: [105, 90], shape: [['peaking', 2600, 1.5, .8]], size: [.48, .8, .46], note: '15-inch woofer and a horn. Aims its sound at the crowd, with less spill and less echo.' },
  array: { power: 33, name: 'Line array, 12 boxes', box: 'ported', hp: 45, lp: 19000, width: 110, tall: .36, mid: [110, 45], shape: [['peaking', 3200, 1, .8]], size: [1.35, 4.4, .55], line: 4.4, note: 'Twelve concert boxes hung in a curve, as beside every big stage. They act as one tall source, so the sound hardly fades as you walk away from the stage.' },
  array8: { power: 29, name: 'Line array, 8 boxes', box: 'ported', hp: 52, lp: 19000, width: 110, tall: .4, mid: [110, 55], shape: [['peaking', 3200, 1, .8]], size: [1.1, 2.6, .48], line: 2.6, note: 'A shorter hang for the sides, or for towers halfway down a field.' },
  radio: { power: -14, name: 'Old radio', box: 'open', hp: 130, lp: 5500, width: 150, tall: 1, mid: [170, 170], shape: [['peaking', 190, 2, 1.2], ['peaking', 1800, 4, .8]], size: [.42, .28, .2], note: 'One paper cone in a wooden case with an open back.' },
};
// Boxes in a line add up differently close by: there, sound fades only 3 dB for every doubling of the distance. Where that ends depends on the length of the line and the pitch.
export const carry = (s, r) => { const L = TYPES[s.type]?.line; return L ? [Math.min(3 * L, .3 * L * L), Math.min(6 * L, L * L), Math.min(8 * L, 1.6 * L * L)].map(end => Math.sqrt(Math.min(1, r / end))) : [1, 1, 1]; };
export const powerOf = s => s.type === 'sub' ? subDesign(s).loud : (TYPES[s.type] || TYPES.monitor).power;
// How loud it plays among the others. fit: what evened out a ready-made setup's own mix of big and small speakers, as a receiver does.
export const punchOf = s => powerOf(s) + (s.fit || 0);
const BUTTER = [-5.33, 2.32];      // Q in dB: together a flat start and then 24 dB per octave
// How each cabinet handles the bottom end. deep: how far down it reaches next to a ported box of the same size (1 is the same).
// hp: two bass cut filters, as [times the 3 dB point, Q in dB].
export const BOXES = {
  ported: { name: 'Ported', deep: 1, hp: [[1, BUTTER[0]], [1, BUTTER[1]]], note: 'A tuned port adds deep bass. Below that it drops off fast, and bass notes ring on a little longer.' },
  sealed: { name: 'Sealed', deep: 1.35, hp: [[1, -3.01]], note: 'No opening. Bass starts to fade earlier but much more gently, and stops the quickest: tight and even.' },
  radiator: { name: 'Passive radiator', deep: 1.04, hp: [[.98, BUTTER[0]], [.98, BUTTER[1]]], shape: [['peaking', .52, -10, 3]], note: 'A second cone without a motor does the port’s job. Deep like a port, with an even steeper drop below.' },
  line: { name: 'Transmission line', deep: .92, hp: [[.86, -4.4], [.5, -3.01]], shape: [['peaking', 3.6, -1.5, 1.6]], note: 'A long folded tunnel behind the woofer. Deep bass that fades more gently than a port, with a small dip higher up.' },
  open: { name: 'Open back', deep: 1.6, hp: [[.95, -3.01], [.45, -6]], dipole: true, note: 'No box at all. Plays forwards and backwards but hardly to the sides, so it wakes up the room’s bass much less. Little deep bass.' },
  bandpass: { name: 'Bandpass', deep: 1.15, hp: [[1, BUTTER[0]], [1, BUTTER[1]]], peak: 3, note: 'The woofer is hidden inside and only ports are open. Loud in a narrow range: boomy, one-note bass.' },
};
export const boxesFor = type => ({ sub: ['ported', 'sealed', 'radiator', 'bandpass', 'line'], tower: ['ported', 'sealed', 'radiator', 'line', 'open'], sat: ['sealed', 'ported', 'radiator'], ceiling: ['ported', 'sealed', 'open'], horn: ['ported', 'sealed'], array: ['ported'], array8: ['ported'], radio: ['open', 'sealed', 'ported'] })[type] || ['ported', 'sealed', 'radiator', 'line', 'open'];
// The factory settings of a speaker, with its usual cabinet or another.
export function stock(type, box) { const t = TYPES[type]; box = boxesFor(type).includes(box) ? box : t.box; return { box, hp: Math.max(21, Math.round(t.hp * BOXES[box].deep / BOXES[t.box].deep)), lp: t.lp, width: t.width, ...(type === 'sub' ? subStock(box) : {}) }; }
// Subwoofers as they come from the factory. The app evens out the bass with these, so that what you build yourself stays audible.
export const stockSubs = list => list.map(s => s.type === 'sub' ? { ...s, ...stock('sub') } : s);
export const sizeOf = s => s.type === 'sub' ? subSize(s).size : TYPES[s.type].size;

// Everything that shapes a speaker's tone straight ahead, as eight filters: [type, Hz, Q, dB]. Q for the first four is in dB.
// plain: a perfect speaker instead, which adds nothing. A subwoofer still only plays its own range.
export function responseOf(s, plain = false) {
  const t = TYPES[s.type] || TYPES.monitor, b = BOXES[s.box] || BOXES[t.box], off = ['peaking', 1000, 1, 0], out = [];
  if (s.type === 'sub' && (!plain || changedSub(s))) { const d = subDesign(s); return [...d.main.map(m => m || off), ...[0, 1].map(i => ['lowpass', s.lp, BUTTER[i], 0]), ...Array.from({ length: 4 }, (_, i) => d.shape[i] ? [d.shape[i][0], d.shape[i][1], d.shape[i][2], d.shape[i][3]] : off)]; }
  if (plain) return Array.from({ length: 8 }, (_, i) => s.type === 'sub' && (i === 2 || i === 3) ? ['lowpass', s.lp, BUTTER[i - 2], 0] : off);
  for (const i of [0, 1]) { const h = b.hp[i]; out.push(s.hp <= 20 || !h ? ['highpass', 5, BUTTER[i], 0] : ['highpass', Math.max(5, s.hp * h[0]), h[1], 0]); }
  for (const i of [0, 1]) out.push(['lowpass', s.lp >= 20000 ? 23900 : s.lp, BUTTER[i], 0]);
  const more = [...t.shape.map(([k, f, g, q]) => [k, f, q, g]), ...(b.shape || []).map(([k, f, g, q]) => [k, f * s.hp, q, s.hp <= 20 ? 0 : g]), ...(b.peak ? [['peaking', Math.sqrt(Math.max(20, s.hp) * Math.min(s.lp, 200)), .9, b.peak]] : [])];
  for (let i = 0; i < 4; i++) out.push(more[i] || off); return out;
}
// How loud a speaker is in a direction, in three ranges: [bass, middle, treble]. aim, up and u are unit vectors.
// Bass wraps around the cabinet, so it is as loud behind as in front. How far up that goes depends on how wide the cabinet is.
export function patternOf(s) {
  const t = TYPES[s.type] || TYPES.monitor, dipole = !!(BOXES[s.box] || BOXES[t.box]).dipole, grow = s.width / t.width, wide = v => Math.max(12, Math.min(360, v * (grow > 1 ? grow : 1))) / 2, w = Math.max(12, s.width / 2), th = Math.max(12, s.width * t.tall / 2), mh = wide(t.mid[0]), mv = wide(t.mid[1]);
  return { dipole, low: 115 / Math.min(.6, t.size[0]), high: 3500, at(aim, u) {
    const cos = Math.max(-1, Math.min(1, aim[0] * u[0] + aim[1] * u[1] + aim[2] * u[2])), flat = Math.hypot(aim[0], aim[2]), right = flat > 1e-3 ? [-aim[2] / flat, 0, aim[0] / flat] : [1, 0, 0], up = [right[1] * aim[2] - right[2] * aim[1], right[2] * aim[0] - right[0] * aim[2], right[0] * aim[1] - right[1] * aim[0]];
    const x = u[0] * right[0] + u[1] * right[1] + u[2] * right[2], y = u[0] * up[0] + u[1] * up[1] + u[2] * up[2], side = Math.hypot(x, y) || 1, spread = (a, h, v) => Math.exp(-Math.LN2 * (a * Math.hypot(x / side / h, y / side / v)) ** 2), off = Math.acos(cos) * 180 / Math.PI;
    if (dipole) { const k = Math.min(off, 180 - off); return [cos, cos * (.3 + .7 * spread(k, mh, mv)), cos >= 0 ? .04 + .96 * spread(off, w, th) : -.4 * spread(k, w, th)]; }
    return [.9 + .1 * cos, .2 + .8 * spread(off, mh, mv), .05 + .95 * spread(off, w, th)];
  } };
}
// How much it feeds the room's lasting echo next to an ordinary speaker: [overall, extra treble in dB].
export function spillOf(s) {
  if (s.type === 'sub') return [1, 0]; const q = focus(s); return [Math.sqrt(REACH[1] / q[1]), Math.max(-8, Math.min(6, 10 * Math.log10(REACH[2] / q[2] * q[1] / REACH[1])))];
}
// How much louder a speaker is straight ahead than on average all round, as energy, in the bass, middle and treble. REACH is a studio monitor's.
export const REACH = [1.23, 3.73, 7.5]; const AROUND = Array.from({ length: 600 }, (_, i) => { const z = 1 - 2 * (i + .5) / 600, a = i * 2.399963, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; }), measured = new Map();
export function focus(s) { const k = s.type + s.box + s.width; if (!measured.has(k)) { if (measured.size > 500) measured.clear(); const p = patternOf(s), sum = [0, 0, 0]; for (const u of AROUND) p.at([0, 0, 1], u).forEach((v, i) => { sum[i] += v * v / AROUND.length; }); measured.set(k, sum.map(v => 1 / v)); } return measured.get(k); }
// What versions before 1.6 used. A setup from then that never touched these gets the corrected ones.
const BEFORE = { monitor: [38, 20000, 110], book: [55, 20000, 120], tower: [28, 20000, 100], sat: [110, 20000, 150], centre: [60, 20000, 130], ceiling: [70, 18000, 150], sub: [20, 100, 360], horn: [48, 17000, 60], radio: [220, 5200, 160] };
export function modernise(s) { if (!s || s.box || !Object.hasOwn(BEFORE, s.type)) return s; const n = stock(s.type), out = { ...s, box: n.box }; ['hp', 'lp', 'width'].forEach((k, i) => { if (s[k] === undefined || s[k] === BEFORE[s.type][i]) out[k] = n[k]; }); return out; }
