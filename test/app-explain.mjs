// Every setting explains itself: goes through all tabs and lists any that don't.
import assert from 'node:assert';
export default async ({ app, p, shot, wait, log }) => {
  const plain = ['Width', 'Height', 'Depth', 'Colour'], look = () => app(() => [...document.querySelectorAll('#body .f, #body .check')].filter(f => !(f.matches('.check') ? f.parentElement : f).querySelector('.why')).map(f => f.querySelector('label')?.textContent || f.textContent));
  const missing = {}; for (const t of ['speaker', 'mixer', 'room', 'song', 'phones']) { await app(t => { const s = __app; if (t === 'speaker') { s.sel = s.S.speakers[0].id; s.S.speakers[0].autoAim = false; s.S.speakers[0].motion.kind = 'eight'; } s.tab = t; s.changed(); }, t); await wait(500); missing[t] = await look(); await shot('explain-' + t); }
  await app(() => { __app.tab = 'speaker'; document.querySelector('#body').scrollTop = 700; }); await wait(300); await shot('explain-speaker2');
  await app(() => __app.addThing('couch')); await wait(400); missing.thing = (await look()).filter(n => !plain.includes(n)); await shot('explain-thing'); log(missing);
  assert.deepEqual([...missing.speaker, ...missing.mixer, ...missing.song, ...missing.phones], []); assert.deepEqual(missing.room.filter(n => !/wall|Floor|Ceiling/.test(n)), []);
  await p.hover('#echoChip'); await wait(700); assert.match(await p.textContent('#tip'), /bounces/); assert(await p.isVisible('#tip')); await shot('explain-tip'); await p.mouse.move(700, 450); await wait(100); assert(!await p.isVisible('#tip'));
  await p.uncheck('#explain'); assert.equal(await app(() => [...document.querySelectorAll('.why')].filter(e => e.offsetHeight).length), 0); await p.selectOption('#gfx', 'light'); assert.equal(await app(() => __app.stage.fine), false); await p.check('#explain'); await p.selectOption('#gfx', 'auto');
};
