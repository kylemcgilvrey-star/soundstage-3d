// Subwoofers worked out the way loudspeaker designers do it (Thiele and Small): a driver and the air in its cabinet are weights on springs,
// and the tuning of the cabinet decides how the two work together. That gives the whole curve, humps and all, instead of just an end point.
// fs: the driver's own resonance in Hz. vas: how stiff it is, as litres of air. loud: next to one 12-inch driver, in dB.
export const DRIVERS = { 8: { fs: 34, vas: 18, loud: -5 }, 10: { fs: 28, vas: 38, loud: -2.5 }, 12: { fs: 25, vas: 70, loud: 0 }, 15: { fs: 22, vas: 160, loud: 2.5 }, 18: { fs: 20, vas: 280, loud: 4.5 }, 21: { fs: 19, vas: 420, loud: 6 } };
const Q = .42, W = 2 * Math.PI;
// Each cabinet: what its tuning is called, the range as multiples of fs, where it starts, how much air it holds next to the driver's, and how much its tuning leaks away.
export const TUNING = {
  ported: { name: 'Port tuned to', span: [.6, 2], start: .9, air: 1, keep: 9, tell: 'the note the port plays by itself' },
  radiator: { name: 'Radiator tuned to', span: [.6, 2], start: .95, air: 1, keep: 12, tell: 'the note the cone without a motor plays by itself' },
  line: { name: 'Tunnel tuned to', span: [.7, 2], start: 1, air: .8, keep: 4, tell: 'the note that fits the length of the tunnel' },
  sealed: { name: 'Box tuned to', span: [1.15, 2.8], start: 1.68, tell: 'the resonance of the driver in this box. A smaller box makes it higher' },
  bandpass: { name: 'Band centred on', span: [1.3, 2.6], start: 1.8, air: 2.4, keep: 10, tell: 'the note it plays loudest' },
};
const kind = s => TUNING[s.box] ? s.box : 'ported', driverOf = s => DRIVERS[s.driver] || DRIVERS[12];
export const tuneRange = s => TUNING[kind(s)].span.map(k => Math.round(driverOf(s).fs * k)), tuneStart = s => Math.round(driverOf(s).fs * TUNING[kind(s)].start);
export const subStock = (box, driver = 12, count = 1) => ({ driver, count, tune: tuneStart({ box, driver }) });
export const changedSub = s => s.box !== 'ported' || (s.driver || 12) !== 12 || (s.count || 1) !== 1 || (s.tune || 22) !== tuneStart({ box: 'ported', driver: 12 });

