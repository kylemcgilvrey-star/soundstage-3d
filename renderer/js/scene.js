// The 3D room: speakers you can grab, a listener, and a camera.
import * as T from '../vendor/three.module.js';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { RoundedBoxGeometry } from '../vendor/RoundedBoxGeometry.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { TYPES } from './setups.js'; import { paths, aimOf, bearing } from './brir.js'; import { poseAt } from './engine.js';
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Surface textures, drawn once each. One tile covers `m` metres.
const LOOK = { wood: ['#8a5637', 2], carpet: ['#6d3b3f', 1], concrete: ['#8b827d', 3], brick: ['#9b4f3c', 1.2], plaster: ['#c98f7e', 3], foam: ['#3d2a30', 1], curtain: ['#7a2430', 2], glass: ['#9fb9bf', 2], tile: ['#b59a8e', 1.2], seats: ['#5c2029', 2], open: ['#31424b', 3] };
const cache = {};
function surface(kind) {
  if (cache[kind]) return cache[kind]; const [base, m] = LOOK[kind], n = 512, c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d');
  let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647, shade = (a, x, y, w, h) => { g.fillStyle = a > 0 ? `rgba(255,235,220,${a})` : `rgba(20,0,4,${-a})`; g.fillRect(x, y, w, h); };
  g.fillStyle = base; g.fillRect(0, 0, n, n);
  if (kind === 'wood') for (let i = 0; i < 8; i++) { const y = i * 64, o = r() * n; for (const k of [0, 1]) shade((r() - .5) * .28, (o + k * 256) % n, y, 256, 64); shade(-.45, 0, y, n, 2); for (let k = 0; k < 26; k++) shade(-.05 - r() * .06, r() * n, y + r() * 62, 60 + r() * 200, 1); for (const k of [0, 1]) shade(-.45, (o + k * 256) % n, y, 2, 64); }
  else if (kind === 'brick') for (let i = 0; i < 8; i++) for (let k = -1; k < 4; k++) { shade((r() - .5) * .3, k * 128 + (i & 1) * 64 + 3, i * 64 + 3, 122, 58); g.fillStyle = 'rgba(222,190,170,.5)'; g.fillRect(k * 128 + (i & 1) * 64, i * 64, 4, 64); g.fillRect(0, i * 64, n, 4); }
  else if (kind === 'curtain' || kind === 'seats') for (let x = 0; x < n; x++) shade(.2 * Math.sin(x / n * Math.PI * 2 * 9) - .1, x, 0, 1, n);
  else if (kind === 'foam') for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) for (let k = 0; k < 8; k++) (x + y) & 1 ? shade((4 - k) * .045, x * 64 + k * 8, y * 64, 8, 64) : shade((4 - k) * .045, x * 64, y * 64 + k * 8, 64, 8);
  else if (kind === 'tile') for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { shade((r() - .5) * .1, x * 128, y * 128, 128, 128); shade(-.35, x * 128, y * 128, 128, 3); shade(-.35, x * 128, y * 128, 3, 128); for (let k = 0; k < 90; k++) shade(-.25, x * 128 + 8 + r() * 112, y * 128 + 8 + r() * 112, 3, 3); }
  if (kind !== 'glass') for (let k = 0; k < (kind === 'carpet' ? 26000 : 5000); k++) shade((r() - .5) * (kind === 'carpet' ? .3 : .09), r() * n, r() * n, 2, 2);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return cache[kind] = { t, m };
}
const mat = (color, roughness = .6, metalness = 0, o = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...o });

