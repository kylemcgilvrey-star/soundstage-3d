// Furniture, doors and windows: what each looks like as simple solid parts, what those parts are made of, and what they do to
// sound on its way through the room. The 3D view and the acoustics are built from the same parts, so what you see is what you hear.
// Sizes are in metres. Each part is a box: [x, y, z, width, height, depth, material, look], from the middle of the floor under it.

// How much each material soaks up in the bass, the mids and the treble, and how much of what is left bounces off as from a mirror.
export const STUFF = {
  fabric: { a: [.28, .6, .7], shine: .5 }, leather: { a: [.25, .3, .2], shine: .7 }, wood: { a: [.15, .1, .09], shine: .95 }, glass: { a: [.2, .06, .03], shine: 1 }, metal: { a: [.05, .04, .04], shine: 1 },
  books: { a: [.2, .35, .45], shine: .3 }, mattress: { a: [.35, .75, .85], shine: .4 }, leaves: { a: [.03, .15, .35], shine: .1 }, carpet: { a: [.08, .35, .65], shine: 1 }, foam: { a: [.3, .9, .97], shine: 1 }, curtain: { a: [.12, .5, .65], shine: 1 },
  plaster: { a: [.12, .06, .05], shine: 1 }, stone: { a: [.02, .03, .04], shine: 1 }, canvas: { a: [.1, .12, .1], shine: .9 }, open: { a: [1, 1, 1], shine: 0 }, trap: { a: [.85, .95, .95], shine: .5 }, people: { a: [.25, .65, .8], shine: .3 }, stands: { a: [.2, .55, .65], shine: .4 },
};
const legs = (w, h, d, t = .05, m = 'wood') => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => [x * (w / 2 - t), 0, z * (d / 2 - t), t, h, t, m, 'leg']);
const sofa = (w, h, d, m) => { const arm = .2, back = .24, seat = h * .5; return [[0, .08, .04, w, seat - .08, d - .08, m, 'soft'], [0, seat * .8, -(d - back) / 2, w, h - seat * .8, back, m, 'soft'], ...[-1, 1].map(s => [s * (w - arm) / 2, .08, .02, arm, seat + .1, d - .06, m, 'soft'])]; };
// front: the side that faces the room is +z before turning. wall: hangs on the nearest wall, with y as the height of its lower edge.
export const ITEMS = {
  couch: { name: 'Couch', group: 'Seats', size: [2.1, .85, .92], stuff: 'fabric', choose: ['fabric', 'leather'], color: '#a8483f', seat: true, parts: (w, h, d, m) => sofa(w, h, d, m) },
  sectional: { name: 'L-shaped couch', group: 'Seats', size: [2.7, .85, 2.1], stuff: 'fabric', choose: ['fabric', 'leather'], color: '#7d5a4f', seat: true, parts: (w, h, d, m) => { const D = .95, B = .24, s = h * .5; return [[0, .08, -(d - D) / 2, w, s - .08, D, m, 'soft'], [(w - D) / 2, .08, D / 2, D, s - .08, d - D, m, 'soft'], [0, s * .8, -(d - B) / 2, w, h - s * .8, B, m, 'soft'], [(w - B) / 2, s * .8, B / 2, B, h - s * .8, d - B, m, 'soft'], [-(w - .2) / 2, .08, -(d - D) / 2 + .02, .2, s + .1, D - .04, m, 'soft']]; } },
  armchair: { name: 'Armchair', group: 'Seats', size: [.9, .95, .9], stuff: 'fabric', choose: ['fabric', 'leather'], color: '#d08a3e', seat: true, parts: (w, h, d, m) => sofa(w, h, d, m) },
  recliner: { name: 'Tall recliner', group: 'Seats', size: [.95, 1.15, .98], stuff: 'leather', choose: ['fabric', 'leather'], color: '#4b3634', seat: true, parts: (w, h, d, m) => sofa(w, h, d, m) },
  gaming: { name: 'Gaming chair', group: 'Seats', size: [.66, 1.3, .66], stuff: 'leather', choose: ['fabric', 'leather'], color: '#2d2a35', seat: true, parts: (w, h, d, m) => [[0, .42, .03, w * .8, .12, d * .8, m, 'soft'], [0, .5, -d * .38, w * .78, h - .5, .13, m, 'soft'], [0, .06, 0, .08, .38, .08, 'metal', 'leg'], [0, 0, 0, w * .9, .06, .08, 'metal', 'leg'], [0, 0, 0, .08, .06, d * .9, 'metal', 'leg']] },
  bed: { name: 'Bed', group: 'Seats', size: [1.6, 1.05, 2.1], stuff: 'mattress', color: '#8fa7b8', seat: true, parts: (w, h, d) => [[0, .1, .04, w, .22, d - .08, 'wood', 'wood'], [0, .32, .04, w * .97, .26, d - .12, 'mattress', 'soft'], [0, 0, -(d - .07) / 2, w, h, .07, 'wood', 'wood'], ...[-1, 1].map(s => [s * w * .23, .58, -d / 2 + .3, w * .4, .13, .4, 'mattress', 'pillow'])] },
  coffee: { name: 'Coffee table', group: 'Tables', size: [1.15, .42, .6], stuff: 'wood', choose: ['wood', 'glass', 'stone'], color: '#8a5637', parts: (w, h, d, m) => [[0, h - .04, 0, w, .04, d, m, 'top'], ...legs(w, h - .04, d)] },
  desk: { name: 'Desk', group: 'Tables', size: [1.5, .74, .72], stuff: 'wood', choose: ['wood', 'glass'], color: '#6e4630', parts: (w, h, d, m) => [[0, h - .035, 0, w, .035, d, m, 'top'], ...legs(w, h - .035, d, .05, 'metal'), [0, h, -d * .22, .24, .02, .18, 'metal', 'leg'], [0, h + .02, -d * .26, .05, .12, .04, 'metal', 'leg'], [0, h + .1, -d * .24, .7, .4, .035, 'glass', 'screen']] },
  dining: { name: 'Dining table', group: 'Tables', size: [1.8, .75, .95], stuff: 'wood', choose: ['wood', 'glass', 'stone'], color: '#7a4a2e', parts: (w, h, d, m) => [[0, h - .045, 0, w, .045, d, m, 'top'], ...legs(w, h - .045, d, .08)] },
  tvstand: { name: 'TV on a stand', group: 'Storage and TV', size: [1.6, 1.3, .42], stuff: 'wood', color: '#5a3626', parts: (w, h, d) => { const s = Math.min(.5, h * .42), tw = w * .9; return [[0, .06, 0, w, s - .06, d, 'wood', 'wood'], [0, s, 0, .5, .05, .2, 'metal', 'leg'], [0, s + .05, 0, tw, h - s - .05, .05, 'glass', 'screen']]; } },
  bookshelf: { name: 'Bookshelf', group: 'Storage and TV', size: [1, 2, .32], stuff: 'books', color: '#7d4a2d', parts: (w, h, d) => [[0, 0, 0, w, h, d, 'books', 'books']] },
  cabinet: { name: 'Cabinet or wardrobe', group: 'Storage and TV', size: [1.2, 1.9, .6], stuff: 'wood', color: '#94674a', parts: (w, h, d) => [[0, 0, 0, w, h, d, 'wood', 'doors']] },
  plant: { name: 'Plant', group: 'Extras', size: [.6, 1.4, .6], stuff: 'leaves', color: '#4f8a4a', thin: .35, parts: (w, h, d) => [[0, 0, 0, w * .5, h * .22, d * .5, 'stone', 'pot'], [0, h * .3, 0, w, h * .7, d, 'leaves', 'leaves']] },
  rug: { name: 'Rug', group: 'Extras', size: [2.4, .015, 1.7], stuff: 'carpet', color: '#c9a06a', flat: true, parts: (w, h, d) => [[0, 0, 0, w, .015, d, 'carpet', 'rug']] },
  block: { name: 'Wall section or pillar', group: 'Extras', size: [1.2, 2.6, .2], stuff: 'plaster', choose: ['plaster', 'wood', 'stone', 'glass'], color: '#c98f7e', parts: (w, h, d, m) => [[0, 0, 0, w, h, d, m, 'plain']] },
  window: { name: 'Window', group: 'On the wall', size: [1.4, 1.2, .06], y: .95, wall: true, stuff: 'glass', color: '#f0e4da', parts: (w, h, d) => [[0, 0, 0, w, h, d, 'glass', 'window']] },
  curtains: { name: 'Curtains', group: 'On the wall', size: [2, 2.3, .12], y: .05, wall: true, stuff: 'curtain', color: '#8c3a45', parts: (w, h, d) => [[0, 0, 0, w, h, d, 'curtain', 'folds']] },
  door: { name: 'Door', group: 'On the wall', size: [.85, 2.05, .05], y: 0, wall: true, stuff: 'wood', color: '#b98f6d', parts: (w, h, d) => [[0, 0, 0, w, h, d, 'wood', 'door']] },
  doorway: { name: 'Open doorway', group: 'On the wall', size: [.9, 2.05, .03], y: 0, wall: true, stuff: 'open', color: '#1a0c0f', parts: (w, h, d) => [[0, 0, 0, w, h, d, 'open', 'hole']] },
  panel: { name: 'Acoustic panel', group: 'On the wall', size: [.6, 1.2, .08], y: .7, wall: true, stuff: 'foam', color: '#6b7fa8', parts: (w, h, d) => [[0, 0, 0, w, h, d, 'foam', 'soft']] },
  picture: { name: 'Picture', group: 'On the wall', size: [.9, .6, .03], y: 1.3, wall: true, stuff: 'canvas', choose: ['canvas', 'glass'], color: '#d8b45e', parts: (w, h, d, m) => [[0, 0, 0, w, h, d, m, 'picture']] },
  walltv: { name: 'TV on the wall', group: 'On the wall', size: [1.45, .83, .06], y: .95, wall: true, stuff: 'glass', color: '#16181c', parts: (w, h, d) => [[0, 0, 0, w, h, d, 'glass', 'screen']] },
  trap: { name: 'Bass trap', group: 'Extras', size: [.45, 1.8, .45], stuff: 'trap', color: '#5e5a78', parts: (w, h, d) => [[0, 0, 0, w, h, d, 'trap', 'soft']] },
  chair: { name: 'Plain chair', group: 'Seats', size: [.5, .9, .52], stuff: 'wood', choose: ['wood', 'fabric'], color: '#9a6a45', seat: true, parts: (w, h, d, m) => [[0, h * .48, 0, w, .05, d, m, 'top'], [0, h * .5, -d / 2 + .02, w, h * .5, .04, m, 'top'], ...legs(w, h * .48, d, .03)] },
  // Things for a concert. `walk`: you can go up on it.
  stage: { name: 'Stage', group: 'Concert', size: [20, 1.5, 12], stuff: 'wood', color: '#3a3336', walk: true, parts: (w, h, d) => [[0, 0, 0, w, h, d, 'wood', 'deck']] },
  roof: { name: 'Stage roof with lights', group: 'Concert', size: [22, 13, 13], stuff: 'wood', color: '#8a8d94', bare: true, parts: (w, h, d) => [...[-1, 1].flatMap(x => [-1, 1].map(z => [x * (w / 2 - .4), 0, z * (d / 2 - .4), .8, h, .8, 'metal', 'truss'])), ...[-1, 0, 1].map(z => [0, h - .8, z * (d / 2 - .4), w, .8, .8, 'metal', 'truss']), ...[-1, 1].map(x => [x * (w / 2 - .4), h - .8, 0, .8, .8, d, 'metal', 'truss'])] },
  tower: { name: 'Speaker tower', group: 'Concert', size: [2.4, 14, 2.4], stuff: 'wood', color: '#8a8d94', bare: true, parts: (w, h, d) => [...[-1, 1].flatMap(x => [-1, 1].map(z => [x * (w / 2 - .2), 0, z * (d / 2 - .2), .4, h, .4, 'metal', 'truss'])), [0, h, 0, w, .4, d, 'metal', 'truss']] },
  wall: { name: 'Big video screen', group: 'Concert', size: [9, 5, .3], y: 2.2, stuff: 'glass', color: '#7cd0ff', parts: (w, h, d) => [[0, 2.2, 0, w, h, d, 'glass', 'led'], [-w * .45, 0, 0, .2, 2.2, .2, 'metal', 'leg'], [w * .45, 0, 0, .2, 2.2, .2, 'metal', 'leg']] },
  crowd: { name: 'Crowd', group: 'Concert', size: [9, 1.5, 8], stuff: 'people', color: '#b06a5a', thin: .7, parts: (w, h, d) => [[0, 0, 0, w, h, d, 'people', 'people']] },
  stands: { name: 'Seating stand', group: 'Concert', size: [24, 6, 10], stuff: 'stands', color: '#6d3340', seat: true, walk: true, parts: (w, h, d) => { const n = stepsOf(d); return Array.from({ length: n }, (_, k) => [0, 0, d / 2 - (k + .5) * d / n, w, h * (k + 1) / n, d / n, 'stands', 'row']); } },
  mixer: { name: 'Mixing desk', group: 'Concert', size: [4, 1.1, 1.6], stuff: 'wood', color: '#2f3138', parts: (w, h, d) => [[0, 0, d * .1, w, h - .15, d * .6, 'wood', 'plain'], [0, h - .15, 0, w, .15, d * .8, 'metal', 'console']] },
  fence: { name: 'Crowd barrier', group: 'Concert', size: [20, 1.1, .5], stuff: 'wood', color: '#9a9da5', bare: true, parts: (w, h, d) => [[0, 0, 0, w, h, .06, 'metal', 'fence']] },
  band: { name: 'Band equipment', group: 'Concert', size: [10, 1.8, 4], y: 0, stuff: 'wood', color: '#c0392b', high: true, bare: true, parts: (w, h, d) => [[0, 0, 0, w, h, d, 'wood', 'band']] },
};
export const stepsOf = d => Math.max(2, Math.round(d / .95));
// How high the ground is where someone stands: on a stage or a stand it is higher.
export function groundAt(room, x, z) { let y = 0; for (const it of room.items || []) if (ITEMS[it.type].walk) { const a = it.yaw * Math.PI / 180, u = (x - it.x) * Math.cos(a) - (z - it.z) * Math.sin(a), v = (x - it.x) * Math.sin(a) + (z - it.z) * Math.cos(a); for (const [px, py, pz, w, h, d] of partsOfItem(it)) if (Math.abs(u - px) <= w / 2 && Math.abs(v - pz) <= d / 2) y = Math.max(y, it.y + py + h); } return y; }
export const GROUPS = ['Seats', 'Tables', 'Storage and TV', 'On the wall', 'Extras', 'Concert'];
let n = 0; export const item = (type, x, z, yaw = 0, o = {}) => { const t = ITEMS[type]; return { id: 'f' + Date.now().toString(36) + (n++).toString(36), type, name: t.name, x, z, yaw, y: t.y || 0, w: t.size[0], h: t.size[1], d: t.size[2], stuff: t.stuff, color: t.color, ...o }; };

