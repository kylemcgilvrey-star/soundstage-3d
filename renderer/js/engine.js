// Builds the sound graph. The same Room class drives live playback and song export, so the file matches what you hear.
import { trace, drawIR, directIR, tailIR, bearing, face, RATE, loudAt } from './brir.js';
import { driveOf, heardAt, earTone, USUAL } from './amp.js'; import { apart } from './head.js'; import { responseOf, powerOf, punchOf, stockSubs, carry } from './speakers.js';
import { partsOf, missingParts } from './feeds.js'; import { changedSub } from './sub.js'; import { rangesOf, toneFor, lessBass, toneFilter } from './tone.js';
export const dB = v => 10 ** (v / 20);
export const HEADROOM = .56;
export const BANDS = [[90, 'lowshelf'], [350, 'peaking'], [1200, 'peaking'], [3800, 'peaking'], [9000, 'highshelf']];
const Q8 = [-5.85, -4.43, -.91, 8.17], Q4 = [-5.33, 2.32];      // in dB: two filters with these make one flat, steep 24 dB-per-octave slope

// Where a moving speaker is at a given moment of the song.
export function poseAt(s, t, me, room) {
  const m = s.motion; let { x, y, z } = s;
  if (m && m.kind !== 'still') {
    const w = 2 * Math.PI * m.speed / 60 * t, k = m.size;
    if (m.kind === 'circle' || m.kind === 'circleBack') { const dx = x - me.x, dz = z - me.z, a = m.kind === 'circle' ? w : -w; x = me.x + dx * Math.cos(a) - dz * Math.sin(a); z = me.z + dx * Math.sin(a) + dz * Math.cos(a); }
    else if (m.kind === 'sway') x += Math.sin(w) * k; else if (m.kind === 'bob') y += Math.sin(w) * k;
    else if (m.kind === 'pass') z += Math.sin(w) * k; else if (m.kind === 'eight') { x += Math.sin(w) * k; z += Math.sin(2 * w) * k / 2; }
  }
  if (room.raw) return { x, y, z };
  const lim = (v, a, b) => Math.min(b, Math.max(a, v));
  return { x: lim(x, -room.w / 2 + .15, room.w / 2 - .15), y: lim(y, .1, room.h - .1), z: lim(z, -room.d / 2 + .15, room.d / 2 - .15) };
}
// --- real speakers: a home receiver with 5.1 or 7.1 channels
// Where a receiver's speakers stand, in degrees (left is positive), in the order Windows sends the channels.
export const RECEIVER = {
  8: [['Front left', 30], ['Front right', -30], ['Centre', 0], ['Subwoofer', null], ['Rear left', 142], ['Rear right', -142], ['Side left', 95], ['Side right', -95]],
  6: [['Front left', 30], ['Front right', -30], ['Centre', 0], ['Subwoofer', null], ['Surround left', 112], ['Surround right', -112]],
};
// How loud each real speaker plays a sound that should come from direction az, el. Between two speakers it is shared.
export function panTo(az, el, channels, swap = false) {
  const list = RECEIVER[channels], ring = list.map(([, a], i) => [a, i]).filter(v => v[0] !== null).sort((a, b) => a[0] - b[0]), g = new Array(channels).fill(0); az = ((az + 180) % 360 + 360) % 360 - 180;
  for (let i = 0; i < ring.length; i++) { const [a, x] = ring[i], [b, y] = ring[(i + 1) % ring.length], gap = (b - a + 360) % 360, d = (az - a + 360) % 360; if (d < gap) { const t = d / gap * Math.PI / 2; g[x] = Math.cos(t); g[y] = Math.sin(t); break; } }
  const up = Math.max(0, Math.sin(Math.min(90, Math.abs(el)) * Math.PI / 180) - .35) / .65, n = ring.length, out = g.map((v, i) => list[i][1] === null ? 0 : Math.sqrt((1 - up) * v * v + up / n));      // no speakers overhead, so high sounds come from all around
  if (swap && channels === 8) [out[4], out[5], out[6], out[7]] = [out[6], out[7], out[4], out[5]]; return out;
}
const LFE = dB(-10);      // receivers play this channel 10 dB louder than the rest

// What each of the eight parts adds to the left and right of the original, for comparing. A song's parts simply add back up;
// a game's channels are folded down the way Windows and televisions do it.
const FOLD = [[1, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1], [1, 0, 0, 1, .707, .707, 0, 0, .707, 0, 0, .707, .707, 0, 0, .707]];

