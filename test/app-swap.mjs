// The swap to the detailed split must not stop, skip or click.
export default async ({ p, app, wait, log }) => {
  await app(() => __app.play(true)); await p.click('#loop'); log('loop', await p.getAttribute('#loop', 'aria-pressed')); await wait(700);
  log(await app(async () => { const a = [__app.playing, __app.pos()], t = __app.ctx.currentTime; __app.swapSong({ ...__app.song }, __app.S.autoGain); await new Promise(r => setTimeout(r, 1500)); return [...a, __app.playing, 'drift ms', ((__app.pos() - a[1] - (__app.ctx.currentTime - t)) * 1000).toFixed(2)]; }));
  await app(() => __app.seek(__app.song.duration - 1)); await wait(400); await app(() => __app.swapSong({ ...__app.song }, __app.S.autoGain)); await wait(1500); log('across the loop point', await app(() => [__app.playing, __app.pos().toFixed(2)]));
};
