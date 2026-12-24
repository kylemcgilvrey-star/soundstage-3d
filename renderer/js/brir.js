import { FFT } from './dsp.js'; import { patternOf, REACH, carry } from './speakers.js'; import { solids, blocked, materialAt, route, bounces, soaked } from './furniture.js'; import { rays, AROUND, SLICE, SLICES, FROM, TO } from './rays.js';
// The room model: works out what each ear hears from a speaker at a given spot.
export const SPEED = 343, RATE = 48000, IR_LEN = 4608, REF = 2, LAW = 1.25;     // REF: distance in metres at which a speaker is at 0 dB. LAW 1 is real life, 6 dB quieter for every doubling of the distance. A little more, 7.5 dB, makes moving closer easier to hear
// Further away than REF it follows real life, or speakers across the room sink into their own echo.
export const loudAt = r => (REF / r) ** (r < REF ? LAW : 1), extra = r => loudAt(r) * r / REF;
// Arenas and fields need more time: their first echoes come back later, and the sound itself takes a while to reach you. Everything is stretched to match,
// and what is further than 12 m away starts counting when its sound is nearly there.
export const stretch = room => room.w * room.d * room.h > 5200 ? 3.5 : 1, leadOf = r => r > 12 ? Math.floor((r - 6) / SPEED * RATE) : 0;

