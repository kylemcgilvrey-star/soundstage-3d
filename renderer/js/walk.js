// Walking through the room as yourself: WASD to move, the mouse to look, click to pick things up, E to sit down.
import * as T from '../vendor/three.module.js'; import { ITEMS, solids, groundAt, stepsOf } from './furniture.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), TALL = 1.65, WIDE = .24;
const KEYS = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
// Whether someone standing there would be inside a piece of furniture. Rugs, crowds, stages and stands can be walked on or through.
export function inTheWay(room, x, z) {
  const floor = groundAt(room, x, z); return solids(room).boxes.filter(b => { if (b.thin < 1 || ITEMS[b.it.type].walk || b.y0 > floor + TALL - .1 || b.y1 < floor + .3) return false; const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.cos - dz * b.sin) < b.hw + WIDE && Math.abs(dx * b.sin + dz * b.cos) < b.hd + WIDE; });
}
// The part of a seat someone points at: how far along (-1 to 1), and on a stand, which row.
export function placeOn(it, p) { const a = it.yaw * Math.PI / 180, dx = p.x - it.x, dz = p.z - it.z, u = dx * Math.cos(a) - dz * Math.sin(a), v = dx * Math.sin(a) + dz * Math.cos(a); if (it.type === 'stands') { const n = stepsOf(it.d); return [clamp(u / (it.w / 2 - .5), -1, 1), clamp(Math.floor((it.d / 2 - v) / it.d * n), 0, n - 1)]; } return [it.type === 'couch' && it.w > 1.6 ? clamp(Math.round(u / it.w * 3), -1, 1) : 0, 0]; }

