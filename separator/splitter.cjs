// Runs the AI models that take a song apart. They run in their own copy of Node: the model runtime crashes inside Electron,
// and this way a graphics driver problem can never take the app down either.
//   base            drums, bass, everything else and vocals in one go
//   drums, bass     the same kind of model, trained further for that one part
//   vocals          a larger model that only finds voices, and does that much better
const os = require('node:os'), ort = require('onnxruntime-node'), frames = require('./frames.cjs'), pic = require('./roformer.cjs');
const SIZE = 343980, models = new Map(), PART = { drums: 0, bass: 1 };
// BREAK is only for tests: a pretend graphics card that stops, takes the program down or is very fast.
const BREAK = process.env.STAGE_TEST && process.env.BREAK, broken = async (file, runs = 0) => { if (BREAK === 'fast') return { release() {}, run: async ({ mix }) => { const o = new Float32Array(SIZE * 8); o.set(mix.data, SIZE * 4); return { stems: { data: o } }; } }; const s = await create(file, 'cpu'); return { inputNames: s.inputNames, outputNames: s.outputNames, release: () => s.release(), run: x => { if (BREAK === 'exit') process.exit(1); if (runs++ > 1 || BREAK === 'run') throw new Error('887A0005 the graphics card stopped (test)'); return s.run(x); } }; };
const create = (file, on) => BREAK && on === 'dml' ? broken(file) : ort.InferenceSession.create(file, on === 'dml' ? { executionProviders: ['dml', 'cpu'], enableMemPattern: false, executionMode: 'sequential' } : { executionProviders: ['cpu'], enableCpuMemArena: false, enableMemPattern: false, intraOpNumThreads: Math.max(2, Math.min(12, Math.ceil(os.cpus().length * .6))) });
// Without its memory pool the runtime is just as fast on the processor, and needs a few GB instead of 13.
async function open(m, on) { const s = await create(m.file, on); await m.session?.release?.(); m.session = s; m.on = on; }
async function ready(name, file, gpu) {
  let m = models.get(name); if (!m) { m = { name, file, runs: 0 }; if (gpu) await open(m, 'dml').catch(() => open(m, 'cpu')); else await open(m, 'cpu'); models.set(name, m); } return m;
}
async function run(m, l, r) {
  if (m.name === 'vocals') { const o = await m.session.run({ [m.session.inputNames[0]]: new ort.Tensor('float32', pic.toPicture(l, r), [1, 4, pic.BINS, pic.FRAMES]) }); return pic.toSound(o[m.session.outputNames[0]].data); }
  const x = new Float32Array(SIZE * 2); x.set(l); x.set(r, SIZE); const o = (await m.session.run({ mix: new ort.Tensor('float32', x, [1, 2, SIZE]) })).stems.data, cut = c => o.slice(c * SIZE, (c + 1) * SIZE);
  return m.name === 'base' ? [6, 7, 2, 3, 0, 1, 4, 5].map(cut) : [cut(PART[m.name] * 2), cut(PART[m.name] * 2 + 1)];      // base: vocals, bass, drums, the rest
}
// The parts of a song add up to nearly the song itself, and one part is never much louder than all of it. If not, the graphics card got it wrong.
function sane(m, o, l, r) {
  let err = 0, all = 1e-6, part = 0; for (let i = 0; i < l.length; i += 3) for (const [c, x] of [[0, l], [1, r]]) { let s = 0; for (let k = c; k < o.length; k += 2) s += o[k][i]; if (!Number.isFinite(s)) return false; err += (s - x[i]) ** 2; all += x[i] ** 2; part += s * s; }
  return all < 1 || (m.name === 'base' ? err / all < .1 : part / all < 2 && err / all < 2);
}
const send = (m, a) => frames.send(process.stdout, m, a);
process.stdin.on('end', () => process.exit()); process.stdout.on('error', () => process.exit());
try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* keeps normal priority */ }
let line = Promise.resolve(); frames.receive(process.stdin, (q, [l, r]) => { line = line.then(() => answer(q, l, r)); });
async function answer(q, l, r) {
  try {
    if (q.close) { for (const n of q.close) { const m = models.get(n); models.delete(n); await m?.session.release?.(); } return send({ id: q.id }); }
    const m = await ready(q.model, q.file, q.gpu); if (!l) return send({ id: q.id, ok: m.on });
    let t = performance.now(), o; try { o = await run(m, l, r); } catch (e) { e.gpu = m.on === 'dml'; throw e; } t = performance.now() - t; m.runs++;
    if (m.on === 'dml' && !sane(m, o, l, r)) { await open(m, 'cpu'); o = await run(m, l, r); }
    // A weak graphics chip can be slower than the processor. The first run includes warming up, so unless it was hopeless the second decides.
    else if (m.on === 'dml' && (m.runs === 2 && t > 4000 || m.runs === 1 && t > 20000)) { await open(m, 'cpu'); const c = performance.now(); o = await run(m, l, r); if (performance.now() - c > t) await open(m, 'dml'); }
    send({ id: q.id, ok: m.on, ms: Math.round(t) }, o);
  } catch (e) { send({ id: q.id, error: e.message || String(e), gpu: !!e.gpu }); }
}