// The setup with the room taken away, for hearing only the processed sound: no echoes, no furniture in the way and speakers that add
// nothing of their own. They still sit where you put them. A subwoofer that only repeats the others' bass is left out, because they now play it in full.
const plain = state => {
  const { speakers } = state, low = state.channels ? 3 : 1, bassy = speakers.some(s => s.type !== 'sub' && !s.mute && partsOf(s)[low] > .3);
  return { ...state, plain: true, speakers: bassy ? speakers.map(s => s.type === 'sub' && !s.solo && !changedSub(s) ? { ...s, mute: true } : s) : speakers };
};
// Games mix for speakers at set angles, all equally far away. This gives the spot for each channel's speaker, turned with your seat, as far
// out as the room allows. Used by a button: speakers always play from where they stand in the picture, with or without a room.
export function gameSpots(speakers, me, room) {
  let far = 2.2, out; const fits = s => Math.abs(s.x) <= room.w / 2 - .2 && Math.abs(s.z) <= room.d / 2 - .2; do { out = spots(speakers, me, far); far -= .05; } while (far > .6 && !out.every((s, i) => s === speakers[i] || fits(s))); return out;
}
const spots = (speakers, me, far) => speakers.map(s => {
  const m = partsOf(s), i = m.indexOf(Math.max(...m)), az = RECEIVER[8][i]?.[1]; if (s.type === 'sub' || az === null || m.some((v, k) => k !== i && v > .2 * m[i])) return s;
  const a = az * Math.PI / 180, y = me.yaw * Math.PI / 180, front = far * Math.cos(a), left = far * Math.sin(a); return face({ ...s, x: me.x - front * Math.sin(y) - left * Math.cos(y), y: me.y, z: me.z - front * Math.cos(y) + left * Math.sin(y), motion: { ...s.motion, kind: 'still' } }, me);
});
export const bare = state => { if (!state.raw) return state; const p = plain(state); return { ...p, room: { ...state.room, echo: 0, modes: 0, items: [], raw: true, space: (state.space ?? 40) / 100 } }; };
const moving = s => s.motion && s.motion.kind !== 'still';