export class Ears {
  constructor(buf) {
    const [nEl, nAz, taps] = new Int32Array(buf, 0, 4);
    Object.assign(this, { nEl, nAz, taps });
    this.delay = new Float32Array(buf, 16, nEl * nAz * 2);
    this.fir = new Float32Array(buf, 16 + nEl * nAz * 8, nEl * nAz * 2 * taps);
    // The time between the ears follows the angle closely. A few measured directions are wrong by a third of a millisecond,
    // which made speakers jump sideways, so any that stray far from the curve are put back on it.
    const at = [], d = this.delay = this.delay.slice(); for (let e = 0; e < nEl; e++) for (let a = 0; a < nAz; a++) { const x = Math.asin(Math.sin(a / nAz * 2 * Math.PI) * Math.cos((e / (nEl - 1) - .5) * Math.PI)), i = (e * nAz + a) * 2; at.push([i, x + Math.sin(x), d[i + 1] - d[i]]); }
    const k = at.filter(v => Math.abs(v[1]) > .5).map(v => v[2] / v[1]).sort((a, b) => a - b), size = k[k.length >> 1];
    for (const [i, x, got] of at) if (Math.abs(got - size * x) > 110e-6 * RATE) { const mid = (d[i] + d[i + 1]) / 2; d[i] = mid - size * x / 2; d[i + 1] = mid + size * x / 2; }
    this.raw = this.fir; this.rawDelay = this.delay;
    this.tmp = [new Float32Array(taps), new Float32Array(taps)]; this.d = [0, 0];
  }
  // Measured heads colour the sound even from straight ahead, which blurs vocals. This makes "ahead" perfectly neutral
  // and keeps only how every other direction differs from it, scaled by `strength` (1 is lifelike, more is bolder).
  // `even` takes out that share of the broad tone change both ears hear alike, so a speaker at the side stays as clear as
  // one in front. The difference between the ears, and the fine detail that tells front from back, are left alone.
  // The 1.4 to 6 kHz range, where voices and guitars are understood, is filled in further.
  tune({ strength = 1.3, even = .7 } = {}) {
    if (this.strength === strength) return this; this.strength = strength; const { taps, nAz, nEl } = this, N = 512, H = N / 2, fft = Ears.fft ||= new FFT(N), count = nEl * nAz * 2;
    if (!this.logs) { this.logs = new Float32Array(count * (H + 1)); const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < count; i += 2) { re.fill(0); im.fill(0); for (let k = 0; k < taps; k++) { re[k] = this.raw[i * taps + k]; im[k] = this.raw[(i + 1) * taps + k]; } fft.run(re, im); for (let k = 0; k <= H; k++) { const j = (N - k) % N, a = (re[k] + re[j]) / 2, b = (im[k] - im[j]) / 2, c = (im[k] + im[j]) / 2, d = (re[j] - re[k]) / 2; this.logs[i * (H + 1) + k] = Math.log(Math.hypot(a, b) + 1e-6); this.logs[(i + 1) * (H + 1) + k] = Math.log(Math.hypot(c, d) + 1e-6); } }
      const flat = new Float64Array(H + 1), e0 = (nEl - 1) / 2 * nAz; let n = 0; for (let a = -3; a <= 3; a++) for (let ear = 0; ear < 2; ear++) { const i = ((e0 + (a + nAz) % nAz) * 2 + ear) * (H + 1); for (let k = 0; k <= H; k++) flat[k] += Math.exp(2 * this.logs[i + k]); n++; } this.front = Float64Array.from(flat, (_, k) => { const r = Math.max(1, k * .12); let s = 0, c = 0; for (let j = Math.max(0, Math.round(k - r)); j <= Math.min(H, k + r); j++) { s += flat[j]; c++; } return Math.log(s / c / n) / 2; }); }
    this.fir = new Float32Array(count * taps); this.delay = this.rawDelay.map(v => v * (1 + (strength - 1) * .35)); const sum = new Float64Array(H + 2), tone = new Float64Array(H + 1), lo = -34 / 8.686, hi = 13 / 8.686, re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < count; i += 2) {      // minimum-phase filters by the cepstrum, two ears per transform
      const A = i * (H + 1), B = A + H + 1; for (let k = 0; k <= H; k++) sum[k + 1] = sum[k] + (Math.exp(2 * strength * (this.logs[A + k] - this.front[k])) + Math.exp(2 * strength * (this.logs[B + k] - this.front[k]))) / 2;
      for (let k = 0; k <= H; k++) { const p = Math.floor(k / 1.19), q = Math.min(H, Math.ceil(k * 1.19)), t = Math.log((sum[q + 1] - sum[p]) / (q + 1 - p) + 1e-9) / 2; tone[k] = t * (t < 0 && k > 14 && k < 64 ? even + (1 - even) * .7 : even); }
      for (let k = 0; k <= H; k++) { const f = this.front[k], a = Math.min(hi, Math.max(lo, strength * (this.logs[A + k] - f) - tone[k])), b = Math.min(hi, Math.max(lo, strength * (this.logs[B + k] - f) - tone[k])); re[k] = re[(N - k) % N] = a; im[k] = im[(N - k) % N] = b; }
      fft.run(im, re); for (let k = 0; k < N; k++) { const g = (k === 0 || k === H ? 1 : k < H ? 2 : 0) / N; re[k] *= g; im[k] *= g; }
      fft.run(re, im); const ar = [], ai = [], br = [], bi = []; for (let k = 0; k <= H; k++) { const j = (N - k) % N, a = (re[k] + re[j]) / 2, b = (im[k] - im[j]) / 2, c = (im[k] + im[j]) / 2, d = (re[j] - re[k]) / 2, ea = Math.exp(a), eb = Math.exp(c); ar[k] = ea * Math.cos(b); ai[k] = ea * Math.sin(b); br[k] = eb * Math.cos(d); bi[k] = eb * Math.sin(d); }
      for (let k = 0; k <= H; k++) { re[k] = ar[k] - bi[k]; im[k] = ai[k] + br[k]; if (k && k < H) { re[N - k] = ar[k] + bi[k]; im[N - k] = br[k] - ai[k]; } }
      fft.run(im, re); for (let k = 0; k < taps; k++) { const w = k < taps - 32 ? 1 : Math.cos((k - taps + 32) / 32 * Math.PI / 2) ** 2; this.fir[i * taps + k] = re[k] / N * w; this.fir[(i + 1) * taps + k] = im[k] / N * w; }
    } return this;
  }
  // az: degrees, 0 ahead, 90 left. el: degrees, 90 overhead. Blends the four nearest measured directions.
  look(az, el) {
    const { nEl, nAz, taps, tmp } = this;
    const a = ((az % 360 + 360) % 360) / (360 / nAz), e = Math.min(nEl - 1, Math.max(0, (el + 90) / (180 / (nEl - 1))));
    const a0 = Math.floor(a) % nAz, a1 = (a0 + 1) % nAz, fa = a - Math.floor(a), e0 = Math.min(nEl - 2, Math.floor(e)), fe = e - e0;
    const p = [[e0 * nAz + a0, (1 - fe) * (1 - fa)], [e0 * nAz + a1, (1 - fe) * fa], [(e0 + 1) * nAz + a0, fe * (1 - fa)], [(e0 + 1) * nAz + a1, fe * fa]];
    for (let ear = 0; ear < 2; ear++) {
      const out = tmp[ear]; out.fill(0); let d = 0;
      for (const [i, w] of p) if (w) {
        const o = (i * 2 + ear) * taps; d += w * this.delay[i * 2 + ear];
        for (let k = 0; k < taps; k++) out[k] += w * this.fir[o + k];
      }
      this.d[ear] = d;
    }
    return this;
  }
}