// Splits s⁴ + a s³ + b s² + c s + d into two halves, each as [resonance, Q], the lower one first.
function halves(a, b, c, d) {
  let r = [0, 1, 2, 3].map(k => [Math.cos(.4 + k * 1.57), Math.sin(.4 + k * 1.57)]); const mul = (p, q) => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]], size = d ** .25; r = r.map(z => [z[0] * size, z[1] * size]);
  for (let n = 0; n < 200; n++) r = r.map((z, i) => { let v = [1, 0]; for (const k of [a, b, c, d]) { v = mul(v, z); v[0] += k; } let w = [1, 0]; r.forEach((y, j) => { if (j !== i) w = mul(w, [z[0] - y[0], z[1] - y[1]]); }); const m = w[0] ** 2 + w[1] ** 2 || 1e-30; return [z[0] - (v[0] * w[0] + v[1] * w[1]) / m, z[1] - (v[1] * w[0] - v[0] * w[1]) / m]; });
  const paired = r.filter(z => z[1] > 1e-5 * size).map(z => [Math.hypot(...z), Math.hypot(...z) / (-2 * z[0])]), real = r.filter(z => Math.abs(z[1]) <= 1e-5 * size).map(z => -z[0]).sort((x, y) => x - y); for (let i = 0; i + 1 < real.length; i += 2) { const w = Math.sqrt(real[i] * real[i + 1]); paired.push([w, w / (real[i] + real[i + 1])]); }
  return paired.sort((x, y) => x[0] - y[0]);
}
// The filters for a subwoofer, as [type, Hz, Q in dB, dB], and what else is worth knowing about it.
const known = new Map(); export function subDesign(s) { const k = [s.box, s.driver, s.count, s.tune].join(); if (!known.has(k)) { if (known.size > 400) known.clear(); known.set(k, work(s)); } return known.get(k); }
function work(s) {
  const box = kind(s), t = TUNING[box], { fs, vas, loud } = driverOf(s), n = s.count || 1, [lo, hi] = tuneRange(s), f = Math.max(lo, Math.min(hi, s.tune || tuneStart(s))), dB = v => 20 * Math.log10(v), out = { tune: f, shape: [], loud: loud + dB(n) };
  if (box === 'sealed') { const k = f / fs; out.ring = Q * k; out.litres = vas / (k * k - 1) * n; out.main = [['highpass', f, dB(Q * k), 0], null]; return out; }
  // In a bandpass box the driver sits between a closed room behind it, which raises its resonance to the tuning, and a ported one in front.
  const band = box === 'bandpass', w0 = band ? 1 : fs / f, q0 = band ? Q * f / fs : Q, spring = t.air * (fs / f) ** 2, A = w0 / q0, B = 1 / t.keep;      // in units of the tuning
  const [one, two] = halves(A + B, w0 * w0 + 1 + A * B + spring, A + w0 * w0 * B, w0 * w0); out.litres = vas / t.air * n + (band ? vas / ((f / fs) ** 2 - 1) * n : 0); out.ring = Math.max(one[1], two[1]);
  out.main = [['highpass', one[0] * f, dB(one[1]), 0], [band ? 'lowpass' : 'highpass', two[0] * f, dB(two[1]), 0]]; if (band) out.loud -= dB(two[0] ** 2);
  if (box === 'radiator') out.shape.push(['peaking', f * .53, 3, -12]); if (box === 'line') out.shape.push(['peaking', f * 3, 1.6, -2.5]); return out;
}
// The curve in dB at f, without the upper limit.
export function subCurve(s, f) {
  const d = subDesign(s); let v = 0; for (const [type, hz, q, g] of [...d.main.filter(Boolean), ...d.shape]) { const x = f / hz; if (type === 'peaking') { const a = 10 ** (g / 40), m = (1 - x * x) ** 2; v += 10 * Math.log10((m + (x * a / q) ** 2) / (m + (x / a / q) ** 2)); } else { const Qq = 10 ** (q / 20); v += 10 * Math.log10((type === 'highpass' ? x ** 4 : 1) / ((1 - x * x) ** 2 + (x / Qq) ** 2)); } } return v;
}
// Where it stops, and how uneven it is: { from, to, hump: [dB, Hz] }.
export function subFacts(s) {
  const band = kind(s) === 'bandpass', list = Array.from({ length: 300 }, (_, i) => 8 * 20 ** (i / 299)), v = list.map(f => subCurve(s, f)); let top = 0; v.forEach((x, i) => { if (x > v[top]) top = i; }); const ref = band ? v[top] : 0; let i = band ? top : 299; if (!band) { i = top; if (v[top] < .5) i = 299; } while (i > 0 && v[i] > ref - 3) i--; let j = band ? top : 299; while (band && j < 299 && v[j] > ref - 3) j++;
  return { from: Math.round(list[i]), to: band ? Math.round(list[j]) : null, hump: [Math.max(0, v[top]), Math.round(list[top])], even: v[299] };
}
// Outside size in metres, [wide, high, deep], and where the drivers sit: [[x, y]...] with their radius.
export function subSize(s) {
  const inch = s.driver || 12, n = s.count || 1, D = inch * .0254, cols = n === 4 ? 2 : n, rows = n === 4 ? 2 : 1, vent = kind(s) === 'ported' || kind(s) === 'line' ? .07 : 0, w = cols * D * 1.16 + .07, h = rows * D * 1.16 + .05 + vent, bulk = subDesign({ ...s, tune: tuneStart(s) }).litres / 1000 * 1.25, d = Math.max(D * .7, Math.min(1.1, bulk / (w * h)));
  const at = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) at.push([(c - (cols - 1) / 2) * D * 1.16, ((rows - 1) / 2 - r) * D * 1.16 + vent / 2]); return { size: [w, h, d], at, radius: D * .46, vent };
}