const WALLS = { front: [0, 'z', -1], back: [180, 'z', 1], left: [90, 'x', -1], right: [-90, 'x', 1] };
// Keeps a piece inside the room. Things that hang on a wall go to the nearest one, facing in.
export function settle(it, room) {
  const t = ITEMS[it.type], { w: W, d: D, h: H } = room, c = (v, a) => Math.min(Math.max(0, a), Math.max(Math.min(0, -a), v)), r3 = v => +v.toFixed(3); it.h = Math.min(it.h, H - (t.wall ? .02 : 0));
  if (t.wall) {
    const gap = { front: it.z + D / 2, back: D / 2 - it.z, left: it.x + W / 2, right: W / 2 - it.x }, side = Object.keys(gap).reduce((a, b) => gap[b] < gap[a] - 1e-6 ? b : a), long = side === 'front' || side === 'back'; it.wall = side; it.yaw = WALLS[side][0]; it.w = Math.min(it.w, (long ? W : D) - .02);
    if (long) { it.x = r3(c(it.x, (W - it.w) / 2)); it.z = r3(WALLS[side][2] * (D - it.d) / 2); } else { it.z = r3(c(it.z, (D - it.w) / 2)); it.x = r3(WALLS[side][2] * (W - it.d) / 2); } it.y = r3(Math.min(H - it.h, Math.max(0, it.y)));
  } else { const a = it.yaw * Math.PI / 180, s = Math.abs(Math.sin(a)), k = Math.abs(Math.cos(a)); it.x = r3(c(it.x, W / 2 - (it.w * k + it.d * s) / 2)); it.z = r3(c(it.z, D / 2 - (it.w * s + it.d * k) / 2)); it.y = t.high ? groundAt({ items: (room.items || []).filter(i => i !== it && i.type === 'stage') }, it.x, it.z) : 0; } return it;
}
export const partsOfItem = it => ITEMS[it.type].parts(it.w, it.h, it.d, it.stuff);

