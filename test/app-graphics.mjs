// Pictures of the room in both qualities, and how long one takes.
import assert from 'node:assert';
export default async ({ app, p, shot, wait }) => {
  const at = (x, y, z, a, b, c) => app(v => { const s = __app.stage; s.fly = null; s.cam.position.set(...v.slice(0, 3)); s.c.target.set(...v.slice(3)); s.c.minDistance = .1; s.c.update(); s.draw(performance.now(), .01); }, [x, y, z, a, b, c]);
  await app(() => { __app.tab = 'room'; document.querySelector('#names').click(); }); await p.getByRole('button', { name: /^Living room/ }).first().click(); await wait(900); await app(() => { __app.sel = null; }); await shot('gfx-light');
  console.log('first picture', await app(() => { const t = performance.now(); __app.stage.setQuality('high'); __app.stage.draw(performance.now(), .01); const px = new Uint8Array(4), g = __app.stage.r.getContext(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return Math.round(performance.now() - t); }), 'ms'); await shot('gfx-high');
  await at(1.6, 1.5, 1.2, -.2, .9, -2); await shot('gfx-inside'); const q = await app(() => { const s = __app.S.speakers.find(s => s.type === 'tower'), a = __app.stage.items.get(s.id).a; return [s.x + a[0] * 1.3 + .5, s.y + .35, s.z + a[2] * 1.3, s.x, s.y - .1, s.z]; }); await at(...q); await shot('gfx-speaker'); await at(1.1, 1.6, -.4, 0, 1, 1.3); await shot('gfx-you');
  const err = await app(() => __app.stage.r.getContext().getError()); assert.equal(err, 0);
};
