// Builds the sound graph. The same Room class drives live playback and song export, so the file matches what you hear.
import { speakerIR, tailIR, bearing, RATE, REF, LAW } from './brir.js';
import { partsOf } from './feeds.js';
export const dB = v => 10 ** (v / 20);
export const HEADROOM = .56;
export const BANDS = [[90, 'lowshelf'], [350, 'peaking'], [1200, 'peaking'], [3800, 'peaking'], [9000, 'highshelf']];
const Q8 = [-5.85, -4.43, -.91, 8.17], Q4 = [-5.33, 2.32];      // in dB: two filters with these make one flat, steep 24 dB-per-octave slope
const softClip = (() => { const c = new Float32Array(8193), f = x => { const a = Math.abs(x); return Math.sign(x) * (a < .85 ? a : .85 + .14 * Math.tanh((a - .85) / .14)); }; for (let i = 0; i < 8193; i++) c[i] = f((i / 4096 - 1) * 2); return c; })();

// Where a moving speaker is at a given moment of the song.
export function poseAt(s, t, me, room) {
  const m = s.motion; let { x, y, z } = s;
  if (m && m.kind !== 'still') {
    const w = 2 * Math.PI * m.speed / 60 * t, k = m.size;
    if (m.kind === 'circle' || m.kind === 'circleBack') { const dx = x - me.x, dz = z - me.z, a = m.kind === 'circle' ? w : -w; x = me.x + dx * Math.cos(a) - dz * Math.sin(a); z = me.z + dx * Math.sin(a) + dz * Math.cos(a); }
    else if (m.kind === 'sway') x += Math.sin(w) * k; else if (m.kind === 'bob') y += Math.sin(w) * k;
    else if (m.kind === 'pass') z += Math.sin(w) * k; else if (m.kind === 'eight') { x += Math.sin(w) * k; z += Math.sin(2 * w) * k / 2; }
  }
  const lim = (v, a, b) => Math.min(b, Math.max(a, v));
  return { x: lim(x, -room.w / 2 + .15, room.w / 2 - .15), y: lim(y, .1, room.h - .1), z: lim(z, -room.d / 2 + .15, room.d / 2 - .15) };
}
const moving = s => s.motion && s.motion.kind !== 'still';

