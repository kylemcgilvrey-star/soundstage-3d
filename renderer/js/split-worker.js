import { splitPiece, resample } from './dsp.js';
onmessage = ({ data: d }) => {
  if (d.resample) { const o = resample(d.x, ...d.resample); return postMessage({ id: d.id, out: o }, [o.buffer]); }
  const r = splitPiece(d.L, d.R, d.base, d.from, d.to, d.length, p => postMessage({ id: d.id, progress: p }), d.quick);
  postMessage({ id: d.id, ...r }, [...r.layers.map(l => l.buffer), r.spectrum.buffer]);
};
