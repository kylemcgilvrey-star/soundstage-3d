// Runs the AI model that separates a song into drums, bass, vocals and everything else. It runs in its own copy of Node:
// the model runtime crashes inside Electron, and this way a graphics driver problem can never take the app down either.
const os = require('node:os'), ort = require('onnxruntime-node'), frames = require('./frames.cjs');
const SIZE = 343980, mean = (o, k) => { const x = new Float32Array(SIZE), a = k * 2 * SIZE, b = a + SIZE; for (let i = 0; i < SIZE; i++) x[i] = (o[a + i] + o[b + i]) / 2; return x; };
let session, kind, runs = 0;
const open = async (file, on) => { const s = await ort.InferenceSession.create(file, on === 'dml' ? { executionProviders: ['dml', 'cpu'], enableMemPattern: false, executionMode: 'sequential' } : { executionProviders: ['cpu'], intraOpNumThreads: Math.max(2, Math.min(12, Math.ceil(os.cpus().length * .6))) }); await session?.release?.(); session = s; kind = on; };
const run = async (l, r) => { const x = new Float32Array(SIZE * 2); x.set(l); x.set(r, SIZE); const out = await session.run({ mix: new ort.Tensor('float32', x, [1, 2, SIZE]) }); return out.stems.data; };
// The four parts should add up to nearly the song itself. If they don't, the graphics card got it wrong.
function sane(o, l, r) { let err = 0, all = 1e-6; for (let i = 0; i < SIZE; i += 3) for (const [c, x] of [[0, l], [1, r]]) { let s = 0; for (let k = 0; k < 4; k++) s += o[(k * 2 + c) * SIZE + i]; if (!Number.isFinite(s)) return false; err += (s - x[i]) ** 2; all += x[i] ** 2; } return err / all < .1 || all < 1; }
const send = (m, a) => frames.send(process.stdout, m, a);
process.stdin.on('end', () => process.exit()); process.stdout.on('error', () => process.exit());
frames.receive(process.stdin, async (m, [l, r]) => {
  try {
    if (m.open) { try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* keeps normal priority */ } if (m.gpu) await open(m.open, 'dml').catch(() => open(m.open, 'cpu')); else await open(m.open, 'cpu'); return send({ id: m.id, ok: kind }); }
    let t = performance.now(), o = await run(l, r); t = performance.now() - t; const onGpu = kind === 'dml'; runs++;
    if (onGpu && !sane(o, l, r)) { await open(m.file, 'cpu'); o = await run(l, r); }
    // A weak graphics chip can be slower than the processor. The first run includes warming up, so unless it was hopeless the second decides.
    else if (onGpu && (runs === 2 && t > 4000 || runs === 1 && t > 20000)) { await open(m.file, 'cpu'); const c = performance.now(); o = await run(l, r); if (performance.now() - c > t) await open(m.file, 'dml'); }
    send({ id: m.id, ok: kind }, [mean(o, 3), mean(o, 1), o.slice(0, SIZE), o.slice(SIZE, 2 * SIZE)]);
  } catch (e) { send({ id: m.id, error: e.message || String(e) }); }
});