function buildSpeaker(s) {
  const g = new T.Group(), [w, h, d] = TYPES[s.type].size, body = new T.Group(), cones = [], drop = s.type === 'tower' ? -.38 : s.type === 'horn' ? -.2 : 0; g.add(body);
  const wood = mat({ book: '#7d4a2d', tower: '#5a2f20', radio: '#8c5a34', centre: '#5a2f20' }[s.type] || '#241c1e', .48), rim = mat(s.color, .35, .25), black = mat('#141012', .85), cone = mat('#4a4145', .55, .15), cap = mat(s.color, .4, .2);
  const mesh = (geo, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; body.add(o); return o; };
  const driver = (r, x, y, z = d / 2) => {
    const ring = mesh(new T.TorusGeometry(r, r * .1, 14, 48), rim, x, y, z), k = new T.Group(); k.position.set(x, y, z); body.add(k); ring.castShadow = false;
    const c = new T.Mesh(new T.CylinderGeometry(r * .92, r * .3, r * .38, 40, 1, true), Object.assign(cone.clone(), { side: T.DoubleSide })); c.rotation.x = Math.PI / 2; c.position.z = -r * .16; const b = new T.Mesh(new T.CircleGeometry(r * .95, 40), black); b.position.z = -r * .02 + .001; b.visible = false; const q = new T.Mesh(new T.SphereGeometry(r * .34, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), cap); q.rotation.x = Math.PI / 2; q.position.z = -r * .3; k.add(c, q);
    const back = new T.Mesh(new T.CircleGeometry(r * .98, 40), black); back.position.set(x, y, z + .002); body.add(back); c.position.z = r * .19 + .004; q.position.z = r * .02 + .006; cones.push({ k, z, r });
  };
  if (s.type === 'ceiling') { mesh(new T.CylinderGeometry(.17, .15, .08, 48), mat('#e9d9cf', .7)).rotation.x = Math.PI / 2; driver(.115, 0, 0, .04); }
  else if (s.type === 'horn') {
    mesh(new RoundedBoxGeometry(w, h * .58, d * .8, 4, .02), black, 0, -h * .2, 0); driver(.23, 0, -h * .2, d * .4); mesh(new RoundedBoxGeometry(w, h * .38, d * .8, 4, .02), wood, 0, h * .3, 0);
    const shape = new T.Mesh(new T.CylinderGeometry(.36, .07, .22, 4, 1, true), Object.assign(cap.clone(), { side: T.DoubleSide })); shape.rotation.set(Math.PI / 2, Math.PI / 4, 0); shape.scale.set(1, 1, .7); shape.position.set(0, h * .3, d * .4 + .06); body.add(shape);
  } else {
    mesh(new RoundedBoxGeometry(w, h, d, 5, Math.min(w, h, d) * .07), wood); mesh(new T.BoxGeometry(w * .9, h * .95, .008), black, 0, 0, d / 2);
    if (s.type === 'tower') { driver(.095, 0, .02); driver(.095, 0, -.21); driver(.075, 0, .24); driver(.03, 0, .39); mesh(new RoundedBoxGeometry(w * 1.25, .03, d * 1.15, 3, .01), black, 0, -h / 2 - .012, 0); }
    else if (s.type === 'centre') { driver(.065, -.17, 0); driver(.065, .17, 0); driver(.03, 0, .02); }
    else if (s.type === 'sub') driver(.175, 0, 0); else if (s.type === 'sat') driver(.045, 0, -.01);
    else if (s.type === 'radio') { driver(.1, -.08, 0); mesh(new T.CylinderGeometry(.026, .026, .03, 24), cap, .12, -.05, d / 2 + .01).rotation.x = Math.PI / 2; mesh(new T.BoxGeometry(.1, .05, .006), mat('#ffe2a8', .4, 0, { emissive: '#c98a30', emissiveIntensity: .8 }), .12, .05, d / 2 + .005); }
    else { driver(w * .36, 0, -h * .16); driver(w * .13, 0, h * .29); }
  }
  body.position.y = drop;
  const pole = new T.Mesh(new T.CylinderGeometry(.016, .016, 1, 16), mat('#2a2023', .4, .6)), foot = new T.Mesh(new T.CylinderGeometry(.14, .16, .022, 40), mat('#2a2023', .5, .5)); pole.castShadow = foot.castShadow = true;
  // loudness halo and the wedge showing how widely it sprays sound
  const halo = new T.Mesh(new T.RingGeometry(.96, 1, 64), new T.MeshBasicMaterial({ color: s.color, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false })), halo2 = halo.clone(); halo2.material = halo.material.clone(); g.add(halo, halo2);
  return { g, body, cones, pole, foot, halos: [halo, halo2], bottom: drop - h / 2, top: drop + h / 2, r: Math.max(w, h) / 2, env: 0, wave: [0, .5] };
}