// How much each surface soaks up: [bass, mids, treble]
export const MATERIALS = {
  foam: { name: 'Acoustic foam', a: [.3, .85, .95] }, curtain: { name: 'Heavy curtain', a: [.14, .55, .7] },
  carpet: { name: 'Thick carpet', a: [.1, .35, .65] }, wood: { name: 'Wood', a: [.18, .1, .09] },
  plaster: { name: 'Plasterboard', a: [.2, .07, .06] }, brick: { name: 'Brick', a: [.03, .04, .07] },
  concrete: { name: 'Concrete', a: [.01, .02, .03] }, glass: { name: 'Glass', a: [.25, .08, .03] },
  tile: { name: 'Acoustic tile', a: [.35, .65, .7] }, seats: { name: 'Audience', a: [.4, .75, .85] }, grass: { name: 'Grass', a: [.12, .4, .7] }, open: { name: 'Open air', a: [.999, .999, .999] },
};
export const SURFACES = ['left', 'right', 'floor', 'ceiling', 'front', 'back'];
export const alpha = (room, s) => MATERIALS[room[s]]?.a || MATERIALS.plaster.a;

// How a wall turns sound back depends on the angle it arrives at: the figures above are averages over every direction. This finds
// the hardness (impedance) that has that average (Paris' formula), then the share sent back at one angle. cos: 1 is straight on.
const HARD = Array.from({ length: 400 }, (_, i) => { const z = 1.567 * 1.02 ** i; return [z, 8 / (z * z) * (1 + z - 1 / (1 + z) - 2 * Math.log(1 + z))]; });
const hardness = a => { let i = 0, j = HARD.length - 1; while (j - i > 1) { const m = (i + j) >> 1; HARD[m][1] > a ? i = m : j = m; } const [z0, a0] = HARD[i], [z1, a1] = HARD[j]; return z0 * (z1 / z0) ** Math.max(0, Math.min(1, (a0 - a) / (a0 - a1))); };
const known = new Map(), HARDEST = HARD[0][1];
export function turnedBack(a, cos) { let z = known.get(a); if (!z) known.set(a, z = hardness(Math.min(a, HARDEST))); const c = z * Math.max(.05, cos); return Math.abs((c - 1) / (c + 1)) * (a > HARDEST ? Math.sqrt((1 - a) / (1 - HARDEST)) : 1); }
// No real wall is a mirror. Part of the sound scatters and joins the lasting echo instead of coming back as one sharp reflection.
const MIRROR = [.04, .12, .28].map(s => Math.sqrt(1 - s)), ROUGH = [.25, .55, .65].map(s => Math.sqrt(1 - s));
// What one wall leaves of a sound: [bass, middle, treble].
export function bounce(a, cos) { const m = a === MATERIALS.seats.a || a === MATERIALS.grass.a ? ROUGH : MIRROR, v = [turnedBack((a[0] + a[1]) / 2, cos), turnedBack(a[1], cos), turnedBack((a[1] + a[2]) / 2, cos)]; return v.map((x, i) => x * m[i]); }
const FACES = { left: 'dx', right: 'dx', floor: 'dy', ceiling: 'dy', front: 'dz', back: 'dz' };

// Direction of a point as the listener hears it.
export function bearing(p, me) {
  const dx = p.x - me.x, dy = p.y - me.y, dz = p.z - me.z, r = Math.hypot(dx, dy, dz) || 1e-6, y = me.yaw * Math.PI / 180;
  const front = -dx * Math.sin(y) - dz * Math.cos(y), left = -dx * Math.cos(y) + dz * Math.sin(y);
  return { r, az: Math.atan2(left, front) * 180 / Math.PI, el: Math.asin(Math.max(-1, Math.min(1, dy / r))) * 180 / Math.PI, dx, dy, dz };
}
// Unit vector the speaker points along.
export function aimOf(s, pos, me) {
  if (s.autoAim) { const x = me.x - pos.x, y = me.y - pos.y, z = me.z - pos.z, r = Math.hypot(x, y, z) || 1; return [x / r, y / r, z / r]; }
  const a = s.yaw * Math.PI / 180, e = s.pitch * Math.PI / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
}

