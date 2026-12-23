// Head tracking with a drawn head as the camera picture: ahead, 30 degrees to its left, 30 to its right, then 15 up. It repeats.
import assert from 'node:assert'; import path from 'node:path';
export default async ({ a, start, log }) => {
  await a.close(); const s = await start(['--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + path.resolve('test/fixtures/head-turn.mjpeg')]), p = s.p, app = (f, x) => p.evaluate(f, x), shot = n => p.screenshot({ path: `/tmp/shot-${n}.png` });
  await p.waitForTimeout(1500); await app(() => { __app.tab = 'phones'; }); await p.locator('#headChip').click(); await p.waitForFunction(() => __app.tracker?.pose?.found, null, { timeout: 45000 }); log('face found on', await app(() => __app.tracker.cam.name));
  await p.locator('#loop').click(); await app(() => __app.play(true)); await p.waitForTimeout(500);
  // Watch a whole round of the picture. The room must follow, and sound must not jump or stop.
  const r = await app(async () => {
    const c = __app.ctx, out = [], ms = [], place = {}; let n = 0, last = null; const an = new AnalyserNode(c, { fftSize: 2048 }); __app.room.sum.connect(an); const buf = new Float32Array(2048); let jump = 0, quiet = 0, looks = 0;
    const t0 = performance.now(); while (performance.now() - t0 < 24000) { await new Promise(q => setTimeout(q, 40)); const q = __app.tracker.pose; if (q !== last) { last = q; n++; } out.push([(performance.now() - t0) / 1000, q.yaw, q.pitch, q.found]); ms.push(__app.tracker.ms); an.getFloatTimeDomainData(buf); let e = 0; for (let i = 1; i < 2048; i++) { e = Math.max(e, Math.abs(buf[i])); jump = Math.max(jump, Math.abs(buf[i] - buf[i - 1])); } if (e < 1e-4) quiet++; }
    ms.sort((x, y) => x - y); const sp = [...__app.room.speakers.values()]; return { out, rate: n / 24, ms: ms[ms.length >> 1], jump, quiet, pairs: sp.filter(s => s.pair).length, speakers: sp.length, slots: Math.max(...sp.map(s => s.slots.length)), playing: __app.playing };
  });
  const yaw = r.out.map(v => v[1]), pitch = r.out.map(v => v[2]); console.log(`readings ${r.rate.toFixed(0)} a second, ${r.ms.toFixed(0)} ms each, yaw ${Math.min(...yaw).toFixed(1)} to ${Math.max(...yaw).toFixed(1)}, pitch ${Math.min(...pitch).toFixed(1)} to ${Math.max(...pitch).toFixed(1)}, biggest step in the sound ${r.jump.toFixed(3)}, silent moments ${r.quiet}, filters kept ${r.slots}`);
  for (let i = 0; i < r.out.length; i += 25) console.log(r.out[i].slice(0, 3).map(v => v.toFixed(1)).join('  '));
  assert(r.playing, 'stopped playing'); assert.equal(r.pairs, r.speakers); assert(Math.max(...yaw) - Math.min(...yaw) > 48 && Math.max(...yaw) - Math.min(...yaw) < 75, 'yaw range'); assert(r.slots < 6);
  await shot('head'); await app(() => __app.recentre()); await p.waitForTimeout(300); await app(() => __app.setMode('song', 'receiver')); await p.waitForTimeout(500); assert.equal(await app(() => __app.tracker), null, 'still on with a receiver'); assert(await p.locator('#headChip').isHidden()); await app(() => __app.setMode('song', 'phones'));
  await app(() => __app.headOn(true)); assert(await app(() => !!__app.tracker)); await p.waitForTimeout(700); await app(() => __app.headOn(false)); await p.waitForTimeout(700); assert.deepEqual(await app(() => [__app.tracker, __app.room.head, [...__app.room.speakers.values()].some(s => s.pair), document.querySelector('#headOn').checked]), [null, null, false, false]); log('off again'); await shot('head-off'); await s.a.close();
};