function buildListener() {
  const g = new T.Group(), head = new T.Group(), skin = mat('#e0a98c', .65), cloth = mat('#7cd0ff', .85), dark = mat('#1d1517', .45, .3), seat = mat('#a63a35', .8), add = (p, geo, m, x, y, z, rx = 0) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  add(head, new T.SphereGeometry(.105, 40, 28), skin, 0, 0, 0).scale.set(.86, 1.16, 1); add(head, new T.ConeGeometry(.018, .05, 16), skin, 0, -.01, -.112, -Math.PI / 2.4); add(head, new T.SphereGeometry(.109, 40, 20, 0, Math.PI * 2, 0, 1.45), mat('#33201d', .9), 0, .012, .012, .32).scale.set(.9, 1.18, 1.03);
  add(head, new T.TorusGeometry(.118, .009, 12, 48, Math.PI), dark, 0, .02, 0).scale.y = 1.12; for (const s of [-1, 1]) { const c = add(head, new T.CylinderGeometry(.044, .048, .04, 32), dark, s * .108, 0, 0); c.rotation.z = Math.PI / 2; const r = add(head, new T.TorusGeometry(.036, .005, 10, 32), mat('#ff6b57', .4), s * .13, 0, 0); r.rotation.y = Math.PI / 2; }
  add(g, new T.CylinderGeometry(.045, .055, .12, 20), skin, 0, -.15, .01); add(g, new T.CapsuleGeometry(.15, .26, 8, 28), cloth, 0, -.42, .03).scale.set(1.25, 1, .8);
  for (const s of [-1, 1]) { add(g, new T.CapsuleGeometry(.05, .26, 6, 16), cloth, s * .23, -.42, .0, .25); add(g, new T.CapsuleGeometry(.065, .36, 6, 16), mat('#2c2a3a', .9), s * .1, -.68, -.2, Math.PI / 2); add(g, new T.CapsuleGeometry(.05, .36, 6, 16), mat('#2c2a3a', .9), s * .1, -.92, -.42); }
  const chair = new T.Group(); add(chair, new RoundedBoxGeometry(.66, .16, .6, 5, .06), seat, 0, -.8, -.02); add(chair, new RoundedBoxGeometry(.66, .74, .16, 5, .07), seat, 0, -.48, .3, .14); for (const s of [-1, 1]) add(chair, new RoundedBoxGeometry(.12, .3, .6, 5, .05), seat, s * .37, -.68, .02); g.add(chair);
  const leg = new T.Mesh(new T.CylinderGeometry(.03, .03, 1, 16), dark), foot = new T.Mesh(new T.CylinderGeometry(.26, .28, .03, 40), dark); leg.castShadow = foot.castShadow = true; g.add(head);
  return { g, head, leg, foot };
}

