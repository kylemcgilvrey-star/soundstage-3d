import { splitPiece } from './dsp.js';
onmessage = ({ data: d }) => {
  const r = splitPiece(d.L, d.R, d.base, d.from, d.to, d.length, p => postMessage({ id: d.id, progress: p }));
  postMessage({ id: d.id, ...r }, [...r.layers.map(l => l.buffer), r.spectrum.buffer]);
};