export class Walker {
  constructor(stage, on) {
    this.stage = stage; this.on = on; this.held = new Set(); this.hold = null; this.sat = null; this.pitch = 0; const m = stage.state.listener; this.yaw = m.yaw * Math.PI / 180; this.eye = m.y; this.near = null; this.el = stage.r.domElement; this.off = [];
    const item = (stage.state.room.items || []).find(i => ITEMS[i.type].seat && Math.abs(i.x - m.x) < i.w / 2 && Math.abs(i.z - m.z) < i.d / 2); if (item) this.sat = item.id; stage.cam.fov = 68; stage.cam.near = .05; stage.cam.updateProjectionMatrix();
    const add = (t, k, f, o) => { t.addEventListener(k, f, o); this.off.push(() => t.removeEventListener(k, f, o)); }, typing = e => e.target.matches?.('input:not([type=range]):not([type=checkbox]),select,textarea') || document.querySelector('dialog[open]');
    add(window, 'keydown', e => { if (typing(e) || e.ctrlKey || e.altKey) return; const k = e.key.toLowerCase(); if (KEYS[k] || k === 'shift') { this.held.add(k); if (this.sat && KEYS[k]) this.stand(); } else if (k === 'e') { if (!e.repeat) this.sit(); } else if (k === 'f') { if (!e.repeat) this.hold ? this.drop() : this.grab(); } else if (k === 'q' || k === 'r') this.turn(k === 'q' ? 15 : -15); else if (k === 'escape') { if (!document.pointerLockElement) this.on.leave(); return; } else return; e.preventDefault(); e.stopPropagation(); stage.touch(); }, true);
    add(window, 'keyup', e => this.held.delete(e.key.toLowerCase())); add(window, 'blur', () => this.held.clear());
    add(this.el, 'pointerdown', e => { if (e.button) return; e.stopImmediatePropagation(); this.el.focus?.(); if (document.pointerLockElement !== this.el) { this.drag = [e.clientX, e.clientY]; this.el.setPointerCapture(e.pointerId); this.el.requestPointerLock?.()?.catch?.(() => {}); return; } this.hold ? this.drop() : this.grab(); }, true);
    add(window, 'pointerup', () => { this.drag = null; }); add(window, 'pointermove', e => { const locked = document.pointerLockElement === this.el; if (!locked && !this.drag) return; const dx = locked ? e.movementX : this.drag[0] - e.clientX, dy = locked ? e.movementY : this.drag[1] - e.clientY; if (!locked) this.drag = [e.clientX, e.clientY]; this.look(dx, dy, locked ? .0022 : .0035); });
    add(this.el, 'wheel', e => { e.preventDefault(); e.stopImmediatePropagation(); const s = this.hold && stage.items.get(this.hold.id); if (s) this.hold.up = (this.hold.up || 0) - Math.sign(e.deltaY) * .08; else if (this.hold) this.turn(-Math.sign(e.deltaY) * 7.5); }, { passive: false, capture: true });
  }
  look(dx, dy, k = .0022) { this.yaw -= dx * k; this.pitch = clamp(this.pitch - dy * k, -1.45, 1.45); this.stage.touch(); }
  free() { this.drop(); this.off.forEach(f => f()); if (document.pointerLockElement === this.el) document.exitPointerLock(); this.stage.cam.fov = 42; }
  get reach() { return Math.max(3.5, Math.min(12, this.stage.state.room.w / 4)); }
  // What the middle of the view points at, within reach.
  target() { const h = this.stage.pickAt(0, 0); return h && h.pick !== 'listener' && h.point.distanceTo(this.stage.cam.position) < this.reach ? h : null; }
  grab(id) { const st = this.stage, h = id ? { pick: id, point: null } : this.target(); if (!h) return; const o = st.items.get(h.pick)?.p || st.things.get(h.pick)?.it; if (!o || ITEMS[o.type]?.group === 'Concert') return; const m = st.state.listener; this.hold = { id: h.pick, far: clamp(Math.hypot(o.x - m.x, o.z - m.z), .8, this.reach), y: o.y, pitch: this.pitch, up: 0 }; this.on.hold(h.pick); }
  drop() { if (this.hold) { this.hold = null; this.on.dropped(); } }
  turn(deg) { const id = this.hold?.id || this.target()?.pick; if (id) this.on.turn(id, deg); }
  sit() { if (this.sat) return this.stand(); const h = this.target(), t = h && this.stage.things.get(h.pick)?.it; let it = t && ITEMS[t.type].seat ? t : null, p = h?.point; const m = this.stage.state.listener; if (!it) { it = (this.stage.state.room.items || []).find(i => i.type === 'stands' && groundAt({ items: [i] }, m.x, m.z)); p = m; } if (!it) { it = (this.stage.state.room.items || []).filter(i => ITEMS[i.type].seat && Math.hypot(i.x - m.x, i.z - m.z) < 1.7).sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0]; p = m; } if (it) { this.drop(); this.sat = it.id; this.held.clear(); this.on.sit(it, ...placeOn(it, p)); this.yaw = this.stage.state.listener.yaw * Math.PI / 180; this.pitch = 0; } }
  // Gets up on whichever side of the seat is free.
  stand() { const { room, listener: m } = this.stage.state; this.sat = null; const y = this.yaw; let to = null; for (const a of [0, .6, -.6, 1.2, -1.2, 2, -2, Math.PI]) for (let r = .3; r < (a ? 2.2 : 1.6) && !to; r += .1) { const x = m.x - Math.sin(y + a) * r, z = m.z - Math.cos(y + a) * r; if (Math.abs(x) < room.w / 2 - .3 && Math.abs(z) < room.d / 2 - .3 && !inTheWay(room, x, z).length) { to = { x, z }; break; } } if (to) this.on.walked(to.x, groundAt(room, to.x, to.z) + TALL, to.z, this.yaw); }
  step(dt) {
    const st = this.stage, { room, listener: m } = st.state; let sx = 0, sz = 0; for (const k of this.held) if (KEYS[k]) { sx += KEYS[k][0]; sz += KEYS[k][1]; } const go = Math.hypot(sx, sz), big = Math.min(2.2, Math.max(1, Math.max(room.w, room.d) / 30)), v = (this.held.has('shift') ? 3.6 : 1.5) * big * dt; let x = m.x, z = m.z;
    if (go && !this.sat) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = (sx * c - sz * s) / go * v, dz = (-sx * s - sz * c) / go * v, was = new Set(inTheWay(room, x, z)), ok = (a, b) => Math.abs(a) < room.w / 2 - .25 && Math.abs(b) < room.d / 2 - .25 && inTheWay(room, a, b).every(q => was.has(q)); if (ok(x + dx, z + dz)) { x += dx; z += dz; } else if (ok(x + dx, z)) x += dx; else if (ok(x, z + dz)) z += dz; }
    const y = this.sat ? m.y : Math.min(room.h - .15, groundAt(room, x, z) + TALL), deg = ((this.yaw * 180 / Math.PI + 540) % 360 + 360) % 360 - 180; if (x !== m.x || z !== m.z || Math.abs(y - m.y) > .001 || Math.abs(deg - m.yaw) > .05) { this.on.walked(x, y, z, this.yaw); st.touch(600); }
    this.eye += (y - this.eye) * Math.min(1, dt * 9); st.cam.position.set(x, this.eye + .04, z); st.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); if (go) st.touch(300);
    if (this.hold) { const h = this.hold, far = h.far, s = st.items.get(h.id); this.on.move(h.id, x - Math.sin(this.yaw) * far, s ? Math.max(.1, h.y + h.up + far * (Math.tan(this.pitch) - Math.tan(h.pitch))) : h.y, z - Math.cos(this.yaw) * far); }
    const now = performance.now(); if (now - (this.seen || 0) > 150) { this.seen = now; const h = this.hold ? null : this.target(), it = h && st.things.get(h.pick)?.it, name = it?.name || h && st.items.get(h.pick)?.s.name, big2 = it && ITEMS[it.type].group === 'Concert'; this.on.say({ sat: !!this.sat, hold: this.hold?.id, name, seat: !!it && !!ITEMS[it.type].seat, fixed: big2, speaker: !!h && st.items.has(h.pick) }); }
  }
}
