// The room model: works out what each ear hears from a speaker at a given spot.
export const SPEED = 343, RATE = 48000, IR_LEN = 4608, REF = 2;     // REF: distance in metres at which a speaker is at 0 dB

export class Ears {
  constructor(buf) {
    const [nEl, nAz, taps] = new Int32Array(buf, 0, 4);
    Object.assign(this, { nEl, nAz, taps });
    this.delay = new Float32Array(buf, 16, nEl * nAz * 2);
    this.fir = new Float32Array(buf, 16 + nEl * nAz * 8, nEl * nAz * 2 * taps);
    this.tmp = [new Float32Array(taps), new Float32Array(taps)]; this.d = [0, 0];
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
  tile: { name: 'Acoustic tile', a: [.35, .65, .7] }, seats: { name: 'Audience', a: [.4, .75, .85] }, open: { name: 'Open air', a: [.999, .999, .999] },
};
export const SURFACES = ['left', 'right', 'floor', 'ceiling', 'front', 'back'];
export const alpha = (room, s) => MATERIALS[room[s]]?.a || MATERIALS.plaster.a;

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

// Impulse response from one speaker to both ears: direct sound plus early echoes, each through the measured ear response.
export function speakerIR(ears, room, me, s, pos, headSize = 1) {
  const L = new Float32Array(IR_LEN), R = new Float32Array(IR_LEN), aim = aimOf(s, pos, me), { taps } = ears, spread = Math.max(12, s.width / 2);
  const pole = Math.exp(-2 * Math.PI * 1300 / RATE), echo = room.echo;
  for (const p of paths(room, me, pos, echo > 0 ? 2 : 0)) {
    const b = bearing(p, me), direct = !p.hits.length; if (b.r / SPEED * RATE > IR_LEN - taps - 60) continue;
    // angle between where the speaker points and where this path leaves it
    const u = [-b.dx, -b.dy, -b.dz].map((v, i) => (p.flip[i] ? -v : v) / b.r), cos = u[0] * aim[0] + u[1] * aim[1] + u[2] * aim[2];
    const off = Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
    let lo = .7 + .3 * (cos + 1) / 2, hi = .06 + .94 * Math.exp(-Math.LN2 * (off / spread) ** 2);
    const base = REF / Math.max(.35, b.r) * (direct ? 1 : echo); lo *= base; hi *= base;
    for (const h of p.hits) { const a = alpha(room, h); lo *= Math.sqrt(1 - (a[0] + a[1]) / 2); hi *= Math.sqrt(1 - (a[1] + a[2]) / 2); }
    if (Math.max(lo, hi) < 1e-3) continue;
    ears.look(b.az, b.el);
    for (let ear = 0; ear < 2; ear++) {
      const src = ears.tmp[ear], out = ear ? R : L;
      // very close speakers are noticeably louder in the nearer ear
      const side = Math.sin(b.az * Math.PI / 180) * Math.cos(b.el * Math.PI / 180) * (ear ? 1 : -1), near = b.r < 1.5 ? b.r / Math.sqrt(b.r * b.r + .0077 + 2 * .0875 * b.r * side) : 1;
      const gLo = lo * near, gHi = hi * near; let z = 0;
      for (let k = 0; k < taps; k++) { z = src[k] * (1 - pole) + z * pole; shelf[k] = gHi * src[k] + (gLo - gHi) * z; }
      const t = b.r / SPEED * RATE + ears.d[ear] * headSize + 24, i0 = Math.floor(t), row = Math.round((t - i0) * SINC.steps) * SINC.n;
      for (let j = 0; j < SINC.n; j++) { const c = SINC.t[row + j], o = i0 + j - 7; for (let k = 0; k < taps; k++) { const q = o + k; if (q >= 0 && q < IR_LEN) out[q] += c * shelf[k]; } }
    }
  }
  return [L, R];
}

export function reverbTimes(room) {
  const { w, d, h } = room, V = w * d * h, area = { left: d * h, right: d * h, front: w * h, back: w * h, floor: w * d, ceiling: w * d }, S = 2 * (d * h + w * h + w * d);
  return [0, 1, 2].map(b => { let A = 0; for (const s of SURFACES) A += area[s] * alpha(room, s)[b]; const m = A / S, air = b === 2 ? .008 * 4 * V : 0; return { t: .161 * V / (-S * Math.log(1 - Math.min(.9995, m)) + air), a: m, A: A + air }; });
}

// The long tail after the early echoes, matched to the room's size and surfaces.
export function tailIR(room) {
  const bands = reverbTimes(room), longest = Math.min(4, Math.max(...bands.map(b => b.t))), n = Math.max(2400, Math.round(longest * 1.1 * RATE));
  const L = new Float32Array(n), R = new Float32Array(n); if (room.echo <= 0) return [L, R];
  let seed = 20231; const rnd = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1;
  const mfp = 4 * room.w * room.d * room.h / (2 * (room.w * room.d + room.w * room.h + room.d * room.h)) / SPEED, on = Math.min(.05, mfp * 1.2), full = Math.min(.12, mfp * 4);
  const pl = Math.exp(-2 * Math.PI * 450 / RATE), ph = Math.exp(-2 * Math.PI * 3500 / RATE);
  bands.forEach(({ t, a, A }, b) => {
    const energy = REF * REF * 16 * Math.PI * (1 - a) / A / 4, k = 6.91 / (Math.min(4, t) * RATE);
    const x = [new Float32Array(n), new Float32Array(n)], st = [[0, 0], [0, 0]]; let sum = 0;
    for (let i = 0; i < n; i++) {
      const common = rnd(), own = [rnd(), rnd()], env = Math.exp(-k * i);
      for (let e = 0; e < 2; e++) {      // bass reaches both ears almost identically, treble does not
        const v = b === 0 ? common * .97 + own[e] * .24 : own[e], z = st[e];
        z[0] = v * (1 - pl) + z[0] * pl; z[1] = v * (1 - ph) + z[1] * ph;
        const y = (b === 0 ? z[0] : b === 1 ? z[1] - z[0] : v - z[1]) * env; x[e][i] = y; sum += y * y / 2;
      }
    }
    const share = [.12, .5, .38][b], g = Math.sqrt(energy * share / sum) * room.echo;
    for (let i = 0; i < n; i++) { const s = i / RATE, f = s < on ? 0 : s > full ? 1 : (s - on) / (full - on), q = Math.sqrt(f) * g; L[i] += x[0][i] * q; R[i] += x[1][i] * q; }
  });
  return [L, R];
}
