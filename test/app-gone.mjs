// Taking speakers away while the head is followed. They must really go quiet, and later changes must still be heard.
import assert from 'node:assert';
export default async ({ app, p, shot, wait, log }) => {
  const left = () => app(() => [__app.room.speakers.size, __app.S.speakers.length]); await app(async () => { const { headMatrix } = await import('./js/head.js'); window.turn = y => __app.room.look(headMatrix({ yaw: y })); await __app.play(true); }); for (const y of [0, 12, 25]) { await app(y => turn(y), y); await wait(250); }
  assert(await app(() => [...__app.room.speakers.values()].every(s => s.pair)), 'the head was not followed'); const [n] = await left(); assert(n > 3);
  while ((await left())[1] > 2) { await app(() => { __app.sel = __app.S.speakers.at(-1).id; }); await p.keyboard.press('Delete'); await p.waitForFunction(() => __app.room.speakers.size === __app.S.speakers.length, null, { timeout: 5000 }).catch(() => { throw Error('a removed speaker is still playing'); }); await app(() => turn(Math.random() * 30)); }
  log('two left', await left()); await p.locator('#layout').selectOption({ label: '5.1 surround' }); await p.waitForFunction(() => __app.room.speakers.size === 6, null, { timeout: 8000 }); await app(() => turn(5)); await p.locator('#layout').selectOption({ label: 'Studio stereo' }); await p.waitForFunction(() => __app.room.speakers.size === 2, null, { timeout: 8000 }); await shot('gone'); log('switching setups works');
};
