import fs from 'fs';
// Settings written by version 1.0 must open, keep the old room in the list, and move on to the new default.
export default async ({ p, app, wait, log, start, a, dir }) => {
  const old = JSON.parse(await app(() => JSON.stringify(__app.S))); await a.close(); const seven = [.7, 1, 0, .5, 0, .2, .3];
  const st = { ...old, version: 1, layout: '5.1 surround', phones: { ears: 'person', head: 95, fix: false, model: '', bass: 2, treble: 0 }, speakers: ['Front left', 'Centre', 'Front right'].map((name, i) => ({ ...old.speakers[0], id: 'o' + i, name, x: i - 1, z: -1.5, feed: i === 1 ? 'custom' : 'auto', mix: seven })) };
  fs.writeFileSync(dir + '/settings.json', JSON.stringify({ state: st, saved: { Den: { room: st.room, listener: st.listener, speakers: st.speakers } }, roots: [], mirror: true })); const n = await start(), q = f => n.p.evaluate(f); await new Promise(r => setTimeout(r, 400));
  log(await q(() => [__app.S.version, __app.S.layout, __app.S.phones.strength, __app.S.phones.ears, __app.S.phones.bass, document.querySelector('#mirror').checked, document.querySelector('#toast').textContent, [...document.querySelectorAll('#layout option')].map(o => o.textContent).join('|')]));
  await n.p.selectOption('#layout', { label: 'My room before the update' }); await new Promise(r => setTimeout(r, 300)); log(JSON.stringify(await q(() => __app.S.speakers.map(s => [s.name, s.feed, s.mix.join(' ')])))); await n.p.selectOption('#layout', { label: 'Den' }); await new Promise(r => setTimeout(r, 300)); log(await q(() => __app.S.speakers.length)); await n.a.close();
};