// Turns a speaker to face someone, once. After that it keeps this direction. Floor-standing ones stay upright.
const deg = v => +(v * 180 / Math.PI).toFixed(1);
export function face(s, me) { const b = bearing(s, me); s.autoAim = false; s.yaw = deg(Math.atan2(-b.dx, -b.dz)); s.pitch = s.type === 'tower' || s.type === 'sub' ? 0 : deg(Math.asin(Math.max(-1, Math.min(1, -b.dy / b.r)))); return s; }
// How many degrees a speaker points away from someone.
export function turnedAway(s, me) { const b = bearing(s, me), a = aimOf(s, s, me); return Math.acos(Math.max(-1, Math.min(1, -(a[0] * b.dx + a[1] * b.dy + a[2] * b.dz) / b.r))) * 180 / Math.PI; }

const SINC = (() => {     // windowed-sinc table for delays that fall between samples
  const n = 16, steps = 128, t = new Float32Array(n * (steps + 1));
  for (let s = 0; s <= steps; s++) { let sum = 0; for (let i = 0; i < n; i++) { const x = i - 7 - s / steps, w = Math.cos(Math.PI * x / 17) ** 2, v = (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w; t[s * n + i] = v; sum += v; } for (let i = 0; i < n; i++) t[s * n + i] /= sum; }
  return { n, steps, t };
})();
const shelf = new Float32Array(1024);

// All echo paths up to second order, for the sound and for drawing them.
export function paths(room, me, pos, order = 2) {
  const list = [], hw = room.w / 2, hd = room.d / 2, hh = room.h / 2, py = pos.y - hh;
  for (let nx = -order; nx <= order; nx++) for (let ny = -order; ny <= order; ny++) for (let nz = -order; nz <= order; nz++) {
    if (Math.abs(nx) + Math.abs(ny) + Math.abs(nz) > order) continue;
    const m = (n, half, v) => n * half * 2 + (n & 1 ? -v : v);
    const hits = []; if (nx) hits.push(nx < 0 ? 'left' : 'right'); if (Math.abs(nx) === 2) hits.push(nx < 0 ? 'right' : 'left');
    if (ny) hits.push(ny < 0 ? 'floor' : 'ceiling'); if (Math.abs(ny) === 2) hits.push(ny < 0 ? 'ceiling' : 'floor');
    if (nz) hits.push(nz < 0 ? 'front' : 'back'); if (Math.abs(nz) === 2) hits.push(nz < 0 ? 'back' : 'front');
    list.push({ x: m(nx, hw, pos.x), y: m(ny, hh, py) + hh, z: m(nz, hd, pos.z), flip: [nx & 1, ny & 1, nz & 1], hits });
  }
  return list;
}

// Without a room the sound comes straight to you, untouched unless the speaker is turned away, and every speaker's arrives together, which keeps shared notes sharp.
// Sound with nothing around it seems to sit inside your head, though. So `space` adds a few faint, very short reflections from other
// directions, which place it outside again. They are over within 25 ms, too soon to be heard as echo.
// [degrees round, degrees up, ms later, dB at full strength]
const HINTS = [[0, -38, 3.1, -10], [55, 0, 5.3, -9], [-55, 0, 7.4, -10], [110, 10, 11.9, -12], [-110, 10, 14.3, -12], [25, 40, 16.7, -13], [160, 20, 20.3, -14]];
function openAir(room, me, s, pos) {
  const b = bearing(pos, me), g = loudAt(Math.max(.3, b.r)), p = patternOf(s), [lo, mid, hi] = p.at(aimOf(s, pos, me), [-b.dx / b.r, -b.dy / b.r, -b.dz / b.r]), list = [{ r: b.r, at: REF, dx: b.dx, dy: b.dy, dz: b.dz, lo: g * lo, mid: g * mid, hi: g * hi, direct: true, poles: [p.low, p.high].map(f => Math.exp(-2 * Math.PI * f / RATE)) }], az = Math.atan2(b.dx, b.dz), el = Math.asin(Math.max(-1, Math.min(1, b.dy / b.r))), poles = [250, 3500].map(f => Math.exp(-2 * Math.PI * f / RATE));
  if (room.space > 0 && s.type !== 'sub') HINTS.forEach(([round, up, ms, db], i) => { const a = az + round * Math.PI / 180, e = Math.max(-1.4, Math.min(1.4, el + up * Math.PI / 180)), v = g * room.space * 10 ** (db / 20); list.push({ r: REF, at: REF + ms * (1 + .16 * Math.sin(2 * az + i * 2.1)) / 1000 * SPEED, dx: Math.sin(a) * Math.cos(e) * REF, dy: Math.sin(e) * REF, dz: Math.cos(a) * Math.cos(e) * REF, lo: v * .7 * Math.abs(lo), mid: v * (.1 + .9 * Math.abs(mid)), hi: v * .6 * (.05 + .95 * Math.abs(hi)), direct: false, poles }); });
  return { list, bass: null, wash: 1, dull: 0 };
}

// Every way the sound gets from a speaker to your seat, and how loud each is. This is the slow part, and turning your head
// doesn't change it. drawIR then makes it into what each ear hears.
// `reuse`: an earlier result whose rays are still near enough. The exact part is quick, so it can follow you as you walk.
export function trace(ears, room, me, s, pos, reuse) {
  if (room.raw) return openAir(room, me, s, pos);
  const bass = room.echo > 0 && room.modes > 0 ? bassIR(ears, room, me, pos) : null, list = [], aim = aimOf(s, pos, me), { taps } = ears, pattern = patternOf(s), poles = [pattern.low, pattern.high].map(f => Math.exp(-2 * Math.PI * f / RATE)); if (bass && pattern.dipole) for (let i = 0; i < bass.length; i++) bass[i] *= .58;
  const echo = room.echo, r0 = Math.max(.3, bearing(pos, me).r), grow = stretch(room), len = Math.round(IR_LEN * grow), wait = leadOf(r0), near0 = loudAt(r0), tilt = extra(r0);
  const { boxes, patches } = solids(room), full = boxes.length + patches.length > 0, all = paths(room, me, pos, echo > 0 ? 2 : 0); if (echo > 0 && boxes.length) for (const q of bounces(boxes, me, pos)) all.push({ ...q.image, hits: ['item'], q });
  for (const p of all) {
    const b = bearing(p, me), direct = !p.hits.length, q = p.q; if (b.r / SPEED * RATE - wait > len - taps - 60) continue;
    // angle between where the speaker points and where this path leaves it
    const far = q ? Math.hypot(q.hit.x - pos.x, q.hit.y - pos.y, q.hit.z - pos.z) || 1 : 0, u = q ? [(q.hit.x - pos.x) / far, (q.hit.y - pos.y) / far, (q.hit.z - pos.z) / far] : [-b.dx, -b.dy, -b.dz].map((v, i) => (p.flip[i] ? -v : v) / b.r);
    let [lo, mid, hi] = pattern.at(aim, u); const through = (l, h) => { lo *= l; hi *= h; mid *= Math.sqrt(l * h); };
    // Loudness falls with distance as it does in a real room, and air soaks up some treble on the way.
    const base = direct ? near0 : REF / Math.max(.35, b.r) * echo * tilt * (b.r - r0 > .008 * SPEED ? Math.min(1, REF / r0) ** CLEAR : 1); lo *= base; mid *= base; hi *= base * 10 ** (-.005 * Math.max(-1.5, b.r - REF)); { const c = carry(s, b.r); lo *= c[0]; mid *= c[1]; hi *= c[2]; }      // a tenth of a dB for every metre of air
    // What stands in the way, and what the sound meets where it hits a wall: a window, a rug, a curtain.
    let by = null; if (q) { through(q.lo, q.hi); through(...blocked(boxes, pos, q.hit, q.box)); through(...blocked(boxes, q.hit, me, q.box)); }
    else if (full) { by = route(room, me, p); for (let i = 1; i < by.pts.length; i++) { through(...blocked(boxes, by.pts[i - 1], by.pts[i])); } if (by.sides.length !== p.hits.length) by = null; }
    if (!q) for (let i = 0; i < p.hits.length; i++) { const a = by ? materialAt(patches, by.sides[i], by.pts[i + 1], alpha(room, by.sides[i])) : alpha(room, p.hits[i]); const side = by ? by.sides[i] : p.hits[i], [l, m, h] = bounce(a, Math.abs(b[FACES[side]]) / b.r); lo *= l; mid *= m; hi *= h; }
    if (Math.max(Math.abs(lo), Math.abs(mid), Math.abs(hi)) < 1e-3) continue;
    list.push({ r: b.r, dx: b.dx, dy: b.dy, dz: b.dz, lo, mid, hi, direct, poles });
  }
  if (!(echo > 0)) return { list, bass, wait, len, wash: 1, dull: 0 };
  // Everything else comes from the rays: what scatters, and what bounces more than twice.
  const shot = reuse?.shot?.wait === wait ? reuse.shot : { wait, me: { x: me.x, y: me.y, z: me.z }, ...rays(room, me, pos, aim, pattern, { wall: s => alpha(room, s), back: sentBack, rough: a => a === MATERIALS.seats.a || a === MATERIALS.grass.a ? LOOSE[1] : LOOSE[0], speed: SPEED, start: wait / RATE, slice: SLICE * grow }) }, { late, until } = shot, heard = Float32Array.from(shot.heard), far = Math.min(1, REF / r0) ** CLEAR, scale = (REF * echo * tilt * far * DRY) ** 2, times = reverbTimes(room);
  for (let i = 0; i < heard.length; i++) heard[i] *= scale * (i % 3 ? 1 : 1 - .6 * Math.min(1, room.modes || 0));
  // The lasting echo is one sound shared by all speakers. How strong it is for this one, and how bright, is what the rays say.
  const ratio = b => { const { t, a, A } = times[b], k = 13.82 / Math.min(4, t), due = 16 * Math.PI * (1 - a) / A / REACH[b] * (Math.exp(-k * FROM * grow) - Math.exp(-k * until)); return due > 1e-5 ? Math.max(.1, Math.min(4, late[b] / due)) : 1; }, mid = ratio(1);
  return { list, bass, heard, shot, wait, len, soonest: r0 / SPEED - wait / RATE, wash: Math.sqrt(mid) * tilt * far * DRY, dull: Math.max(-8, Math.min(6, 10 * Math.log10(ratio(2) / mid))) };
}
// On headphones, echo is heard as distance much sooner than in a real room. So all of it is kept a little below the bare sums, and far speakers
// lose some more, except for what arrives within 8 ms, which the ear melts into the speaker itself.
const DRY = .9, CLEAR = .7, LOOSE = [MIRROR, ROUGH].map(m => m.map(v => 1 - v * v)), sentBack = (a, cos) => a.map(v => turnedBack(v, cos) ** 2);
// Draws what the rays found: many small echoes from twelve directions, each through the ear response for its direction.
function addRays(ears, { heard, soonest, len }, yaw, headSize, head, [L, R]) {
  const { taps } = ears, poles = [450, 3500].map(f => Math.exp(-2 * Math.PI * f / RATE)), grow = len / IR_LEN, step = SLICE / 2 * RATE * grow, first = soonest * RATE + 24; let seed = 977; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  AROUND.forEach((u, s) => {
    const bands = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(([lo, mid, hi]) => { const o = [new Float32Array(taps + 80), new Float32Array(taps + 80)]; addPath(ears, { r: 2, dx: 2 * u[0], dy: 2 * u[1], dz: 2 * u[2], lo, mid, hi, poles }, yaw, headSize, head, o, taps + 80, 8); return o; });
    for (let i = 0; i < SLICES * 2; i++) {
      const at = Math.floor((i + rnd()) * step) + 24, sign = rnd() < .5 ? -1 : 1, t = at / RATE / grow, k = (s * SLICES + (i >> 1)) * 3, fade = t < FROM ? 1 : t > TO ? 0 : (TO - t) / (TO - FROM); if (at < first || !fade) continue;
      const [a, b, c] = [0, 1, 2].map(j => sign * Math.sqrt(heard[k + j] / 2 * fade)); if (Math.abs(a) + Math.abs(b) + Math.abs(c) < 1e-5) continue;
      for (let ear = 0; ear < 2; ear++) { const out = ear ? R : L, x = bands[0][ear], y = bands[1][ear], z = bands[2][ear], n = Math.min(x.length, L.length - at + 8); for (let q = 0; q < n; q++) out[at - 8 + q] += a * x[q] + b * y[q] + c * z[q]; }
    }
  });
}
// yaw is which way the seat faces. head, if given, is how the head is turned from there: a 3 by 3 matrix (see head.js).
// part 'echo' leaves out the straight path, which directIR then makes on its own, because that is quick enough to follow a head.
export function drawIR(ears, traced, yaw, headSize = 1, head = null, part = 'all') {
  const { list, bass, wait = 0 } = traced, size = traced.len || IR_LEN, len = Math.max(size, bass?.length || 0), L = new Float32Array(len), R = new Float32Array(len);
  for (const p of list) if (part === 'all' || !p.direct) addPath(ears, p, yaw, headSize, head, [L, R], size, (p.at ?? p.r) / SPEED * RATE + 24 - wait);
  if (traced.heard) addRays(ears, traced, yaw, headSize, head, [L, R]);
  if (bass) for (let i = 0; i < bass.length; i++) { L[i] += bass[i]; R[i] += bass[i]; }
  return [L, R];
}
// The straight path alone, kept very short: the time it takes to arrive is given separately, in whole samples.
export const DIRECT_LEN = 384;
export function directIR(ears, { list }, yaw, headSize = 1, head = null) {
  const L = new Float32Array(DIRECT_LEN), R = new Float32Array(DIRECT_LEN), p = list.find(p => p.direct); if (!p) return { ir: [L, R], wait: 0 };
  const t = (p.at ?? p.r) / SPEED * RATE + 24, wait = Math.max(0, Math.floor(t) - 96); addPath(ears, p, yaw, headSize, head, [L, R], DIRECT_LEN, t - wait); return { ir: [L, R], wait };
}
function addPath(ears, p, yaw, headSize, head, outs, end, start) {
  const { taps } = ears, { r, lo, mid, hi } = p, [p1, p2] = p.poles, y = yaw * Math.PI / 180; let front = -p.dx * Math.sin(y) - p.dz * Math.cos(y), left = -p.dx * Math.cos(y) + p.dz * Math.sin(y), up = p.dy;
  if (head) [left, up, front] = [0, 1, 2].map(i => head[i][0] * left + head[i][1] * up + head[i][2] * front);
  const az = Math.atan2(left, front) * 180 / Math.PI, el = Math.asin(Math.max(-1, Math.min(1, up / r))) * 180 / Math.PI; ears.look(az, el);
  for (let ear = 0; ear < 2; ear++) {
    const src = ears.tmp[ear], out = outs[ear];
    // very close speakers are noticeably louder in the nearer ear
    const side = Math.sin(az * Math.PI / 180) * Math.cos(el * Math.PI / 180) * (ear ? 1 : -1), near = r < 1.5 ? r / Math.sqrt(r * r + .0077 + 2 * .0875 * r * side) : 1;
    const gLo = (lo - mid) * near, gMid = (mid - hi) * near, gHi = hi * near; let z = 0, y2 = 0;
    for (let k = 0; k < taps; k++) { z = src[k] * (1 - p1) + z * p1; y2 = src[k] * (1 - p2) + y2 * p2; shelf[k] = gHi * src[k] + gMid * y2 + gLo * z; }
    const t = start + ears.d[ear] * headSize, i0 = Math.floor(t), row = Math.round((t - i0) * SINC.steps) * SINC.n;
    for (let j = 0; j < SINC.n; j++) { const c = SINC.t[row + j], o = i0 + j - 7; for (let k = 0; k < taps; k++) { const q = o + k; if (q >= 0 && q < end) out[q] += c * shelf[k]; } }
  }
}
// Impulse response from one speaker to both ears: direct sound plus early echoes, each through the measured ear response.
export const speakerIR = (ears, room, me, s, pos, headSize = 1) => drawIR(ears, trace(ears, room, me, s, pos), me.yaw, headSize);

// Below about 200 Hz a room rings at its own notes, set by its exact size, and how much you hear of each depends on where you and
// the speaker are. Following thousands of echoes shows this, and at a low sample rate that is quick. The first echoes are left
// out, because the response above already has them. Deep notes sound alike in both ears, so one result serves both.
const SLOW = 1500, UP = RATE / SLOW, LONG = .36, SPREADER = (() => { const half = 6 * UP, k = new Float32Array(2 * half + 1); for (let i = -half; i <= half; i++) { const x = i / UP; k[i + half] = (i ? Math.sin(Math.PI * x) / (Math.PI * x) : 1) * Math.cos(Math.PI * i / (2 * half + 2)) ** 2; } return k; })();
export function bassIR(ears, room, me, pos) {
  const { w, d, h } = room, n = Math.round(LONG * SLOW), x = new Float64Array(n + 2), S = 2 * (w * d + w * h + d * h), more = Math.max(0, soaked(room, s => alpha(room, s))[0] / S), R = {}, reach = (LONG - .01) * SPEED, r0 = Math.max(.3, bearing(pos, me).r), amount = REF * room.echo * Math.min(1, room.modes) * extra(r0); for (const s of SURFACES) R[s] = Math.sqrt(1 - Math.min(.999, alpha(room, s)[0] + more));
  const axis = (size, a, b, neg, posi) => { const list = [], most = Math.ceil(reach / size) + 1; for (let k = -most; k <= most; k++) { const at = k * size + (k & 1 ? -a : a) - b, m = Math.abs(k), far = m >> 1, first = m - far, g = k < 0 ? neg ** first * posi ** far : posi ** first * neg ** far; if (g > .003) list.push([at * at, g, m]); } return list; };
  const X = axis(w, pos.x, me.x, R.left, R.right), Y = axis(h, pos.y - h / 2, me.y - h / 2, R.floor, R.ceiling), Z = axis(d, pos.z, me.z, R.front, R.back), far2 = reach * reach;
  for (const [a, ga, ma] of X) for (const [b, gb, mb] of Y) { const ab = a + b, gab = ga * gb; if (ab > far2 || gab < .003) continue; for (const [c, gc, mc] of Z) { const g = gab * gc, r2 = ab + c; if (r2 > far2 || g < .003 || ma + mb + mc <= 2) continue; const r = Math.sqrt(r2), t = r / SPEED * SLOW, i = t | 0, f = t - i, v = g / Math.max(.35, r); x[i] += v * (1 - f); x[i + 1] += v * f; } }
  // Keep 25 to 170 Hz.
  const pass = (type, f, q) => { const o = 2 * Math.PI * f / SLOW, cs = Math.cos(o), al = Math.sin(o) / (2 * q), k = type === 'low' ? (1 - cs) / 2 : (1 + cs) / 2, b1 = type === 'low' ? 2 * k : -2 * k, a0 = 1 + al; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < n; i++) { const v = x[i], y = (k * v + b1 * x1 + k * x2 + 2 * cs * y1 - (1 - al) * y2) / a0; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; } };
  pass('high', 25, .7); pass('low', 170, .54); pass('low', 170, 1.31); const lag = Math.round(ears.look(0, 0).d[0]) + 24, out = new Float32Array(n * UP), half = 6 * UP; for (let i = 0; i < n; i++) { const fade = i > n * .8 ? Math.cos((i / n - .8) / .2 * Math.PI / 2) ** 2 : 1, v = x[i] * amount * fade / UP; if (Math.abs(v) < 1e-9) continue; const at = i * UP + lag - half; for (let k = Math.max(0, -at); k < SPREADER.length && at + k < out.length; k++) out[at + k] += v * SPREADER[k]; }
  return out;
}

