// A graphics card that fails must never cost you the separation. BREAK says how: run (every time), exit (it takes the program down), or fast for none of that, to try long songs. Needs MODEL and SONG, a few seconds long.
import assert from 'node:assert'; import fs from 'node:fs';
export default async ({ app, p, log, dir }) => {
  await p.waitForFunction(f => __app.library.some(t => t.path === f), process.env.SONG); await app(f => __app.load(__app.library.find(t => t.path === f), false), process.env.SONG);
  const r = await app(async () => { const s = __app.studio; await s?.done; return [__app.song.studio, !!s?.failed, s?.on, document.querySelector('#toast').textContent]; }); log(process.env.BREAK, r, fs.existsSync(dir + '/separator.log') ? fs.readFileSync(dir + '/separator.log', 'utf8') : 'nothing noted'); assert(r[0] && !r[1], 'the song was not separated');
};
