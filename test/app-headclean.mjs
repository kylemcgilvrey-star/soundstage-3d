// Turning your head must not add clicks: a pure tone goes through the room while the head sweeps, and anything above it is noise.
import assert from 'node:assert';
export default async ({ app }) => {
  const r = await app(async () => {
    const { Room } = await import('./js/engine.js'), { headMatrix } = await import('./js/head.js'), S = structuredClone(__app.S), run = async how => {
      const c = new OfflineAudioContext(2, 48000 * 3, 48000); await c.audioWorklet.addModule('js/live-worklet.js'); const room = new Room(c, __app.room.ears, { live: true, limiter: false }); room.headphones = {}; room.update({ ...S, song: { ...S.song, highs: 0 } }, 0); room.out.connect(c.destination);
      const o = new OscillatorNode(c, { frequency: 400 }), g = new GainNode(c, { gain: .05 }), m = new ChannelMergerNode(c, { numberOfInputs: 8 }); o.connect(g); for (let i = 0; i < 8; i++) g.connect(m, 0, i); m.connect(room.input); o.start();
      if (how !== 'still') for (let t = .5; t < 2.9; t += 1 / 30) c.suspend(t).then(() => { room.look(headMatrix({ yaw: how === 'held' ? 20 : 60 * Math.sin((t - .5) * 2) })); c.resume(); });
      const b = await c.startRendering(), h = new OfflineAudioContext(2, b.length, 48000), s = new AudioBufferSourceNode(h, { buffer: b }), f = [0, 1, 2].map(() => new BiquadFilterNode(h, { type: 'highpass', frequency: 2500 })); s.connect(f[0]).connect(f[1]).connect(f[2]).connect(h.destination); s.start(); const x = await h.startRendering(); let e = 0, all = 0, n = 0, peak = 0; for (let i = 48000; i < 2.8 * 48000; i++) { e += x.getChannelData(0)[i] ** 2; all += b.getChannelData(0)[i] ** 2; n++; peak = Math.max(peak, Math.abs(x.getChannelData(0)[i])); } return [10 * Math.log10(e / all + 1e-14), 20 * Math.log10(peak / Math.sqrt(all / n) + 1e-9), 10 * Math.log10(all / n)].map(v => +v.toFixed(1));
    }; return { still: await run('still'), held: await run('held'), turning: await run('turning') };
  }); console.log('noise above the tone, its peak, and level, in dB', r); assert(r.turning[0] < -50, 'turning adds noise');
};