// ---------- the acoustics
// Every solid part, ready for testing against sound paths. Kept until the furniture changes.
let kept = [null, null]; export function solids(room) {
  if (!room.items?.length) return NONE; const key = JSON.stringify([room.items, room.w, room.d, room.h]); if (kept[0] === key) return kept[1]; const boxes = [], patches = [];
  for (const it of room.items) {
    const t = ITEMS[it.type]; if (t.bare) continue; const a = it.yaw * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    if (t.wall) { patches.push({ side: it.wall, at: it.wall === 'front' || it.wall === 'back' ? it.x : it.z, w: it.w, y0: it.y, y1: it.y + it.h, s: STUFF[it.stuff], it }); continue; } if (t.flat) { patches.push({ side: 'floor', x: it.x, z: it.z, cos, sin, w: it.w, d: it.d, s: STUFF[it.stuff], it }); continue; }
    for (const [x, y, z, w, h, d, m, look] of partsOfItem(it)) { if (look === 'leg') continue; const wx = it.x + x * cos + z * sin, wz = it.z - x * sin + z * cos, hw = w / 2, hd = d / 2, ex = Math.abs(cos) * hw + Math.abs(sin) * hd, ez = Math.abs(sin) * hw + Math.abs(cos) * hd;
      // Sound can't slip round a side that stands against a wall, the floor or the ceiling.
      const shut = { top: y + h > room.h - .03, under: y < .15 }, near = (px, pz) => Math.abs(px) > room.w / 2 - .04 || Math.abs(pz) > room.d / 2 - .04; boxes.push({ x: wx, z: wz, cos, sin, hw, hd, y0: y, y1: y + h, s: STUFF[m], it, row: look === 'row' ? w * (d + h * .3) : 0, thin: m === 'leaves' ? t.thin : 1, shut: [near(wx - cos * hw, wz + sin * hw), near(wx + cos * hw, wz - sin * hw), shut.under, shut.top, near(wx - sin * hd, wz - cos * hd), near(wx + sin * hd, wz + cos * hd)], r: Math.hypot(ex, ez) }); }
  } kept = [key, { boxes, patches }]; return kept[1];
}
const NONE = { boxes: [], patches: [] };
const local = (b, p) => { const x = p.x - b.x, z = p.z - b.z; return [x * b.cos - z * b.sin, p.y, x * b.sin + z * b.cos]; };
// Where a straight line passes through a box: the start and end as shares of the line, or nothing.
function through(b, p, q) {
  let t0 = 0, t1 = 1; const lo = [-b.hw, b.y0, -b.hd], hi = [b.hw, b.y1, b.hd]; for (let k = 0; k < 3; k++) { const d = q[k] - p[k]; if (Math.abs(d) < 1e-9) { if (p[k] <= lo[k] || p[k] >= hi[k]) return null; continue; } let a = (lo[k] - p[k]) / d, c = (hi[k] - p[k]) / d; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 >= t1 - 1e-6) return null; } return [t0, t1];
}
const inside = (b, p) => Math.abs(p[0]) < b.hw - 1e-3 && Math.abs(p[2]) < b.hd - 1e-3 && p[1] > b.y0 + 1e-3 && p[1] < b.y1 - 1e-3;
// How much further the sound has to go to get round a box, for each way over, under or past it.
function detours(b, p, q, [t0, t1]) {
  const at = t => p.map((v, k) => v + (q[k] - v) * t), a = at(t0), c = at(t1), d = (m, n) => Math.hypot(m[0] - n[0], m[1] - n[1], m[2] - n[2]), straight = d(p, q), sides = [[0, -b.hw], [0, b.hw], [1, b.y0], [1, b.y1], [2, -b.hd], [2, b.hd]], ways = [];
  sides.forEach(([k, v], i) => { const other = sides[i ^ 1][1]; if (b.shut[i] || Math.abs(a[k] - other) < 1e-6 || Math.abs(c[k] - other) < 1e-6) return;      // going in one side and out the opposite one, those two are no way round
    const e = [...a], f = [...c]; e[k] = f[k] = v; ways.push(d(p, e) + d(e, f) + d(f, q) - straight); }); return ways;
}
// Sound bends round things, low notes far more easily than high ones (Maekawa's rule). Returns the share that gets by, [low, high].
export function blocked(boxes, p, q, skip) {
  let lo = 1, hi = 1; const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, half = Math.hypot(p.x - q.x, p.z - q.z) / 2; for (const b of boxes) {
    if (b === skip || Math.hypot(b.x - mx, b.z - mz) > b.r + half) continue; const u = local(b, p), v = local(b, q); if (inside(b, u) || inside(b, v)) continue; const t = through(b, u, v); if (!t) continue; const ways = detours(b, u, v, t), loss = f => Math.min(1, Math.max(.04, Math.sqrt(ways.reduce((a, far) => a + 1 / (1 + 40 * far * f / 343), 0))));
    lo *= 1 - b.thin * (1 - loss(220)); hi *= 1 - b.thin * (1 - loss(3500)); } return [lo, hi];
}
// Where a ray first meets a box, if that is nearer than `most`, and which way that side faces.
export function hitBox(b, p, v, most) {
  const x = p[0] - b.x, z = p[2] - b.z, vx = v[0] * b.cos - v[2] * b.sin, vz = v[0] * b.sin + v[2] * b.cos, P = [x * b.cos - z * b.sin, p[1], x * b.sin + z * b.cos], V = [vx, v[1], vz]; if (x * v[0] + z * v[2] > b.r) return null;
  let t0 = 1e-4, t1 = most, k = -1; for (let i = 0; i < 3; i++) { const lo = i === 0 ? -b.hw : i === 1 ? b.y0 : -b.hd, hi = i === 0 ? b.hw : i === 1 ? b.y1 : b.hd; if (Math.abs(V[i]) < 1e-9) { if (P[i] <= lo || P[i] >= hi) return null; continue; } const a = ((V[i] > 0 ? lo : hi) - P[i]) / V[i], c = ((V[i] > 0 ? hi : lo) - P[i]) / V[i]; if (a > t0) { t0 = a; k = i; } if (c < t1) t1 = c; if (t0 >= t1) return null; }
  if (k < 0) return null; const s = V[k] > 0 ? -1 : 1; return { t: t0, normal: k === 1 ? [0, s, 0] : k === 0 ? [s * b.cos, 0, -s * b.sin] : [s * b.sin, 0, s * b.cos] };
}
// What a wall is made of at the exact spot the sound hits it: a window, a rug, a curtain, or the wall itself.
export function materialAt(patches, side, p, base) { let hit = base; for (const c of patches) if (c.side === side) { if (side === 'floor') { const x = p.x - c.x, z = p.z - c.z; if (Math.abs(x * c.cos - z * c.sin) < c.w / 2 && Math.abs(x * c.sin + z * c.cos) < c.d / 2) hit = c.s.a; } else if (Math.abs((side === 'front' || side === 'back' ? p.x : p.z) - c.at) < c.w / 2 && p.y > c.y0 && p.y < c.y1) hit = c.s.a; } return hit; }
// Follows an echo back from the ear to the speaker, wall by wall, and returns every corner of its route.
export function route(room, me, image) {
  const lim = { x: [-room.w / 2, room.w / 2, 'left', 'right'], y: [0, room.h, 'floor', 'ceiling'], z: [-room.d / 2, room.d / 2, 'front', 'back'] }; let p = { x: me.x, y: me.y, z: me.z }, v = { x: image.x - me.x, y: image.y - me.y, z: image.z - me.z }, left = 1; const pts = [{ ...p }], sides = [];
  for (let i = 0; i < image.hits.length; i++) { let best = 9, k = null; for (const c of 'xyz') if (Math.abs(v[c]) > 1e-9) { const t = (lim[c][v[c] > 0 ? 1 : 0] - p[c]) / v[c]; if (t < best) { best = t; k = c; } } if (!k || best > left) break; best = Math.max(0, best); p = { x: p.x + v.x * best, y: p.y + v.y * best, z: p.z + v.z * best }; sides.push(lim[k][v[k] > 0 ? 3 : 2]); p[k] = lim[k][v[k] > 0 ? 1 : 0]; pts.push({ ...p }); left -= best; v[k] = -v[k]; }
  pts.push({ x: p.x + v.x * left, y: p.y + v.y * left, z: p.z + v.z * left }); return { pts, sides };
}
// Single bounces off furniture: a table top, the side of a cabinet, a screen. Small faces only turn back the higher notes.
export function bounces(boxes, me, pos) {
  const out = []; for (const b of boxes) {
    if (b.s.shine < .15) continue; const L = local(b, me), S = local(b, pos), faces = [[0, -b.hw, -1], [0, b.hw, 1], [1, b.y0, -1], [1, b.y1, 1], [2, -b.hd, -1], [2, b.hd, 1]], lo = [-b.hw, b.y0, -b.hd], hi = [b.hw, b.y1, b.hd];
    faces.forEach(([k, v, dir], i) => { if (b.shut[i] || (i === 2 && b.y0 < .2)) return; const a = (L[k] - v) * dir, c = (S[k] - v) * dir; if (a <= .01 || c <= .01) return; const t = a / (a + c), h = L.map((m, j) => m + (S[j] - m) * t); h[k] = v; for (let j = 0; j < 3; j++) if (j !== k && (h[j] < lo[j] || h[j] > hi[j])) return;
      const im = [...S]; im[k] = 2 * v - S[k]; const back = q => ({ x: b.x + q[0] * b.cos + q[2] * b.sin, y: q[1], z: b.z - q[0] * b.sin + q[2] * b.cos }), r1 = Math.hypot(...L.map((m, j) => m - h[j])), r2 = Math.hypot(...S.map((m, j) => m - h[j])), dims = [2 * b.hw, b.y1 - b.y0, 2 * b.hd], area = dims.filter((_, j) => j !== k).reduce((x, y) => x * y), cos = a / Math.max(.01, r1), full = f => Math.min(1, area * cos * (r1 + r2) * f / (686 * r1 * r2));
      const s = Math.sqrt(b.s.shine); out.push({ image: back(im), hit: back(h), box: b, lo: full(300) * s * Math.sqrt(1 - (b.s.a[0] + b.s.a[1]) / 2), hi: full(3500) * s * Math.sqrt(1 - (b.s.a[1] + b.s.a[2]) / 2) }); });
  } return out;
}
// Extra sound soaked up by everything in the room, in the bass, mids and treble (square metres), less the wall it covers.
export function soaked(room, wallOf) {
  const { boxes, patches } = solids(room), A = [0, 0, 0]; for (const b of boxes) { const w = 2 * b.hw, d = 2 * b.hd, h = b.y1 - b.y0, s = b.shut, area = h * d * (!s[0] + !s[1]) + w * d * (!s[2] + !s[3]) + w * h * (!s[4] + !s[5]), real = b.row || area; for (let k = 0; k < 3; k++) A[k] += real * b.s.a[k] * (b.thin < 1 ? .7 : 1); }
  for (const p of patches) { const area = p.side === 'floor' ? p.w * p.d : p.w * (p.y1 - p.y0), base = wallOf(p.side); for (let k = 0; k < 3; k++) A[k] += area * (p.s.a[k] - base[k]); } return A;
}
// Where the ears are when someone sits down on a piece of furniture.
export function seatOn(it, spot = 0, row = 0) { if (it.type === 'stands') { const n = stepsOf(it.d), k = Math.min(n - 1, Math.max(0, row)), a = it.yaw * Math.PI / 180, x = spot * (it.w / 2 - .5), z = it.d / 2 - (k + .5) * it.d / n; return { x: +(it.x + x * Math.cos(a) + z * Math.sin(a)).toFixed(3), y: +(it.h * (k + 1) / n + 1.2).toFixed(2), z: +(it.z - x * Math.sin(a) + z * Math.cos(a)).toFixed(3), yaw: ((it.yaw + 180 + 540) % 360) - 180 }; } const a = it.yaw * Math.PI / 180, bed = it.type === 'bed', x = it.type === 'sectional' ? -it.w * .12 : spot * it.w / 3, z = bed ? -it.d / 2 + .45 : it.type === 'gaming' ? -.02 : it.type === 'sectional' ? -it.d / 2 + .5 : -it.d / 2 + .46; return { x: +(it.x + x * Math.cos(a) + z * Math.sin(a)).toFixed(3), y: +((bed ? .6 : it.type === 'gaming' ? .54 : it.h * .5) + .72).toFixed(2), z: +(it.z - x * Math.sin(a) + z * Math.cos(a)).toFixed(3), yaw: ((it.yaw + 180 + 540) % 360) - 180 }; }