export function reverbTimes(room) {
  const { w, d, h } = room, V = w * d * h, area = { left: d * h, right: d * h, front: w * h, back: w * h, floor: w * d, ceiling: w * d }, S = 2 * (d * h + w * h + w * d);
  const extra = soaked(room, s => alpha(room, s)); return [0, 1, 2].map(b => { let A = extra[b]; for (const s of SURFACES) A += area[s] * alpha(room, s)[b]; const m = Math.max(.004, A / S), air = b === 2 ? .008 * 4 * V : 0; return { t: .161 * V / (-S * Math.log(1 - Math.min(.9995, m)) + air), a: m, A: A + air }; });
}

// The long tail after the early echoes, matched to the room's size and surfaces.
export function tailIR(room) {
  const grow = stretch(room), bands = reverbTimes(room), longest = Math.min(4, Math.max(...bands.map(b => b.t))), n = Math.max(Math.round(4800 * grow), Math.round(longest * 1.1 * RATE));
  const L = new Float32Array(n), R = new Float32Array(n); if (room.echo <= 0) return [new Float32Array(128), new Float32Array(128)];
  let seed = 20231; const rnd = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1;
  const pl = Math.exp(-2 * Math.PI * 450 / RATE), ph = Math.exp(-2 * Math.PI * 3500 / RATE);
  bands.forEach(({ t, a, A }, b) => {
    // The lasting echo holds 16π(1 - a) / A times the energy a speaker sends straight at you from a metre away, less what it aims at you alone.
    const energy = REF * REF * 16 * Math.PI * (1 - a) / A / REACH[b], k = 6.91 / (Math.min(4, t) * RATE);
    const x = [new Float32Array(n), new Float32Array(n)], st = [[0, 0], [0, 0]]; let sum = 0;
    for (let i = 0; i < n; i++) {
      const common = rnd(), own = [rnd(), rnd()], env = Math.exp(-k * i);
      for (let e = 0; e < 2; e++) {      // bass reaches both ears almost identically, treble does not
        const v = b === 0 ? common * .97 + own[e] * .24 : own[e], z = st[e];
        z[0] = v * (1 - pl) + z[0] * pl; z[1] = v * (1 - ph) + z[1] * ph;
        const y = (b === 0 ? z[0] : b === 1 ? z[1] - z[0] : v - z[1]) * env; x[e][i] = y; sum += env * env * (b === 0 ? .333 * (.97 ** 2 + .24 ** 2) : .333) / 2;
      }
    }
    const g = Math.sqrt(energy * (b ? 1 : 1 - .6 * Math.min(1, room.modes || 0)) / sum) * room.echo;
    for (let i = 0; i < n; i++) { const s = i / RATE / grow, f = s < FROM ? 0 : s > TO ? 1 : (s - FROM) / (TO - FROM), q = Math.sqrt(f) * g; L[i] += x[0][i] * q; R[i] += x[1][i] * q; }
  });
  return [L, R];
}
