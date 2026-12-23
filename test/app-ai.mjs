import fs from 'fs';
// Plays a real song while it is being separated, then opens it again from the kept copy and exports it.
export default async ({ p, app, shot, wait, log, dir }) => {
  const f = process.env.SONG || '/tmp/music/Album/real.flac'; log('ready for separation', await app(() => __app.canStudio)); await p.click('#loop'); const t = Date.now();
  await app(async f => { const l = __app.library.find(t => t.path === f); await __app.load(l, true); }, f); log('playing after', Date.now() - t, 'ms, studio', await app(() => __app.song.studio)); await wait(4000); await shot('ai-busy');
  await app(() => { window.gap = 0; window.lastT = performance.now(); const b = new Float32Array(1024); setInterval(() => { __app.room.scope[0].getFloatTimeDomainData(b); let m = 0; for (const v of b) m = Math.max(m, Math.abs(v)); if (__app.playing && m < 1e-4) window.gap++; }, 30); });
  await p.waitForFunction(() => !__app.studio, null, { timeout: 170000 }); log('separated after', Date.now() - t, 'ms', await app(() => [__app.song.studio, __app.playing, +__app.pos().toFixed(1), __app.song.cutoff, 'silent moments ' + window.gap, document.querySelector('#toast').textContent])); await app(() => { __app.tab = 'song'; }); await shot('ai-done'); await wait(1500);
  log('kept', fs.readdirSync(dir + '/parts').map(n => n.slice(0, 6) + n.slice(40) + ' ' + fs.statSync(dir + '/parts/' + n).size)); await app(() => { window.first = [0, 1, 2, 3, 4].map(c => __app.song.layers.getChannelData(c).slice(480000, 960000)); });
  const t2 = Date.now(); await app(async () => __app.load(__app.track, false)); log('opened again in', Date.now() - t2, 'ms', await app(() => [__app.song.studio, __app.song.cutoff, ...window.first.map((a, c) => { const b = __app.song.layers.getChannelData(c); let e = 0, s = 0; for (let i = 0; i < a.length; i++) { e += (a[i] - b[i + 480000]) ** 2; s += a[i] ** 2; } return (10 * Math.log10(e / s)).toFixed(0) + ' dB'; })]));
  log('exported', await app(() => __app.doExport('flac', 24, '/tmp/ai-out.flac')));
};
