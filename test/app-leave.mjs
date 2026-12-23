import fs from 'fs';
// Leaving a song: early on its separation is dropped, past the halfway mark it is finished and kept.
export default async ({ p, app, wait, log, dir }) => {
  const open = (n, go) => app(([n, go]) => __app.load(__app.library.find(t => t.name.includes(n)), go), [n, go]), kept = () => fs.existsSync(dir + '/parts') ? fs.readdirSync(dir + '/parts').filter(n => n.endsWith('.json')).length : 0;
  await open('real', false); await wait(500); await open('mono', false); log('left early, progress now', await app(() => __app.studio.p)); await p.waitForFunction(() => __app.studio?.p >= .5, null, { timeout: 90000 });
  await app(() => __app.load({ name: 'Demo piece', demo: true }, false)); log('left late, kept so far', kept(), 'showing', await app(() => [document.querySelector('#split').hidden, __app.track.name])); for (let i = 0; i < 40 && !kept(); i++) await wait(1000); await wait(1500); log('kept', kept(), 'still on', await app(() => [__app.track.name, __app.song.studio, document.querySelector('#toast').className]));
};