class Speaker {
  constructor(room, id) {
    const c = room.ctx, g = (v = 1) => new GainNode(c, { gain: v }); this.room = room; this.id = id; this.slots = []; this.key = '';
    this.feeds = Array.from({ length: 8 }, () => g(0)); this.sum = new GainNode(c, { channelCount: 1, channelCountMode: 'explicit' });
    this.feeds.forEach((n, i) => { room.split.connect(n, i); n.connect(this.sum); });
    const f = type => new BiquadFilterNode(c, { type }); this.hp = [f('highpass'), f('highpass')]; this.lp = [f('lowpass'), f('lowpass')];
    this.hp[0].Q.value = this.lp[0].Q.value = Q4[0]; this.hp[1].Q.value = this.lp[1].Q.value = Q4[1];
    this.eq = BANDS.map(([fr, type]) => new BiquadFilterNode(c, { type, frequency: fr, Q: type === 'peaking' ? .8 : 0 })); this.voice = new BiquadFilterNode(c, { type: 'peaking', frequency: 2500, Q: .9 });
    this.lag = new DelayNode(c, { maxDelayTime: .1, delayTime: 0 }); this.vol = g(0); this.meter = room.live ? new AnalyserNode(c, { fftSize: 512, smoothingTimeConstant: 0 }) : null;
    this.chain = [this.sum, ...this.hp, ...this.lp, this.voice, ...this.eq, this.lag, this.vol]; this.chain.reduce((a, b) => (a.connect(b), b));
    this.wash = g(1); this.vol.connect(this.wash); this.wash.connect(room.send); if (this.meter) this.vol.connect(this.meter);
  }
  set(s, mix, gain, T) {
    const c = this.room.ctx, to = (p, v) => this.fresh ? p.setTargetAtTime(v, c.currentTime, T) : (p.value = v), nyq = c.sampleRate / 2 - 100;
    this.feeds.forEach((n, i) => to(n.gain, mix[i]));
    for (const n of this.hp) to(n.frequency, Math.max(5, s.hp <= 20 ? 5 : s.hp)); for (const n of this.lp) to(n.frequency, Math.min(nyq, s.lp >= 20000 ? nyq : s.lp));
    this.eq.forEach((n, i) => to(n.gain, s.eq[i])); to(this.voice.gain, s.tone?.[1] || 0); to(this.voice.frequency, s.tone?.[0] || 2500);
    to(this.lag.delayTime, s.delay / 1000); to(this.vol.gain, gain * (s.flip ? -1 : 1)); this.fresh = true;
  }
  // Swap in a new impulse response. The new one runs silently until its echoes have built up, then the two crossfade.
  place(ir) {
    const c = this.room.ctx, now = c.currentTime, buf = new AudioBuffer({ length: ir[0].length, numberOfChannels: 2, sampleRate: RATE }); buf.copyToChannel(ir[0], 0); buf.copyToChannel(ir[1], 1);
    const conv = new ConvolverNode(c, { disableNormalization: true, buffer: buf }), out = new GainNode(c, { gain: this.slots.length ? 0 : 1 });
    this.vol.connect(conv).connect(out).connect(this.room.sum); const a = now + .045, b = a + .055;
    if (this.slots.length) {
      out.gain.setValueAtTime(0, a); out.gain.linearRampToValueAtTime(1, b);
      const old = this.slots.at(-1); old.out.gain.setValueAtTime(1, Math.max(a, old.full)); old.out.gain.linearRampToValueAtTime(0, Math.max(b, old.full + .055)); old.end = Math.max(b, old.full + .055);
    }
    this.slots.push({ conv, out, full: this.slots.length ? b : now });
    while (this.slots.length > 1 && this.slots[0].end !== undefined && this.slots[0].end < now - .05) this.drop(this.slots.shift());
  }
  drop(s) { this.vol.disconnect(s.conv); s.conv.disconnect(); s.out.disconnect(); }
  free() { this.wash.disconnect(); this.feeds.forEach((n, i) => { this.room.split.disconnect(n, i); n.disconnect(); }); this.chain.forEach(n => n.disconnect()); this.slots.forEach(s => { s.conv.disconnect(); s.out.disconnect(); }); this.meter?.disconnect(); }
}