export class Stage {
  constructor(box, on) {
    this.box = box; this.on = on; this.items = new Map(); const r = this.r = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.__test }); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.setPixelRatio(Math.min(2, devicePixelRatio)); box.prepend(r.domElement);
    const s = this.s = new T.Scene(); s.background = new T.Color('#3b0f16'); const pm = new T.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), .04).texture; s.environmentIntensity = .38; pm.dispose();
    this.cam = new T.PerspectiveCamera(42, 1, .05, 200); this.c = new OrbitControls(this.cam, r.domElement); Object.assign(this.c, { enableDamping: true, dampingFactor: .12, maxPolarAngle: 1.62, minDistance: .4 }); this.c.addEventListener('change', () => this.touch());
    s.add(new T.HemisphereLight('#ffe6d8', '#4a1c22', .9)); this.sun = new T.SpotLight('#fff0df', 90, 0, .95, .6, 1.4); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -.0004; this.sun.shadow.normalBias = .02; s.add(this.sun, this.sun.target);
    this.room = new T.Group(); s.add(this.room); this.me = buildListener(); this.me.g.userData.pick = 'listener'; s.add(this.me.g, this.me.leg, this.me.foot);
    const glow = (c, o = .95) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false }), top = m => { m.renderOrder = 9; return m; };
    this.ring = new T.Mesh(new T.RingGeometry(.3, .325, 64), glow('#ffffff', .8)); this.ring.rotation.x = -Math.PI / 2;
    this.lift = new T.Group(); this.lift.userData.pick = 'lift'; for (const k of [1, -1]) { const a = top(new T.Mesh(new T.ConeGeometry(.055, .13, 24), glow('#ffffff'))); a.position.y = k * .12; a.rotation.x = k < 0 ? Math.PI : 0; this.lift.add(a); } this.lift.add(top(new T.Mesh(new T.CylinderGeometry(.012, .012, .2, 8), glow('#ffffff')))); const fat = new T.Mesh(new T.CylinderGeometry(.11, .11, .44, 8), new T.MeshBasicMaterial({ visible: false })); this.lift.add(fat);
    this.aim = top(new T.Mesh(new T.SphereGeometry(.06, 20, 14), glow('#ffffff'))); this.aim.userData.pick = 'aim';
    this.wedge = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: .16, side: T.DoubleSide, depthWrite: false })); this.drop = new T.Line(new T.BufferGeometry(), new T.LineDashedMaterial({ color: '#fff', dashSize: .06, gapSize: .05, transparent: true, opacity: .6 }));
    this.link = new T.Line(new T.BufferGeometry(), new T.LineDashedMaterial({ color: '#fff', dashSize: .09, gapSize: .07, transparent: true, opacity: .45 })); this.echo = new T.Group(); this.tools = new T.Group(); this.tools.add(this.ring, this.lift, this.aim, this.wedge, this.drop, this.link, this.echo); s.add(this.tools);
    this.labels = document.createElement('div'); this.labels.className = 'labels'; box.append(this.labels); this.showEcho = false; this.showNames = true; this.ray = new T.Raycaster(); this.t = 0;
    new ResizeObserver(() => this.fit()).observe(box); this.pointer(); this.loop = this.loop.bind(this); if (!window.__still) requestAnimationFrame(this.loop);
  }
  touch(ms = 400) { this.awake = Math.max(this.awake || 0, performance.now() + ms); }
  fit() { const { clientWidth: w, clientHeight: h } = this.box; if (!w || !h) return; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.fov = w / h < 1.1 ? 56 : 42; this.cam.updateProjectionMatrix(); this.touch(); if (!this.viewed) { this.viewed = true; this.view('corner', true); } }

  update(state, selected) {
    this.state = state; this.sel = selected; const rk = JSON.stringify(state.room); if (rk !== this.rk) { const first = !this.rk, size = [state.room.w, state.room.d, state.room.h].join(); this.rk = rk; this.buildRoom(state.room); if (!first && size !== this.size && !this.seat) this.view('corner'); this.size = size; }
    const ids = new Set(state.speakers.map(s => s.id)); for (const [id, i] of this.items) if (!ids.has(id)) this.remove(id, i);
    for (const s of state.speakers) { const look = s.type + s.color; let i = this.items.get(s.id); if (i && i.look !== look) { this.remove(s.id, i); i = null; } if (!i) { i = buildSpeaker(s); i.look = look; i.g.userData.pick = s.id; this.s.add(i.g, i.pole, i.foot); i.label = document.createElement('button'); i.label.onclick = () => this.on.select(s.id); this.labels.append(i.label); this.items.set(s.id, i); } i.s = s; i.label.style.setProperty('--c', s.color); }
    this.place(); this.touch();
  }
  remove(id, i) { this.s.remove(i.g, i.pole, i.foot); i.g.traverse(o => o.geometry?.dispose()); i.label.remove(); this.items.delete(id); }
  buildRoom(r) {
    this.room.traverse(o => { o.geometry?.dispose(); }); this.room.clear(); const wall = (k, w, h, p, rx, ry, n) => {
      const { t, m } = surface(r[k]), tex = t.clone(); tex.repeat.set(w / m, h / m); tex.needsUpdate = true; const open = r[k] === 'open', o = new T.Mesh(new T.PlaneGeometry(w, h), mat('#ffffff', r[k] === 'glass' ? .1 : .92, 0, { map: tex, transparent: open || r[k] === 'glass', opacity: open ? .1 : r[k] === 'glass' ? .55 : 1 })); o.position.copy(p); o.rotation.set(rx, ry, 0); o.receiveShadow = !open; o.userData = { n, p }; this.room.add(o);
      const e = new T.LineSegments(new T.EdgesGeometry(o.geometry), new T.LineBasicMaterial({ color: '#f8ebe4', transparent: true, opacity: .1 })); e.position.copy(p); e.rotation.copy(o.rotation); e.userData = o.userData; this.room.add(e); };
    const { w, d, h } = r; wall('floor', w, d, V(), -Math.PI / 2, 0, V(0, 1, 0)); wall('ceiling', w, d, V(0, h, 0), Math.PI / 2, 0, V(0, -1, 0)); wall('left', d, h, V(-w / 2, h / 2, 0), 0, Math.PI / 2, V(1, 0, 0)); wall('right', d, h, V(w / 2, h / 2, 0), 0, -Math.PI / 2, V(-1, 0, 0)); wall('front', w, h, V(0, h / 2, -d / 2), 0, 0, V(0, 0, 1)); wall('back', w, h, V(0, h / 2, d / 2), 0, Math.PI, V(0, 0, -1));
    const grid = new T.GridHelper(1, 1); this.room.remove(grid); const pts = []; for (let x = Math.ceil(-w / 2); x <= w / 2; x++) pts.push(x, .004, -d / 2, x, .004, d / 2); for (let z = Math.ceil(-d / 2); z <= d / 2; z++) pts.push(-w / 2, .004, z, w / 2, .004, z); this.room.add(new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pts, 3)), new T.LineBasicMaterial({ color: '#fff', transparent: true, opacity: .07 })));
    const k = Math.max(w, d); this.sun.position.set(w * .22, Math.max(h * 1.9, k * .95), d * .3); this.sun.intensity = 34 * k ** 1.25 / 4; this.sun.target.position.set(0, 0, 0); this.sun.angle = Math.min(1.1, Math.atan(k * .85 / this.sun.position.y)); this.sun.shadow.camera.far = k * 4; this.sun.shadow.camera.updateProjectionMatrix?.();
  }
  place() {
    const { state: st } = this, me = st.listener, L = this.me; L.g.position.set(me.x, me.y, me.z); L.head.rotation.y = me.yaw * Math.PI / 180; const under = me.y - .88; L.leg.visible = L.foot.visible = under > .05; L.leg.position.set(me.x, under / 2, me.z); L.leg.scale.y = Math.max(.01, under); L.foot.position.set(me.x, .016, me.z);
    for (const s of st.speakers) { const i = this.items.get(s.id); if (!i) continue; const p = poseAt(s, this.t, me, st.room), a = aimOf(s, p, me); i.p = p; i.a = a; i.g.position.set(p.x, p.y, p.z); i.body.rotation.set(0, 0, 0); const flat = s.autoAim && ['tower', 'sub', 'horn'].includes(s.type), yaw = Math.atan2(a[0], a[2]), pitch = flat ? 0 : Math.asin(clamp(a[1], -1, 1)); i.g.rotation.set(-pitch, yaw, 0, 'YXZ');
      const gap = p.y + i.bottom, hang = s.type === 'ceiling' || p.y > st.room.h * .68, up = st.room.h - p.y - i.top; i.pole.visible = hang ? up > .06 && st.room.ceiling !== 'open' : gap > .05; i.foot.visible = !hang && gap > .05; if (hang) { i.pole.scale.set(.6, Math.max(.01, up), .6); i.pole.position.set(p.x, st.room.h - up / 2, p.z); } else { i.pole.scale.set(1, Math.max(.01, gap), 1); i.pole.position.set(p.x, gap / 2, p.z); i.foot.position.set(p.x, .012, p.z); } }
    const i = this.items.get(this.sel), T0 = this.tools; T0.visible = !!i || this.sel === 'listener'; if (!T0.visible) return; const p = i ? i.p : me, col = i ? i.s.color : '#7cd0ff'; this.ring.position.set(p.x, .012, p.z); this.ring.material.color.set(col); const big = i ? Math.max(.3, i.r * .9) : .42; this.ring.scale.setScalar(big / .3); this.lift.position.set(p.x, p.y + (i ? i.top + .26 : .42), p.z); this.lift.children.forEach(o => o.material.color?.set(col));
    const line = (o, pts) => { o.geometry.dispose(); o.geometry = new T.BufferGeometry().setFromPoints(pts); o.computeLineDistances?.(); }; line(this.drop, [V(p.x, p.y, p.z), V(p.x, .01, p.z)]); this.drop.visible = true; this.link.visible = this.wedge.visible = !!i && !this.seat; this.aim.visible = !!i && !i.s.autoAim; for (const o of this.echo.children) { o.geometry.dispose(); o.material.dispose(); } this.echo.clear(); if (!i) return;
    line(this.link, [V(p.x, p.y, p.z), V(me.x, me.y, me.z)]); this.aim.position.set(p.x + i.a[0] * .75, p.y + i.a[1] * .75, p.z + i.a[2] * .75); this.aim.material.color.set(col);
    const half = Math.min(179, i.s.width / 2) * Math.PI / 180, R = Math.min(1.5, bearing(p, me).r * .7), key = half.toFixed(3) + R.toFixed(2); if (key !== this.wk) { this.wk = key; this.wedge.geometry.dispose(); this.wedge.geometry = new T.CircleGeometry(R, 48, -half, half * 2).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2); } this.wedge.position.set(p.x, p.y, p.z); this.wedge.rotation.set(-Math.asin(clamp(i.a[1], -1, 1)), Math.atan2(i.a[0], i.a[2]), 0, 'YXZ'); this.wedge.material.color.set(col);
    if (this.showEcho) for (const q of paths(st.room, me, p, 1)) if (q.hits.length && st.room[q.hits[0]] !== 'open') { const a = V(q.x, q.y, q.z), b = V(me.x, me.y, me.z), k = { left: ['x', -st.room.w / 2], right: ['x', st.room.w / 2], floor: ['y', 0], ceiling: ['y', st.room.h], front: ['z', -st.room.d / 2], back: ['z', st.room.d / 2] }[q.hits[0]], f = (k[1] - a[k[0]]) / (b[k[0]] - a[k[0]] || 1e-6), hit = a.clone().lerp(b, f); this.echo.add(new T.Line(new T.BufferGeometry().setFromPoints([V(p.x, p.y, p.z), hit, b]), new T.LineBasicMaterial({ color: '#ffe3b8', transparent: true, opacity: .55 }))); const dot = new T.Mesh(new T.SphereGeometry(.035, 12, 8), new T.MeshBasicMaterial({ color: '#ffe3b8' })); dot.position.copy(hit); this.echo.add(dot); }
  }
  view(name, instant) {
    const { room: r, listener: m } = this.state || { room: { w: 6, d: 7, h: 3 }, listener: { x: 0, y: 1.2, z: 0, yaw: 0 } }; this.seat = name === 'seat'; const k = Math.max(r.w, r.d * .86), wide = Math.max(1, 1.25 / this.cam.aspect), y = m.yaw * Math.PI / 180;
    const [p, t] = { corner: [V(k * .5, k * .74, k * 1.02).multiplyScalar(wide), V(0, r.h * .2, r.d * .02)], top: [V(0, k * 1.62 * wide, .01), V(0, 0, 0)], front: [V(0, r.h * .55, k * 1.55 * wide), V(0, r.h * .42, 0)], seat: [V(m.x + Math.sin(y) * .02, m.y + .06, m.z + Math.cos(y) * .02), V(m.x - Math.sin(y) * .5, m.y + .06, m.z - Math.cos(y) * .5)] }[name];
    this.c.minDistance = this.seat ? .1 : .6; this.c.enablePan = this.c.enableZoom = !this.seat; this.c.maxPolarAngle = this.seat ? 2.6 : 1.62; this.c.rotateSpeed = this.seat ? -.35 : 1; this.me.g.visible = !this.seat; this.me.leg.visible = !this.seat; if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.cam.position.copy(p); this.c.target.copy(t); this.c.update(); this.fly = null; } else this.fly = { p0: this.cam.position.clone(), t0: this.c.target.clone(), p, t, at: performance.now() }; this.touch(900); if (this.state) this.place();
  }
  hit(e) {
    const b = this.r.domElement.getBoundingClientRect(); this.ray.setFromCamera({ x: (e.clientX - b.left) / b.width * 2 - 1, y: 1 - (e.clientY - b.top) / b.height * 2 }, this.cam);
    const tools = this.tools.visible ? [this.lift, this.aim].filter(o => o.visible) : []; for (const set of [tools, [...[...this.items.values()].map(i => i.g), ...(this.seat ? [] : [this.me.g])]]) { const h = this.ray.intersectObjects(set, true).find(h => h.object.type === 'Mesh' && !h.object.material.transparent || set === tools); if (h) { let o = h.object; while (o && !o.userData.pick) o = o.parent; if (o) return { pick: o.userData.pick, point: h.point }; } } return null;
  }
  pointer() {
    const el = this.r.domElement; let d = null; const plane = new T.Plane(), at = V();
    el.addEventListener('pointerdown', e => { if (e.button) return; const h = this.hit(e); this.downAt = [e.clientX, e.clientY]; if (!h) return; const tool = h.pick === 'lift' || h.pick === 'aim', id = tool ? this.sel : h.pick; if (!tool) this.on.select(id);
      const o = id === 'listener' ? this.state.listener : this.items.get(id)?.p; if (!o) return; d = { id, kind: tool ? h.pick : 'move', o: V(o.x, o.y, o.z), from: h.point.clone(), moved: false }; if (d.kind === 'move') plane.setFromNormalAndCoplanarPoint(V(0, 1, 0), h.point); else if (d.kind === 'lift') { const n = this.cam.getWorldDirection(V()); n.y = 0; plane.setFromNormalAndCoplanarPoint(n.lengthSq() < .01 ? V(0, 0, 1) : n.normalize(), h.point); } else plane.setFromNormalAndCoplanarPoint(V(0, 1, 0), h.point);
      if (d.kind === 'move' && Math.abs(this.ray.ray.direction.y) < .12) { d.kind = 'face'; const n = this.cam.getWorldDirection(V()); plane.setFromNormalAndCoplanarPoint(n, h.point); } this.c.enabled = false; el.setPointerCapture(e.pointerId); }, true);
    el.addEventListener('pointermove', e => { if (!d) { if (!e.buttons) { const h = this.hit(e); el.style.cursor = h ? h.pick === 'lift' ? 'ns-resize' : 'grab' : ''; if (this.hover !== h?.pick) { this.hover = h?.pick; this.touch(60); } } return; }
      this.hit(e); if (!this.ray.ray.intersectPlane(plane, at)) return; const v = at.clone().sub(d.from); if (!d.moved && Math.hypot(e.clientX - this.downAt[0], e.clientY - this.downAt[1]) < 3) return; d.moved = true; el.style.cursor = 'grabbing';
      if (d.kind === 'aim') { const p = this.items.get(d.id).p; this.on.aim(d.id, Math.round(Math.atan2(at.x - p.x, at.z - p.z) * 180 / Math.PI)); } else if (d.kind === 'lift') this.on.move(d.id, d.o.x, d.o.y + v.y, d.o.z); else if (d.kind === 'face') this.on.move(d.id, d.o.x + v.x, d.o.y + v.y, d.o.z + v.z); else this.on.move(d.id, d.o.x + v.x, d.o.y, d.o.z + v.z); });
    const up = e => { if (d) { this.c.enabled = true; el.style.cursor = ''; if (d.moved) this.on.moved?.(d.id); d = null; } else if (this.downAt && e.type === 'pointerup' && Math.hypot(e.clientX - this.downAt[0], e.clientY - this.downAt[1]) < 4) this.on.select(null); this.downAt = null; }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  loop(now) { requestAnimationFrame(this.loop); if (document.hidden) return; const dt = Math.min(.05, (now - (this.last || now)) / 1000); this.last = now; const live = this.on.frame?.(); if (!live && now > (this.awake || 0) && !this.fly) return; this.draw(now, dt); }
  draw(now, dt) {
    if (!this.state) return; if (this.fly) { const f = this.fly, k = clamp((now - f.at) / 650, 0, 1), q = 1 - (1 - k) ** 3; this.cam.position.lerpVectors(f.p0, f.p, q); this.c.target.lerpVectors(f.t0, f.t, q); if (k === 1) this.fly = null; } this.c.update();
    if (this.state.speakers.some(s => s.motion.kind !== 'still')) this.place(); const eye = this.cam.position; for (const o of this.room.children) if (o.userData.n) o.visible = o.userData.n.dot(eye.clone().sub(o.userData.p)) > 0;
    const { clientWidth: w, clientHeight: h } = this.box, q = V(); for (const [id, i] of this.items) {
      const l = this.on.level?.(id) || 0, x = Math.min(1, l * 3.2); i.env = Math.max(x, i.env - dt * 2.2); if (i.env > .01) this.touch(120); for (const c of i.cones) c.k.position.z = c.z + i.env * c.r * .16;
      i.halos.forEach((o, k) => { i.wave[k] = (i.wave[k] + dt * 1.1) % 1; const u = i.wave[k]; o.position.z = TYPES[i.s.type].size[2] / 2 + .02 + u * .7; o.scale.setScalar(i.r * (.5 + u * .8)); o.material.opacity = i.env * .5 * (1 - u) * (i.s.mute ? 0 : 1); o.visible = o.material.opacity > .01; });
      q.set(i.p.x, i.p.y + i.top + (id === this.sel ? .52 : .12), i.p.z).project(this.cam); const show = q.z < 1 && (this.showNames || id === this.sel || id === this.hover) && Math.abs(q.x) < 1.05 && Math.abs(q.y) < 1.05; i.label.hidden = !show; if (show) { i.label.style.transform = `translate(-50%,-100%) translate(${((q.x + 1) / 2 * w).toFixed(1)}px,${((1 - q.y) / 2 * h).toFixed(1)}px)`; i.label.style.zIndex = id === this.sel ? 999 : Math.round((1 - q.z) * 5000); const b = bearing(i.p, { ...this.state.listener, yaw: 0 }), a = Math.round(-b.az), txt = id === this.sel ? `${i.s.name} · ${b.r.toFixed(1)} m · ${Math.abs(a) < 3 ? 'ahead' : Math.abs(a) > 177 ? 'behind' : Math.abs(a) + '° ' + (a < 0 ? 'left' : 'right')}` : i.s.name; if (i.txt !== txt) i.label.textContent = i.txt = txt; const cl = (id === this.sel ? 'on ' : '') + (i.s.mute ? 'off' : ''); if (i.label.className !== cl) i.label.className = cl; }
    } this.r.render(this.s, this.cam);
  }
}