class Speaker {
  constructor(room, id) {
    const c = room.ctx, g = (v = 1) => new GainNode(c, { gain: v }); this.room = room; this.id = id; this.slots = []; this.key = '';
    this.feeds = Array.from({ length: 8 }, () => g(0)); this.sum = new GainNode(c, { channelCount: 1, channelCountMode: 'explicit' });
    this.feeds.forEach((n, i) => { room.split.connect(n, i); n.connect(this.sum); });
    const f = type => new BiquadFilterNode(c, { type }); this.hp = [f('highpass'), f('highpass')]; this.lp = [f('lowpass'), f('lowpass')];
    
    this.eq = BANDS.map(([fr, type]) => new BiquadFilterNode(c, { type, frequency: fr, Q: type === 'peaking' ? .8 : 0 })); this.shape = Array.from({ length: 4 }, () => f('peaking'));
    this.lag = new DelayNode(c, { maxDelayTime: .5, delayTime: 0 }); this.vol = g(0); this.meter = room.live ? new AnalyserNode(c, { fftSize: 512, smoothingTimeConstant: 0 }) : null;
    this.push = room.real ? null : new AudioWorkletNode(c, 'driver', { channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1] });
    this.chain = [this.sum, ...this.hp, ...this.lp, ...this.shape, ...this.eq, ...(this.push ? [this.push] : []), this.lag, this.vol]; this.chain.reduce((a, b) => (a.connect(b), b));
    this.wash = g(1); this.dull = new BiquadFilterNode(c, { type: 'highshelf', frequency: 2500 }); if (!room.real) { this.late = new DelayNode(c, { maxDelayTime: .7 }); this.vol.connect(this.dull).connect(this.late).connect(this.wash); this.wash.connect(room.send); } if (this.meter) this.vol.connect(this.meter);
  }
  set(s, mix, gain, T, plain, amp) {
    const c = this.room.ctx, to = (p, v) => this.fresh ? p.setTargetAtTime(v, c.currentTime, T) : (p.value = v), nyq = c.sampleRate / 2 - 100;
    this.feeds.forEach((n, i) => to(n.gain, mix[i]));
    const all = responseOf(s, plain); [...this.hp, ...this.lp, ...this.shape].forEach((n, i) => { const [type, hz, q, gain] = all[i]; if (n.type !== type) n.type = type; to(n.frequency, Math.min(nyq, hz)); to(n.Q, q); to(n.gain, gain); });
    this.eq.forEach((n, i) => to(n.gain, s.eq[i]));
    if (this.push) { const { drive, low, heat } = plain || amp === null ? { drive: 0, low: 80, heat: 0 } : driveOf(s, amp), p = this.push.parameters; to(p.get('drive'), drive); p.get('low').value = low; p.get('heat').value = heat; }
    to(this.lag.delayTime, s.delay / 1000); to(this.vol.gain, gain * (s.flip ? -1 : 1)); this.fresh = true;
  }
  // Swap in a new impulse response. The new one runs silently until its echoes have built up, then the two crossfade.
  place(ir, wait = 0) {
    const c = this.room.ctx, now = c.currentTime, buf = new AudioBuffer({ length: ir[0].length, numberOfChannels: 2, sampleRate: RATE }); buf.copyToChannel(ir[0], 0); buf.copyToChannel(ir[1], 1);
    const conv = new ConvolverNode(c, { disableNormalization: true, buffer: buf }), out = new GainNode(c, { gain: this.slots.length ? 0 : 1 });
    const far = wait ? new DelayNode(c, { maxDelayTime: .7, delayTime: wait / RATE }) : null; if (far) this.vol.connect(far).connect(conv); else this.vol.connect(conv); conv.connect(out).connect(this.room.sum); const a = now + .045, b = a + .055;
    if (this.slots.length) {
      out.gain.setValueAtTime(0, a); out.gain.linearRampToValueAtTime(1, b);
      const old = this.slots.at(-1); old.out.gain.setValueAtTime(1, Math.max(a, old.full)); old.out.gain.linearRampToValueAtTime(0, Math.max(b, old.full + .055)); old.end = Math.max(b, old.full + .055);
    }
    this.slots.push({ conv, out, far, full: this.slots.length ? b : now });
    while (this.slots.length > 1 && this.slots[0].end !== undefined && this.slots[0].end < now - .05) this.drop(this.slots.shift());
  }
  // While your head is followed, the straight sound has two short filters of its own that take turns. Each new one is ready in
  // about 10 ms, so it can keep up with a camera. Returns false if the last change is still fading in.
  turn(head, state) {
    const c = this.room.ctx, now = c.currentTime; if (now < (this.idle || 0)) return false; const first = !this.pair, { ir, wait } = directIR(this.room.ears, this.tr, state.listener.yaw, state.phones.head / 100, head);
    this.pair ||= [0, 1].map(() => { const far = new DelayNode(c, { maxDelayTime: .7, channelCount: 1, channelCountMode: 'explicit' }), conv = new ConvolverNode(c, { disableNormalization: true }), out = new GainNode(c, { gain: 0 }); this.vol.connect(far).connect(conv).connect(out).connect(this.room.sum); return { far, conv, out }; });
    const [old, next] = this.pair, buf = new AudioBuffer({ length: ir[0].length, numberOfChannels: 2, sampleRate: RATE }); buf.copyToChannel(ir[0], 0); buf.copyToChannel(ir[1], 1); next.far.delayTime.value = wait / RATE; next.conv.buffer = buf;
    const a = now + (first ? .045 : .01), b = a + (first ? .055 : .016), fade = (p, x, y) => { p.cancelScheduledValues(0); p.setValueAtTime(x, now); p.setValueAtTime(x, a); p.linearRampToValueAtTime(y, b); };
    fade(next.out.gain, 0, 1); if (!first) fade(old.out.gain, 1, 0); this.pair.reverse(); this.idle = b + .002; this.turned = head; return true;
  }
  unturn() {
    const p = this.pair; if (!p) return; this.pair = null; const c = this.room.ctx, a = Math.max(c.currentTime + .045, this.idle || 0), g = p[0].out.gain; g.setValueAtTime(1, a); g.linearRampToValueAtTime(0, a + .055); this.idle = 0; setTimeout(() => this.dropPair(p), 400);
  }
  dropPair(p) { for (const q of p) { try { this.vol.disconnect(q.far); } catch { /* the speaker is gone already */ } q.far.disconnect(); q.conv.disconnect(); q.out.disconnect(); } }
  // The same for real speakers: only the shares change.
  send(gains) { const c = this.room.ctx; this.pan ||= gains.map((_, i) => { const n = new GainNode(c, { gain: 0, channelCount: 1, channelCountMode: 'explicit' }); this.vol.connect(n).connect(this.room.bus, 0, i); return n; }); this.pan.forEach((n, i) => { if (this.panned) n.gain.setTargetAtTime(gains[i], c.currentTime, .03); else n.gain.value = gains[i]; }); this.panned = true; }
  drop(s) { this.vol.disconnect(s.far || s.conv); s.far?.disconnect(); s.conv.disconnect(); s.out.disconnect(); }
  free() { this.push?.port.postMessage(0); this.wash.disconnect(); this.dull.disconnect(); this.late?.disconnect(); this.pan?.forEach(n => n.disconnect()); this.feeds.forEach((n, i) => { this.room.split.disconnect(n, i); n.disconnect(); }); this.chain.forEach(n => n.disconnect()); this.slots.forEach(s => { s.far?.disconnect(); s.conv.disconnect(); s.out.disconnect(); }); if (this.pair) this.dropPair(this.pair); this.meter?.disconnect(); }
}

