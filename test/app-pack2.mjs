// Downloads the best models for real: stops half way, carries on, and checks they arrive whole. Run: PACK=<empty folder> MODEL=<htdemucs.onnx> test/app.mjs pack2
import assert from 'node:assert'; import fs from 'node:fs';
export default async ({ app, p, shot, wait, log }) => {
  assert(await app(() => __app.canStudio && !__app.hasBest)); await app(() => { __app.tab = 'song'; }); await wait(300); await p.getByRole('button', { name: 'Download the best models' }).click(); await wait(2500); await shot('pack'); log(await app(() => [...document.querySelectorAll('#body .note')].map(n => n.textContent).filter(t => /Downloading/.test(t)).join()));
  await p.getByRole('button', { name: 'Stop the download' }).click(); await wait(800); const kept = fs.readdirSync(process.env.PACK).map(f => [f, fs.statSync(process.env.PACK + '/' + f).size]); log('stopped with', kept); assert(kept.length && kept.some(k => k[0].endsWith('.part')));
  await p.getByRole('button', { name: 'Download the best models' }).click(); await p.waitForFunction(() => __app.hasBest, null, { timeout: 170000 }); log('done', fs.readdirSync(process.env.PACK).map(f => [f, fs.statSync(process.env.PACK + '/' + f).size])); await wait(400); await shot('pack-done'); assert(await p.getByRole('button', { name: /^Best/ }).isVisible());
};
