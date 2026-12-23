import { LiveSplit, Limiter } from './live.js';
const quiet = new Float32Array(128);
registerProcessor('live-split', class extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) { super(); this.split = new LiveSplit(o.size, sampleRate); this.port.onmessage = () => { this.done = true; }; }
  process([i], [o]) { this.split.push(i[0] || quiet, i[1] || i[0] || quiet, o, 128); return !this.done; }
});
registerProcessor('limiter', class extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) { super(); this.limit = new Limiter(o.channels, sampleRate); }
  process([i], [o]) { this.limit.push(i, o, 128); return true; }
});