export class Room {
  // real: 6 or 8 plays through that many real speakers. Left out, the room is simulated for headphones.
  constructor(ctx, ears, { live = false, limiter = true, real = 0 } = {}) {
    Object.assign(this, { ctx, ears, live, real }); const g = (v = 1, o = {}) => new GainNode(ctx, { gain: v, ...o }), f = (type, frequency, Q = 0) => new BiquadFilterNode(ctx, { type, frequency, Q });
    this.speakers = new Map(); this.input = g(1, { channelCount: 8, channelCountMode: 'explicit', channelInterpretation: 'discrete' });
    const seven = { channelCount: 8, channelCountMode: 'explicit', channelInterpretation: 'discrete' };
    // --- song polish: layer balance, bass, and rebuilt treble
    const s0 = new ChannelSplitterNode(ctx, { numberOfOutputs: 8 }), m0 = new ChannelMergerNode(ctx, { numberOfInputs: 8 }); this.balance = Array.from({ length: 8 }, () => g());
    this.input.connect(s0); this.balance.forEach((n, i) => { s0.connect(n, i); n.connect(m0, 0, i); });
    this.bass = new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 75, ...seven }); this.presence = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 4200, Q: .7, ...seven });
    this.split = new ChannelSplitterNode(ctx, { numberOfOutputs: 8 }); m0.connect(this.bass).connect(this.presence).connect(this.split);
    // Treble rebuild: copy the band just below the cutoff to just above it by multiplying with a steady tone. Nothing but that
    // copy survives the filters, so unlike a distortion-based exciter it adds no harshness.
    const hp = () => new BiquadFilterNode(ctx, { type: 'highpass', ...seven }); this.hxIn = [hp(), hp()]; this.hxOut = [hp(), hp(), hp(), hp()]; this.hx = new GainNode(ctx, { gain: 0, ...seven }); const fold = new GainNode(ctx, { gain: 0, ...seven }); this.hxTone = new OscillatorNode(ctx, { frequency: 5000 }); this.hxTone.connect(fold.gain); this.hxTone.start();
    [this.presence, ...this.hxIn, fold, ...this.hxOut, this.hx, this.split].reduce((a, b) => (a.connect(b), b));
    // --- room
    this.sum = g(); this.send = g(1, { channelCount: 1, channelCountMode: 'explicit' }); this.tails = []; this.tailKey = '';
    // --- original, for comparing
    const s1 = new ChannelSplitterNode(ctx, { numberOfOutputs: 8 }), m1 = new ChannelMergerNode(ctx, { numberOfInputs: 2 }); this.input.connect(s1);
    this.fold = Array.from({ length: 16 }, (_, i) => { const n = g(0); s1.connect(n, i >> 1); n.connect(m1, 0, i & 1); return n; });
    this.dry = g(0); this.wet = g(1); this.auto = g(1); m1.connect(this.dry);
    if (!real) { this.sum.connect(this.auto); this.tones = []; this.setTone(null); }
    if (real) return this.realOut(m1, live, limiter);
    // --- headphones and output
    this.ear = [f('lowshelf', 130), f('highshelf', 7500)]; this.loud = g(); this.pre = g(); this.corr = Array.from({ length: 10 }, () => f('peaking', 1000, 1)); this.tilt = [f('lowshelf', 110), f('highshelf', 7000)]; this.master = g(HEADROOM); this.volume = g();
    const mix = g(); this.dry.connect(mix); [this.wet, ...this.ear, this.loud, mix].reduce((a, b) => (a.connect(b), b)); const tail = [mix, this.pre, ...this.corr, ...this.tilt, this.master];
    if (limiter) tail.push(new AudioWorkletNode(ctx, 'limiter', { channelCount: 2, channelCountMode: 'explicit', outputChannelCount: [2], processorOptions: { channels: 2 } }));      // looks ahead, so peaks are turned down without being bent
    tail.push(this.volume); this.out = tail.reduce((a, b) => (a.connect(b), b));
    if (live) { this.scope = [0, 1].map(() => new AnalyserNode(ctx, { fftSize: 1024 })); const sp = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 }); this.out.connect(sp); this.scope.forEach((a, i) => sp.connect(a, i)); }
  }
  // Everything after the speakers, for a receiver. Each channel stays separate all the way to the sound card.
  realOut(original, live, limiter) {
    const c = this.ctx, n = this.real, wide = { channelCount: n, channelCountMode: 'explicit', channelInterpretation: 'discrete' }, g = (v = 1) => new GainNode(c, { gain: v, ...wide });
    this.bus = new ChannelMergerNode(c, { numberOfInputs: n }); this.auto = g(); this.wet = g(); this.dry = g(0); this.master = g(HEADROOM); this.volume = g(); this.pre = this.tilt = null; this.corr = [];
    this.bus.connect(this.auto).connect(this.wet).connect(this.master); original.connect(this.dry).connect(this.master); let last = this.master;
    if (limiter) last = last.connect(new AudioWorkletNode(c, 'limiter', { ...wide, outputChannelCount: [n], processorOptions: { channels: n } }));
    this.out = last.connect(this.volume); if (live) { this.scope = Array.from({ length: n }, () => new AnalyserNode(c, { fftSize: 1024 })); const sp = new ChannelSplitterNode(c, { numberOfOutputs: n }); this.out.connect(sp); this.scope.forEach((a, i) => sp.connect(a, i)); }
  }
  ramp(p, v, T = .02) { if (this.started) p.setTargetAtTime(v, this.ctx.currentTime, T); else p.value = v; }
  // Bring the whole graph in line with the setup. Cheap when little has changed.
  update(state, t = 0) {
    state = this.state = this.real ? state : bare(state); const { room, listener: me, speakers, song, phones } = state;
    const { vocals: v, bassline: b = 0, drums: d, instruments: i, ambience: a } = song, bal = state.channels ? [i, i, v, b + 6, a, a, d, d] : [v, b, d, d, i, i, a, a];      // the rumble channel is recorded low on purpose. A receiver adds 10 dB, which is too much on headphones
    const fold = FOLD[state.channels ? 1 : 0]; if (this.folded !== fold) { this.folded = fold; this.fold.forEach((n, k) => { n.gain.value = fold[k]; }); } this.balance.forEach((n, i) => this.ramp(n.gain, dB(bal[i])));
    this.ramp(this.bass.gain, song.bass); this.ramp(this.presence.gain, song.clarity);
    const fc = Math.min(18500, song.cutoff || 15000), shift = Math.min(6000, fc * .36); this.ramp(this.hxTone.frequency, shift); this.hxIn.forEach((n, i) => { this.ramp(n.frequency, fc - shift); n.Q.value = Q4[i]; }); this.hxOut.forEach((n, i) => { this.ramp(n.frequency, fc * .985); n.Q.value = Q8[i]; }); this.ramp(this.hx.gain, song.highs / 100 * 2.4);
    const seen = new Set(speakers.map(s => s.id)); for (const [id, sp] of this.speakers) if (!seen.has(id)) { sp.free(); this.speakers.delete(id); }
    const solo = speakers.some(s => s.solo), T = .02;
    for (const s of speakers) { let n = this.speakers.get(s.id); if (!n) this.speakers.set(s.id, n = new Speaker(this, s.id)); n.set(s, partsOf(s), s.mute || (solo && !s.solo) ? 0 : dB(s.vol + punchOf(s)), T, state.plain, state.amp === undefined ? 0 : state.amp); }
    this.tick(t);
    if (this.real) { this.ramp(this.volume.gain, this.live ? (state.volume / 100) ** 2 : 1); this.ramp(this.wet.gain, state.compare ? 0 : 1, .03); this.ramp(this.dry.gain, state.compare ? 1 : 0, .03); this.started = true; return; }
    const tk = JSON.stringify([room.w, room.d, room.h, room.left, room.right, room.floor, room.ceiling, room.front, room.back, room.echo, room.modes, room.items, room.raw]);
    if ((state.autoTone || null) !== this.toneSet) this.setTone(state.autoTone || null);
    if (tk !== this.tailKey) { this.tailKey = tk; this.setTail(tailIR(room)); }
    if (state.amp !== null) { const was = levelAt({ ...state, amp: 0 }), now = was + (state.amp || 0), t = earTone(now); this.ramp(this.loud.gain, dB(heardAt(now) - heardAt(was)), .04); this.ramp(this.ear[0].gain, t.bass, .04); this.ramp(this.ear[1].gain, t.treble, .04); }
    const hp = phones.fix ? this.headphones?.[phones.model] : null; this.ramp(this.pre.gain, dB(hp ? Math.max(hp.pre, -9) : 0));
    this.corr.forEach((n, i) => { const b = hp?.f?.[i]; if (b) { n.type = b[0]; n.frequency.value = b[1]; n.Q.value = b[3]; } this.ramp(n.gain, b ? b[2] : 0); });
    this.ramp(this.tilt[0].gain, phones.bass); this.ramp(this.tilt[1].gain, phones.treble);
    this.ramp(this.volume.gain, this.live ? (state.volume / 100) ** 2 : 1); this.ramp(this.wet.gain, state.compare ? 0 : 1, .03); this.ramp(this.dry.gain, state.compare ? 1 : 0, .03); this.started = true;
  }
  // Re-place any speaker whose position, aim or surroundings changed. Called ten times a second while things move.
  tick(t) {
    this.clock = t; const began = performance.now(), state = this.state, { room, listener: me, speakers, phones } = state, place = JSON.stringify([room, me.x, me.y, me.z, phones.ears, state.swapBack]), turn = me.yaw.toFixed(1) + '/' + phones.head, waited = s => this.speakers.get(s.id)?.next || 0;
    for (const s of this.live ? [...speakers].sort((a, b) => waited(a) - waited(b)) : speakers) {
      const p = poseAt(s, t, me, room), at = [p.x.toFixed(3), p.y.toFixed(3), p.z.toFixed(3), s.type, s.box, s.width, s.autoAim ? 'a' : s.yaw + '/' + s.pitch, place].join(), key = turn + at, n = this.speakers.get(s.id);
      if (!n || n.key === key) continue;
      if (this.real) { n.key = key; const b = bearing(p, me), near = loudAt(Math.max(.3, b.r)); n.send(s.type === 'sub' ? RECEIVER[this.real].map(([, a]) => a === null ? LFE * near : 0) : panTo(b.az, b.el, this.real, state.swapBack).map(v => v * near)); continue; }
      if (this.live && n.slots.length && (n.next > this.ctx.currentTime || performance.now() - began > 25)) { this.pending = true; continue; }      // many at once are spread out, so the picture stays smooth
      n.key = key; n.next = this.ctx.currentTime + .09;
      // Turning on the spot changes nothing about how sound travels. And while you walk, the rays of half a metre ago still do.
      if (n.at !== at || !n.tr) { const o = n.tr?.shot?.me, near = this.walking && o && n.from === `${p.x},${p.y},${p.z}` && Math.hypot(o.x - me.x, o.y - me.y, o.z - me.z) < .5; n.tr = trace(this.ears, room, me, s, p, near ? n.tr : null); n.at = near ? '' : at; n.from = `${p.x},${p.y},${p.z}`; }
      for (const [param, v] of [[n.wash.gain, n.tr.wash], [n.dull.gain, n.tr.dull], [n.late.delayTime, (n.tr.wait || 0) / RATE]]) if (n.slots.length) param.setTargetAtTime(v, this.ctx.currentTime, .05); else param.value = v;
      n.place(drawIR(this.ears, n.tr, me.yaw, phones.head / 100, this.head, this.head ? 'echo' : 'all'), n.tr.wait); n.echoFor = this.head; if (this.head) { if (!n.turn(this.head, state)) n.turned = null; } else n.unturn();
    }
  }
  // While you walk, the sound is kept quick. When you stop, every speaker is worked out properly once more.
  walk(on) { this.walking = on; if (!on) { for (const n of this.speakers.values()) if (!n.at) n.key = ''; this.pending = true; } }
  // How your head is turned, as a matrix from head.js, or null when it isn't followed. The straight sound of every speaker follows
  // at once. Echoes are more work and matter less, so they catch up a few speakers at a time.
  look(head) {
    if (this.real) return; const was = this.head; this.head = head; if (!this.state) return;
    if (!was !== !head) { for (const n of this.speakers.values()) { n.key = ''; n.next = 0; } this.tick(this.clock || 0); return; } if (!head) return;
    const { listener: me, phones } = this.state, late = [], now = this.ctx.currentTime;
    for (const n of this.speakers.values()) { if (!n.tr) continue; if (!n.turned || apart(n.turned, head) > .25) n.turn(head, this.state); if (n.echoFor && n.next <= now && apart(n.echoFor, head) > 2.5) late.push(n); }
    for (const n of late.sort((a, b) => a.next - b.next).slice(0, Math.ceil(this.speakers.size / 4))) { n.next = now + .09; n.echoFor = head; n.place(drawIR(this.ears, n.tr, me.yaw, phones.head / 100, head, 'echo'), n.tr.wait); }
  }
  get anyMoving() { return this.state?.speakers.some(moving); }
  setTail(ir) {
    const c = this.ctx, buf = new AudioBuffer({ length: ir[0].length, numberOfChannels: 2, sampleRate: RATE }); buf.copyToChannel(ir[0], 0); buf.copyToChannel(ir[1], 1);
    const conv = new ConvolverNode(c, { disableNormalization: true, buffer: buf }), out = new GainNode(c, { gain: this.started ? 0 : 1 }); this.send.connect(conv).connect(out).connect(this.sum);
    if (this.started) { out.gain.setTargetAtTime(1, c.currentTime + .05, .08); for (const o of this.tails) { o.out.gain.cancelScheduledValues(0); o.out.gain.setTargetAtTime(0, c.currentTime + .05, .08); } const old = this.tails; setTimeout(() => old.forEach(o => { this.send.disconnect(o.conv); o.conv.disconnect(); o.out.disconnect(); }), 900); this.tails = []; }
    this.tails.push({ conv, out });
  }
  // The automatic tone correction. The old and new one fade into each other.
  setTone(tone) {
    this.toneSet = tone; if (this.tones.length && String(tone) === this.toneKey) return; this.toneKey = String(tone); const c = this.ctx, ir = tone ? toneFilter(tone) : Float32Array.of(1), buf = new AudioBuffer({ length: ir.length, numberOfChannels: 1, sampleRate: RATE }); buf.copyToChannel(ir, 0);
    const conv = new ConvolverNode(c, { disableNormalization: true, buffer: buf }), out = new GainNode(c, { gain: this.started ? 0 : 1 }), old = this.tones; this.auto.connect(conv).connect(out).connect(this.wet); this.tones = [{ conv, out }];
    const drop = () => old.forEach(o => { this.auto.disconnect(o.conv); o.conv.disconnect(); o.out.disconnect(); }); if (!this.started) return drop(); const a = c.currentTime + .06, b = a + .12; out.gain.setValueAtTime(0, a); out.gain.linearRampToValueAtTime(1, b); for (const o of old) { o.out.gain.cancelScheduledValues(0); o.out.gain.setValueAtTime(1, a); o.out.gain.linearRampToValueAtTime(0, b); } setTimeout(drop, 600);
  }
  setEars(e) { this.ears = e; for (const s of this.speakers.values()) s.key = s.at = ''; }
}

