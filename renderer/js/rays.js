// Follows sound through the room as rays: out of the speaker, off walls, corners and furniture, and on to your seat.
// The sharp first echoes are worked out exactly in brir.js. The rays add all the rest: sound that scatters, and sound that has bounced many times.
import { blocked, materialAt, solids, hitBox } from './furniture.js';
export const SLICE = .002, SLICES = 48, FROM = .055, TO = .085;      // seconds. Between FROM and TO the shared lasting echo takes over from the rays
const COUNT = 256, G = 1.618033988749895, H = Math.hypot(1, G);
// Twelve directions, spread evenly all round you.
export const AROUND = [[0, 1, G], [0, 1, -G], [0, -1, G], [0, -1, -G], [1, G, 0], [1, -G, 0], [-1, G, 0], [-1, -G, 0], [G, 0, 1], [G, 0, -1], [-G, 0, 1], [-G, 0, -1]].map(v => v.map(x => x / H));
const OUT = Array.from({ length: COUNT }, (_, i) => { const y = 1 - 2 * (i + .5) / COUNT, a = i * 2.399963, r = Math.sqrt(1 - y * y); return [r * Math.cos(a), y, r * Math.sin(a)]; }), FACE = [['left', 'right'], ['floor', 'ceiling'], ['front', 'back']];
// `wall` gives a surface's absorption, `back` the share sent back at an angle, `rough` how much of that scatters, each in three bands.
// Returns the energy that reaches the seat, by direction, time and band, for a speaker that sends 1 straight ahead at one metre.
// `start` is when to begin listening, in seconds after the speaker plays, and `slice` how finely time is cut up. Large places need longer slices.
export function rays(room, me, pos, aim, pattern, { wall, back, rough, speed, start = 0, slice = SLICE }) {
  const grow = slice / SLICE, from1 = FROM * grow;
  const { boxes, patches } = solids(room), half = [room.w / 2, room.h / 2, room.d / 2], seat = [me.x, me.y, me.z], heard = new Float32Array(AROUND.length * SLICES * 3), size = 4 * room.w * room.d * room.h / (2 * (room.w * room.d + room.w * room.h + room.d * room.h)), reach = (start + Math.max(slice * SLICES, 6 * size / speed)) * speed, late = [0, 0, 0];
  let seed = 4711; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const u of OUT) {
    const v = [...u], p = [pos.x, pos.y, pos.z], e = pattern.at(aim, u).map(g => g * g * 4 * Math.PI / COUNT); let gone = 0, sharp = true, from = null;
    for (let n = 1; n < 60; n++) {
      // The nearest thing in the way: a wall, or a piece of furniture.
      let t = 1e9, k = 0; for (let i = 0; i < 3; i++) if (Math.abs(v[i]) > 1e-9) { const edge = i === 1 ? (v[1] > 0 ? room.h : 0) : v[i] > 0 ? half[i] : -half[i], d = Math.max(0, (edge - p[i]) / v[i]); if (d < t) { t = d; k = i; } }
      let normal = [0, 0, 0], box = null; normal[k] = v[k] > 0 ? -1 : 1; for (const b of boxes) { if (b === from) continue; const hit = hitBox(b, p, v, t); if (hit && (b.thin >= 1 || rnd() < b.thin)) { t = hit.t; normal = hit.normal; box = b; } }
      for (let i = 0; i < 3; i++) p[i] += v[i] * t; gone += t; if (gone > reach) break; from = box; const at = { x: p[0], y: p[1], z: p[2] }, side = FACE[k][v[k] > 0 ? 1 : 0], cos = Math.max(.01, -(v[0] * normal[0] + v[1] * normal[1] + v[2] * normal[2]));
      const a = box ? box.s.a : materialAt(patches, side, at, wall(side)), loose = box ? [0, 1, 2].map(b => Math.min(1, rough(a)[b] + 1 - box.s.shine)) : rough(a), sent = back(a, cos); for (let b = 0; b < 3; b++) e[b] *= sent[b]; if (Math.max(e[0], e[1], e[2]) * COUNT < 3e-3) break;
      // What this spot passes on to your seat, unless something stands in between.
      const d = [seat[0] - p[0], seat[1] - p[1], seat[2] - p[2]], r = Math.hypot(...d), lean = (d[0] * normal[0] + d[1] * normal[1] + d[2] * normal[2]) / r, time = (gone + r) / speed - start;
      if (lean > 0 && gone + r < reach) {
        const [lo, hi] = boxes.length ? blocked(boxes, at, me, box) : [1, 1], open = [lo * lo, lo * hi, hi * hi], one = lean / Math.PI / Math.max(.25, r * r); let best = 0, dot = -9; AROUND.forEach((w, i) => { const x = -(w[0] * d[0] + w[1] * d[1] + w[2] * d[2]); if (x > dot) { dot = x; best = i; } });
        // The first two mirror-like bounces are already in the exact part, so only what scatters is counted there.
        const slot = Math.max(0, Math.floor(time / slice)), first = sharp && n <= 2; for (let b = 0; b < 3; b++) { const got = e[b] * one * open[b] * (first ? loose[b] : 1); if (slot < SLICES) heard[(best * SLICES + slot) * 3 + b] += got; if (time > from1) late[b] += got; }
      }
      const odds = Math.max(.05, loose[1]); if (rnd() < odds) {
        if (sharp) for (let b = 0; b < 3; b++) e[b] *= loose[b] / odds; sharp = false; const z = 1 - 2 * rnd(), q = rnd() * 2 * Math.PI, w = Math.sqrt(1 - z * z); v[0] = normal[0] * 1.0001 + w * Math.cos(q); v[1] = normal[1] * 1.0001 + z; v[2] = normal[2] * 1.0001 + w * Math.sin(q); const l = Math.hypot(...v); for (let i = 0; i < 3; i++) v[i] /= l;
      } else { if (sharp) for (let b = 0; b < 3; b++) e[b] *= (1 - loose[b]) / (1 - odds); for (let i = 0; i < 3; i++) v[i] += 2 * cos * normal[i]; }
    }
  }
  return { heard, late, until: reach / speed - start };
}
