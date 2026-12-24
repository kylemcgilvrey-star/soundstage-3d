import { LiveSplit, StudioLine, Limiter } from './live.js';
import { Driver } from './amp-core.js';
import { Waiting, GameMix } from './game.js';
const quiet = new Float32Array(128);
registerProcessor('live-split', class extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) { super(); this.split = new LiveSplit(o.size, sampleRate); this.port.onmessage = () => { this.done = true; }; }
  process([i], [o]) { this.split.push(i[0] || quiet, i[1] || i[0] || quiet, o, 128); return !this.done; }
});
// One speaker being pushed: see amp-core.js.
registerProcessor('driver', class extends AudioWorkletProcessor {
  static parameterDescriptors = [['drive', 0], ['low', 80], ['heat', 3]].map(([name, defaultValue]) => ({ name, defaultValue, automationRate: 'k-rate' }));
  constructor() { super(); this.d = new Driver(sampleRate); this.port.onmessage = () => { this.done = true; }; }
  process([i], [o], p) { if (!i[0] && this.d.rest(128)) return !this.done; this.d.run(i[0] || quiet, o[0], 128, p.drive[0], p.low[0], p.heat[0]); return !this.done; }
});
registerProcessor('limiter', class extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) { super(); this.limit = new Limiter(o.channels, sampleRate); }
  process([i], [o]) { this.limit.push(i, o, 128); return true; }
});
registerProcessor('game-in', class extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) {
    super(); this.wait = new Waiting(sampleRate); this.mix = new GameMix(o.size, sampleRate); this.mix.spread = o.spread; this.layers = o.layers; this.n = 0; if (o.studio) this.mix.studio = this.studio = new StudioLine(o.studio, sampleRate);
    this.port.onmessage = ({ data: d }) => {
      if (d.format) this.wait.format(d.format); if (d.better) this.studio?.put(d.from, d.better, d.fade); if ('spread' in d) this.mix.spread = d.spread; if ('volume' in d) this.mix.volume = d.volume; if (d.stop) { this.done = true; this.pipe?.close(); }
      if (d.pipe) { this.pipe = d.pipe; d.pipe.onmessage = ({ data: b }) => { if (typeof b === 'number') this.mix.volume = b; else this.wait.put(new Float32Array(b.buffer, b.byteOffset, b.byteLength >> 2)); }; d.pipe.start?.(); }
    };
  }
  process(_, [o]) {
    this.wait.take(o, 128); const more = this.layers ? this.mix.runLayers(o, 128) : this.mix.run(o, 128); if (more) this.port.postMessage({ heard: more }, [more.l.buffer, more.r.buffer]);
    if (++this.n % 20 === 0) this.port.postMessage({ levels: this.mix.levels(), kind: this.mix.kind, spread: this.mix.surround > .5, delay: this.wait.delay, slips: this.wait.slips, ...(this.studio ? { good: this.studio.good > this.studio.at - this.studio.delay, late: this.studio.late } : {}) }); return !this.done;
  }
});