// Renders part of the song through a setup, faster than real time.
export async function render(song, state, ears, headphones, { from = 0, length = song.duration, tail = 0, limiter = false, onProgress, compare = false, cancelled, real = 0 } = {}) {
  const frames = Math.ceil((length + tail) * RATE), ctx = new OfflineAudioContext(real || 2, frames, RATE); if (real) { ctx.destination.channelInterpretation = 'discrete'; } await ctx.audioWorklet.addModule(new URL('./live-worklet.js', import.meta.url)); const room = new Room(ctx, ears, { limiter, real }); room.headphones = headphones;
  room.update({ ...state, compare }, from); if (compare === false && state.autoGain) room.auto.gain.value = state.autoGain;
  const src = new AudioBufferSourceNode(ctx, { buffer: song.layers }); src.connect(room.input); room.out.connect(ctx.destination); src.start(0, from, length);
  const step = room.anyMoving ? .1 : 1;
  for (let t = step; t < length + tail - .01; t += step) ctx.suspend(t).then(() => {
    if (cancelled?.()) return;                                    // leave it suspended: the caller has moved on
    if (room.anyMoving) room.tick(from + t); onProgress?.(t / (length + tail)); ctx.resume();
  });
  return ctx.startRendering();
}

const loudness = async (buf, real) => {      // roughly how loud it sounds, ignoring deep bass and favouring presence
  const c = new OfflineAudioContext(buf.numberOfChannels, buf.length, RATE), s = new AudioBufferSourceNode(c, { buffer: buf }), a = new BiquadFilterNode(c, { type: 'highpass', frequency: 60 }), b = new BiquadFilterNode(c, { type: 'highshelf', frequency: 1700, gain: 4 });
  s.connect(a).connect(b).connect(c.destination); s.start(); const o = await c.startRendering(); let e = 0; for (let ch = 0; ch < o.numberOfChannels; ch++) { if (real && ch === 3) continue; const d = o.getChannelData(ch); for (let i = 4800; i < d.length; i++) e += d[i] * d[i]; } return Math.sqrt(e / (2 * o.length)) + 1e-9;
};
// How the setup colours the sound, as a correction for state.autoTone. Without a room all of it goes. A room is left as it is, because that is
// what the room sounds like, unless you ask for the original tone (trueTone), which takes out most of it. Speakers are taken as perfect here, so a radio keeps sounding like a radio.
//
// Only the extra low end that a room and many speakers pile up is always taken out, measured with the speakers you really have.
// It never adds bass, and what you do with the volumes, the equalisers and the tone settings stays audible.
export async function matchTone(song, state, ears) {
  if (!state.speakers.length || missingParts(state).length) return null; const whole = state.raw || state.trueTone, length = Math.min(5, song.duration), from = Math.max(0, Math.min(song.duration - length, song.loudest || 0)), flat = { vocals: 0, instruments: 0, drums: 0, ambience: 0, bassline: 0, bass: 0, clarity: 0, highs: 0 };
  const even = { ...state, speakers: stockSubs(state.speakers).map(s => ({ ...s, solo: false, mute: false, vol: 0, autoAim: true, eq: [0, 0, 0, 0, 0], motion: { kind: 'still' } })) }, st = { ...(whole ? plain(even) : even), autoGain: 1, amp: null, autoTone: null, phones: { ...state.phones, fix: false, bass: 0, treble: 0 }, song: { ...state.song, ...flat } };
  const go = async compare => { const b = await render(song, st, ears, null, { from, length, compare }); return rangesOf([b.getChannelData(0), b.getChannelData(1)]); }, [got, want] = await Promise.all([go(false), song.dryRanges || go(true)]); song.dryRanges = want; return whole ? toneFor(got, want, state.raw ? 1 : .65) : lessBass(got, want);
}
// How much louder or quieter the setup should be than the original song: speakers further away than usual for the room are quieter,
// by the same rule as each speaker, and turning all of them down makes everything quieter. Without this the levelling below would undo both.
const FULL = 3; export const nearness = state => dB(heardAt(levelAt({ ...state, amp: 0 })));
// How loud it would be at your seat, in dB, for ordinary music.
const near = (s, r) => loudAt(r) * carry(s, r)[1];
export function levelAt(state) {
  const { room, listener, speakers } = bare(state), list = speakers.filter(s => s.type !== 'sub'), usual = Math.min(6.5, Math.max(1.3, .35 * Math.min(room.w, room.d))); if (!list.length) return USUAL;
  // Added up over all speakers, so more and bigger ones are louder. A full surround setup is as loud as the song itself.
  const g = Math.sqrt(list.reduce((a, s) => a + (s.mute ? 0 : (near(s, Math.max(.3, bearing(s, listener).r)) / loudAt(usual) * dB(s.vol + powerOf(s))) ** 2), 0) / FULL); return USUAL + (state.amp || 0) + 20 * Math.log10(Math.max(1e-3, g));
}
// The gain that makes the room exactly as loud as the original song, judged on its loudest few seconds.
export async function matchLoudness(song, state, ears, headphones, real = 0) {
  const length = Math.min(4, song.duration), from = Math.max(0, Math.min(song.duration - length, song.loudest || 0));
  // Headphone settings and song polish are left out: only the room itself should be levelled.
  // They are measured facing you, so that turning one away stays audible.
  const st = { ...state, autoGain: 1, amp: null, speakers: stockSubs(state.speakers).map(s => ({ ...s, solo: false, autoAim: true })), phones: { ...state.phones, fix: false, bass: 0, treble: 0 }, song: { ...state.song, vocals: 0, instruments: 0, drums: 0, ambience: 0, bassline: 0 } };
  const go = compare => render(song, st, ears, headphones, { from, length, compare, real }).then(b => loudness(b, real));
  const [wet, dry] = await Promise.all([go(false), song['dryLoud' + real] || go(true)]); song['dryLoud' + real] = dry;
  return wet < 1e-6 ? 1 : Math.min(6, Math.max(.05, dry / wet)) * nearness(state);
}

export function encodeWav(buf, bits = 24, peakTo = null) {
  const n = buf.length, a = buf.getChannelData(0), b = buf.getChannelData(1); let g = 1;
  if (peakTo !== null) { let p = 0; for (let i = 0; i < n; i++) p = Math.max(p, Math.abs(a[i]), Math.abs(b[i])); if (p > 0) g = dB(peakTo) / p; }
  const by = bits / 8, out = new ArrayBuffer(44 + n * 2 * by), v = new DataView(out), str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2 * by, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * 2 * by, true); v.setUint16(32, 2 * by, true); v.setUint16(34, bits, true); str(36, 'data'); v.setUint32(40, n * 2 * by, true);
  const max = 2 ** (bits - 1) - 1, u8 = new Uint8Array(out); let o = 44;
  for (let i = 0; i < n; i++) for (const ch of [a, b]) { const x = Math.round(Math.max(-1, Math.min(1, ch[i] * g + (Math.random() - Math.random()) / max / (bits === 16 ? 1 : 1e9))) * max); u8[o++] = x; u8[o++] = x >> 8; if (by === 3) u8[o++] = x >> 16; }
  return out;
}