export class Room {
  constructor(ctx, ears, { live = false, limiter = true } = {}) {
    Object.assign(this, { ctx, ears, live }); const g = (v = 1, o = {}) => new GainNode(ctx, { gain: v, ...o }), f = (type, frequency, Q = 0) => new BiquadFilterNode(ctx, { type, frequency, Q });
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
    [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 1], [4, 0], [5, 1], [6, 0], [7, 1]].forEach(([a, b]) => s1.connect(m1, a, b));
    this.dry = g(0); this.wet = g(1); this.auto = g(1); m1.connect(this.dry);
    this.sum.connect(this.auto).connect(this.wet);
    // --- headphones and output
    this.pre = g(); this.corr = Array.from({ length: 10 }, () => f('peaking', 1000, 1)); this.tilt = [f('lowshelf', 110), f('highshelf', 7000)]; this.master = g(HEADROOM); this.volume = g();
    const mix = g(); this.dry.connect(mix); this.wet.connect(mix); const tail = [mix, this.pre, ...this.corr, ...this.tilt, this.master];
    if (limiter) { this.comp = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 0, ratio: 20, attack: .002, release: .12 }); const undo = g(.82), half = g(.5); tail.push(this.comp, undo, half, new WaveShaperNode(ctx, { curve: softClip })); }
    tail.push(this.volume); this.out = tail.reduce((a, b) => (a.connect(b), b));
    if (live) { this.scope = [0, 1].map(() => new AnalyserNode(ctx, { fftSize: 1024 })); const sp = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 }); this.out.connect(sp); this.scope.forEach((a, i) => sp.connect(a, i)); }
  }
  ramp(p, v, T = .02) { if (this.started) p.setTargetAtTime(v, this.ctx.currentTime, T); else p.value = v; }
  // Bring the whole graph in line with the setup. Cheap when little has changed.
  update(state, t = 0) {
    this.state = state; const { room, listener: me, speakers, song, phones } = state;
    const bal = [song.vocals, song.bassline || 0, song.drums, song.drums, song.instruments, song.instruments, song.ambience, song.ambience]; this.balance.forEach((n, i) => this.ramp(n.gain, dB(bal[i])));
    this.ramp(this.bass.gain, song.bass); this.ramp(this.presence.gain, song.clarity);
    const fc = Math.min(18500, song.cutoff || 15000), shift = Math.min(6000, fc * .36); this.ramp(this.hxTone.frequency, shift); this.hxIn.forEach((n, i) => { this.ramp(n.frequency, fc - shift); n.Q.value = Q4[i]; }); this.hxOut.forEach((n, i) => { this.ramp(n.frequency, fc * .985); n.Q.value = Q8[i]; }); this.ramp(this.hx.gain, song.highs / 100 * 2.4);
    const seen = new Set(speakers.map(s => s.id)); for (const [id, sp] of this.speakers) if (!seen.has(id)) { sp.free(); this.speakers.delete(id); }
    const solo = speakers.some(s => s.solo), T = .02;
    for (const s of speakers) { let n = this.speakers.get(s.id); if (!n) this.speakers.set(s.id, n = new Speaker(this, s.id)); n.set(s, partsOf(s), s.mute || (solo && !s.solo) ? 0 : dB(s.vol), T); }
    this.tick(t);
    const tk = JSON.stringify([room.w, room.d, room.h, room.left, room.right, room.floor, room.ceiling, room.front, room.back, room.echo]);
    if (tk !== this.tailKey) { this.tailKey = tk; this.setTail(tailIR(room)); }
    const hp = phones.fix ? this.headphones?.[phones.model] : null; this.ramp(this.pre.gain, dB(hp ? Math.max(hp.pre, -9) : 0));
    this.corr.forEach((n, i) => { const b = hp?.f?.[i]; if (b) { n.type = b[0]; n.frequency.value = b[1]; n.Q.value = b[3]; } this.ramp(n.gain, b ? b[2] : 0); });
    this.ramp(this.tilt[0].gain, phones.bass); this.ramp(this.tilt[1].gain, phones.treble);
    this.ramp(this.volume.gain, this.live ? (state.volume / 100) ** 2 : 1); this.ramp(this.wet.gain, state.compare ? 0 : 1, .03); this.ramp(this.dry.gain, state.compare ? 1 : 0, .03); this.started = true;
  }
  // Re-place any speaker whose position, aim or surroundings changed. Called ten times a second while things move.
  tick(t) {
    const { room, listener: me, speakers, phones } = this.state, base = JSON.stringify([room, me, phones.head, phones.ears]);
    for (const s of speakers) {
      const p = poseAt(s, t, me, room), key = [p.x.toFixed(3), p.y.toFixed(3), p.z.toFixed(3), s.width, s.autoAim ? 'a' : s.yaw + '/' + s.pitch, base].join(), n = this.speakers.get(s.id);
      if (!n || n.key === key) continue;
      if (this.live && n.next > this.ctx.currentTime && n.slots.length) { this.pending = true; continue; }
      n.key = key; n.next = this.ctx.currentTime + .09; const far = (Math.max(.3, bearing(p, me).r) / REF) ** (1 - LAW); if (n.slots.length) n.wash.gain.setTargetAtTime(far, this.ctx.currentTime, .05); else n.wash.gain.value = far; n.place(speakerIR(this.ears, room, me, s, p, phones.head / 100));
    }
  }
  get anyMoving() { return this.state?.speakers.some(moving); }
  setTail(ir) {
    const c = this.ctx, buf = new AudioBuffer({ length: ir[0].length, numberOfChannels: 2, sampleRate: RATE }); buf.copyToChannel(ir[0], 0); buf.copyToChannel(ir[1], 1);
    const conv = new ConvolverNode(c, { disableNormalization: true, buffer: buf }), out = new GainNode(c, { gain: this.started ? 0 : 1 }); this.send.connect(conv).connect(out).connect(this.sum);
    if (this.started) { out.gain.setTargetAtTime(1, c.currentTime + .05, .08); for (const o of this.tails) { o.out.gain.cancelScheduledValues(0); o.out.gain.setTargetAtTime(0, c.currentTime + .05, .08); } const old = this.tails; setTimeout(() => old.forEach(o => { this.send.disconnect(o.conv); o.conv.disconnect(); o.out.disconnect(); }), 900); this.tails = []; }
    this.tails.push({ conv, out });
  }
  setEars(e) { this.ears = e; for (const s of this.speakers.values()) s.key = ''; }
}

// Renders part of the song through a setup, faster than real time.
export async function render(song, state, ears, headphones, { from = 0, length = song.duration, tail = 0, limiter = false, onProgress, compare = false, cancelled } = {}) {
  const frames = Math.ceil((length + tail) * RATE), ctx = new OfflineAudioContext(2, frames, RATE), room = new Room(ctx, ears, { limiter }); room.headphones = headphones;
  room.update({ ...state, compare }, from); if (compare === false && state.autoGain) room.auto.gain.value = state.autoGain;
  const src = new AudioBufferSourceNode(ctx, { buffer: song.layers }); src.connect(room.input); room.out.connect(ctx.destination); src.start(0, from, length);
  const step = room.anyMoving ? .1 : 1;
  for (let t = step; t < length + tail - .01; t += step) ctx.suspend(t).then(() => {
    if (cancelled?.()) return;                                    // leave it suspended: the caller has moved on
    if (room.anyMoving) room.tick(from + t); onProgress?.(t / (length + tail)); ctx.resume();
  });
  return ctx.startRendering();
}

const loudness = async buf => {      // roughly how loud it sounds, ignoring deep bass and favouring presence
  const c = new OfflineAudioContext(2, buf.length, RATE), s = new AudioBufferSourceNode(c, { buffer: buf }), a = new BiquadFilterNode(c, { type: 'highpass', frequency: 60 }), b = new BiquadFilterNode(c, { type: 'highshelf', frequency: 1700, gain: 4 });
  s.connect(a).connect(b).connect(c.destination); s.start(); const o = await c.startRendering(); let e = 0; for (let ch = 0; ch < 2; ch++) { const d = o.getChannelData(ch); for (let i = 4800; i < d.length; i++) e += d[i] * d[i]; } return Math.sqrt(e / (2 * o.length)) + 1e-9;
};
// The gain that makes the room exactly as loud as the original song, judged on its loudest few seconds.
export async function matchLoudness(song, state, ears, headphones) {
  const length = Math.min(4, song.duration), from = Math.max(0, Math.min(song.duration - length, song.loudest || 0));
  // Headphone settings and song polish are left out: only the room itself should be levelled.
  const st = { ...state, autoGain: 1, speakers: state.speakers.map(s => ({ ...s, solo: false })), phones: { ...state.phones, fix: false, bass: 0, treble: 0 }, song: { ...state.song, vocals: 0, instruments: 0, drums: 0, ambience: 0, bassline: 0 } };
  const go = compare => render(song, st, ears, headphones, { from, length, compare }).then(loudness);
  const [wet, dry] = await Promise.all([go(false), song.dryLoud || go(true)]); song.dryLoud = dry;
  return wet < 1e-6 ? 1 : Math.min(6, Math.max(.05, dry / wet));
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
