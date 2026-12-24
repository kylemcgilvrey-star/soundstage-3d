const { app, BrowserWindow, protocol, ipcMain, dialog, shell, session, net, globalShortcut, Menu, MessageChannelMain } = require('electron');
const os = require('node:os'), path = require('node:path'), fs = require('node:fs/promises'), { existsSync, readFileSync, rmSync, createReadStream } = require('node:fs'), { spawn, execFile, execFileSync } = require('node:child_process'), { pathToFileURL } = require('node:url'), { createHash } = require('node:crypto');
const here = __dirname, ui = path.join(here, 'renderer');
const AUDIO = ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wma', 'aif', 'aiff', 'alac', 'ape', 'mka', 'webm', 'mp4', 'm4b', 'wv', 'ac3', 'dts'];
const isAudio = p => AUDIO.includes(path.extname(p).slice(1).toLowerCase()), SETUP = 'stage3d';
let win; const store = () => path.join(app.getPath('userData'), 'settings.json');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_, argv) => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); const f = argv.slice(1).filter(openable); if (f.length) win.webContents.send('open', f); });
const openable = p => !p.startsWith('-') && (isAudio(p) || p.toLowerCase().endsWith('.' + SETUP)) && existsSync(p);

app.whenReady().then(() => {
  putBack();      // only does something if the app was cut off while it had changed the Windows sound settings
  protocol.handle('app', req => {
    const file = path.normalize(path.join(ui, decodeURIComponent(new URL(req.url).pathname)));
    return file.startsWith(ui + path.sep) ? net.fetch(pathToFileURL(file).toString()) : new Response('', { status: 403 });
  });
  // Nothing in the window goes online. This also keeps the parts made by others from reporting how they are used.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_, done) => done({ cancel: true }));
  // "media" lets the app list output devices by name, and open the camera for head tracking. Never the microphone.
  session.defaultSession.setPermissionCheckHandler((_, p) => ['media', 'speaker-selection', 'fullscreen', 'display-capture'].includes(p));
  session.defaultSession.setPermissionRequestHandler((_, p, done, d) => done(p === 'media' ? !!d.requestingUrl?.startsWith('app://ui/') && !!d.mediaTypes?.length && d.mediaTypes.every(t => t === 'video') : ['speaker-selection', 'fullscreen', 'display-capture'].includes(p)));
  // Live mode: hand over the PC's sound. The picture is only this window, and the page drops it at once.
  session.defaultSession.setDisplayMediaRequestHandler((req, done) => done(req.frame?.url.startsWith('app://ui/') ? { video: req.frame, audio: 'loopback' } : {}));
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 940, minHeight: 620, show: false, backgroundColor: '#1c0b0e', title: 'Soundstage 3D', icon: path.join(here, 'build', 'icon.png'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#1c0b0e', symbolColor: '#f8ebe4', height: 51 },
    webPreferences: { preload: path.join(here, 'preload.cjs'), sandbox: true, spellcheck: false, contextIsolation: true, backgroundThrottling: false, additionalArguments: process.env.STAGE_TEST ? ['--stage-test'] : [] },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('before-input-event', (_, i) => { if (i.type === 'keyDown' && i.key === 'F11') win.setFullScreen(!win.isFullScreen()); if (i.type === 'keyDown' && i.key === 'F12' && !app.isPackaged) win.webContents.toggleDevTools(); });
  win.on('closed', () => { win = null; });
  win.loadURL('app://ui/index.html');
});
app.on('window-all-closed', () => app.quit());

const on = (name, fn) => ipcMain.handle(name, async (_, ...a) => { try { return { ok: await fn(...a) }; } catch (e) { return { error: e.message || String(e) }; } });
on('startup', async () => ({ settings: await fs.readFile(store(), 'utf8').then(JSON.parse).catch(() => null), music: app.getPath('music'), files: process.argv.slice(1).filter(openable), version: app.getVersion(), system: { windows: process.platform === 'win32', selfFree: process.platform === 'win32' && Number(os.release().split('.')[2]) >= 19041 } }));
on('soundSettings', async what => { if (process.platform !== 'win32') return; if (what === 'speakers') spawn('control.exe', ['mmsys.cpl,,0'], { detached: true, stdio: 'ignore' }).unref(); else await shell.openExternal(what === 'camera' ? 'ms-settings:privacy-webcam' : 'ms-settings:sound'); });
// Works while a game is in front.
on('centreKey', want => { const k = 'Control+Alt+Home'; if (!want) globalShortcut.unregister(k); else if (!globalShortcut.isRegistered(k)) return globalShortcut.register(k, () => win?.webContents.send('key', 'centre')); return true; });
let saving = Promise.resolve();
on('saveSettings', s => saving = saving.catch(() => {}).then(async () => { const t = store() + '.tmp'; await fs.writeFile(t, JSON.stringify(s)); await fs.rename(t, store()); }));
on('pickSongs', async () => (await dialog.showOpenDialog(win, { title: 'Add songs', defaultPath: app.getPath('music'), properties: ['openFile', 'multiSelections'], filters: [{ name: 'Music', extensions: AUDIO }] })).filePaths);
on('pickFolder', async () => (await dialog.showOpenDialog(win, { title: 'Add a music folder', defaultPath: app.getPath('music'), properties: ['openDirectory'] })).filePaths[0]);

// Every song under the given files and folders.
on('scan', async roots => {
  const out = [], seen = new Set();
  const walk = async (p, depth) => {
    if (out.length >= 20000 || depth > 12) return; const st = await fs.stat(p).catch(() => null); if (!st) return;
    if (st.isDirectory()) { const list = await fs.readdir(p, { withFileTypes: true }).catch(() => []); for (const e of list) if (!e.name.startsWith('.') && !e.name.startsWith('$') && !e.isSymbolicLink() && (e.isDirectory() || isAudio(e.name))) await walk(path.join(p, e.name), depth + 1); }
    else if (isAudio(p) && !seen.has(p)) { seen.add(p); out.push({ path: p, name: path.basename(p, path.extname(p)), folder: path.basename(path.dirname(p)) }); }
  };
  for (const r of roots) await walk(r, 0); return out;
});
let mm; on('tags', async (p, art) => {
  mm ||= await import('music-metadata'); const m = await mm.parseFile(p, { duration: false, skipCovers: !art }), c = m.common, f = m.format, pic = art && c.picture?.[0];
  return { title: c.title, artist: c.artist, album: c.album, seconds: f.duration, kbps: f.bitrate ? Math.round(f.bitrate / 1000) : null, lossless: f.lossless, codec: f.codec || f.container, art: pic && pic.data.length < 8e6 ? { type: pic.format, data: pic.data } : null };
});
on('read', async p => { if (!isAudio(p)) throw new Error('That is not a music file.'); const b = await fs.readFile(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });

const ffmpeg = () => { const packed = path.join(process.resourcesPath || '', 'ffmpeg.exe'); return app.isPackaged && existsSync(packed) ? packed : process.env.FFMPEG || 'ffmpeg'; };
// Formats the built-in decoder can't open go through FFmpeg.
on('convert', p => new Promise((ok, no) => {
  if (!isAudio(p)) return no(new Error('That is not a music file.'));
  const f = spawn(ffmpeg(), ['-v', 'error', '-nostdin', '-i', p, '-vn', '-map', '0:a:0', '-ar', '48000', '-ac', '2', '-f', 'f32le', '-'], { windowsHide: true }), out = []; let size = 0;
  f.stdout.on('data', d => { out.push(d); if ((size += d.length) > 1.2e9) f.kill(); }); f.stderr.resume();
  f.on('error', no); f.on('close', c => { if (!size || (c && size < 4e5)) return no(new Error('This file could not be read. It may be damaged or copy-protected.')); const b = Buffer.concat(out); ok(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); });
}));

// ---------- 7.1 from games
// Games only send 7.1 when Windows says its default output has 7.1 speakers. So while this is on, the default is a virtual
// 7.1 device, the app records everything sent to it, and plays the result on the real headphones. All of it is put back after.
const gameDir = () => path.join(process.resourcesPath || '', 'surround'), helper = () => process.env.SURROUND || path.join(gameDir(), 'surround.exe'), cableSetup = () => path.join(gameDir(), 'vbcable', 'VBCABLE_Setup_x64.exe'), noteFile = () => path.join(app.getPath('userData'), 'windows-sound.json');
const ask = (...a) => new Promise((ok, no) => { const t = Date.now(); execFile(helper(), a, { windowsHide: true, timeout: a[0] === 'install' ? 200000 : a[0] === 'tone' ? 20000 : 12000 }, (e, out, err) => { if (process.env.STAGE_TEST) console.log('helper', a[0], Date.now() - t + ' ms', e ? String(err).trim() || e.message : ''); e ? no(new Error(String(err).trim() || 'Windows did not answer in time. Try again, or restart the PC.')) : ok(out); }); }), askNow = (...a) => String(execFileSync(helper(), a, { windowsHide: true, timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }));
const lines = t => t.split(/\r?\n/).filter(Boolean).map(l => JSON.parse(l)), virtual = list => list.find(d => /^CABLE Input/i.test(d.name)) || list.find(d => /VB-Audio Virtual Cable/i.test(d.name) && !/16 ?ch/i.test(d.name)) || null;
let game = null;
const altered = (list, n) => { const d = list.find(d => d.id === n.device); return d && (d.channels !== n.format.channels || d.mask !== n.format.mask); };
function putBack() {
  if (!existsSync(noteFile())) return; try {
    const n = JSON.parse(readFileSync(noteFile(), 'utf8')), list = lines(askNow('list')), now = list.find(d => d.usual);
    if (now?.id === n.device && list.some(d => d.id === n.was)) askNow('default', n.was); if (n.format && altered(list, n) && list.some(d => d.id === n.device)) askNow('format', n.device, ...[n.format.channels, n.format.mask, n.format.bits, n.format.rate].map(String));
  } catch (e) { console.warn('sound settings', e.message); } rmSync(noteFile(), { force: true });
}
const gameStatus = async () => { if (!existsSync(helper())) return { supported: false }; const list = lines(await ask('list')); return { supported: true, device: virtual(list), usual: list.find(d => d.usual)?.name || '', canInstall: existsSync(cableSetup()), on: !!game }; };
const stopGame = () => { const g = game; game = null; if (g) { g.port.close(); g.child.stdin.end(); setTimeout(() => g.child.kill(), 1500).unref(); } putBack(); };
on('gameStatus', gameStatus);
on('gameOn', async (wide = true) => {      // wide: 7.1 for games. Otherwise plain stereo, for everything the PC plays.
 
  if (game) stopGame(); const list = lines(await ask('list')), d = virtual(list), was = list.find(x => x.usual); if (!d) throw new Error('The virtual 7.1 device is not installed yet.');
  await fs.writeFile(noteFile(), JSON.stringify({ device: d.id, was: was && was.id !== d.id ? was.id : null, format: { channels: d.channels, mask: d.mask, bits: d.bits, rate: d.rate } }));
  try {
    await (wide ? ask('set71', d.id) : ask('format', d.id, '2', '3', '24', '48000')); await ask('volume', d.id, '1'); await ask('default', d.id); const now = virtual(lines(await ask('list')));
    const child = spawn(helper(), ['capture', d.id], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }), { port1, port2 } = new MessageChannelMain(), me = { child, port: port1, id: d.id }; let said = '';
    const format = await new Promise((ok, no) => {
      let head = Buffer.alloc(0), going = false, rest = Buffer.alloc(0); const step = { size: 0 }, late = setTimeout(() => no(new Error('The virtual device did not answer.')), 8000);
      child.stdout.on('data', b => {
        if (!going) { head = Buffer.concat([head, b]); const i = head.indexOf(10); if (i < 0) return; going = true; clearTimeout(late); const f = JSON.parse(head.subarray(0, i)); step.size = f.channels * 4; b = head.subarray(i + 1); ok(f); }
        if (rest.length) b = Buffer.concat([rest, b]); const whole = b.length - b.length % step.size; rest = Buffer.from(b.subarray(whole)); if (whole) port1.postMessage(new Uint8Array(b.subarray(0, whole)));      // a fresh copy each time
      });
      let part = ''; child.stderr.on('data', b => { const all = (part + b).split(/\r?\n/); part = all.pop(); for (const l of all) { const v = l.match(/^\{"volume":([\d.]+)\}$/); if (v) port1.postMessage(+v[1]); else if (l.trim()) said = l.trim(); } });
      child.on('error', no); child.on('exit', () => { clearTimeout(late); no(new Error(said || 'The virtual device could not be opened.')); if (game === me) { stopGame(); win?.webContents.send('game-end', said); } });
    });
    child.stdin.on('error', () => {}); game = me; win.webContents.postMessage('game-sound', null, [port2]); return { format, device: now };
  } catch (e) { stopGame(); throw e; }
});
on('gameOff', () => stopGame());
on('gamePlayers', async () => { const id = game?.id, all = game ? lines(await ask('players')) : []; return all.map(p => ({ name: p.name, active: p.active, here: p.device === id })); });
on('gameTone', async () => { const d = virtual(lines(await ask('list'))); if (d) await ask('tone', d.id); });
// Adding a sound device makes Windows switch to it, for speakers and microphone alike. That is undone straight away.
on('gameInstall', async () => {
  if (!existsSync(cableSetup())) { await shell.openExternal('https://vb-audio.com/Cable/'); return { opened: true }; } const before = JSON.parse(await ask('roles')); await ask('install', cableSetup());
  let d = null; for (let i = 0; i < 25 && !d; i++) { await new Promise(r => setTimeout(r, 800)); d = virtual(lines(await ask('list'))); } await new Promise(r => setTimeout(r, 1500));
  const after = JSON.parse(await ask('roles')); for (const r of before) if (after.find(x => x.flow === r.flow && x.role === r.role)?.id !== r.id) await ask('role', r.id, String(r.role)).catch(() => {}); return { found: !!d };
});
on('openLink', async what => shell.openExternal({ cable: 'https://vb-audio.com/Cable/' }[what]));
app.on('will-quit', () => { if (game) stopGame(); });

// ---------- the AI separator
const frames = require('./separator/frames.cjs'), aiDir = () => app.isPackaged ? path.join(process.resourcesPath, 'separator') : path.join(here, 'separator'), base = () => app.isPackaged ? path.join(aiDir(), 'htdemucs.onnx') : process.env.MODEL || path.join(here, 'vendor', 'htdemucs.onnx');
// The best separation needs three more models. They are large, so they are only downloaded when you ask for them, from the exact versions named here.
const HUB = process.env.STAGE_TEST && process.env.HUB || 'https://huggingface.co/', PACK = [
  ['vocals', 'phuongnse/mel-roformer-kim-onnx/resolve/9151f81ee8e4f7dd96598dbeeb1b186b939911be/mel-roformer.fp16.onnx', 'adcbbb826f12453fbb86652b503242d565a9c81cdef1bca2fe0e54752eba91ef', 464050097],
  ['drums', 'StemSplitio/htdemucs-ft-onnx/resolve/8616370ed541bc183dbe15fb0d54d5f49918f47e/htdemucs_ft_drums_fp16weights.onnx', '047764dff888cfb87da917013377d4ec7a134f7419cbe486d9c339aa17975ddd', 165612636],
  ['bass', 'StemSplitio/htdemucs-ft-onnx/resolve/8616370ed541bc183dbe15fb0d54d5f49918f47e/htdemucs_ft_bass_fp16weights.onnx', 'b533037176b14b2df31c92a5d5b3d5660d0811b9b360d3db761964768b079961', 165612636],
];
const packDir = () => process.env.PACK || path.join(app.getPath('userData'), 'models'), packFile = n => path.join(packDir(), `${n}-${PACK.find(p => p[0] === n)[2].slice(0, 8)}.onnx`), modelFile = n => n === 'base' ? base() : packFile(n), havePack = () => PACK.every(([n]) => existsSync(packFile(n)));
let getting = null;
on('packGet', async () => {
  if (getting) return; const stop = getting = new AbortController(), total = PACK.reduce((a, p) => a + p[3], 0); let before = 0, told = 0; try {
    await fs.mkdir(packDir(), { recursive: true }); const room = await fs.statfs(packDir()).catch(() => null); if (room && room.bavail * room.bsize < total * 1.2) throw new Error('There is not enough free disk space. It needs about 1 GB.');
    for (const [n, url, sum, size] of PACK) {
      if (!existsSync(packFile(n))) {
        const part = packFile(n) + '.part', hash = createHash('sha256'); let watch; const stuck = new AbortController(), alive = () => { clearTimeout(watch); watch = setTimeout(() => stuck.abort(), 40000); }; let at = (await fs.stat(part).catch(() => null))?.size || 0; if (at >= size) { await fs.rm(part, { force: true }); at = 0; }      // carries on with what an interrupted download left
        if (at) for await (const b of createReadStream(part)) hash.update(b); alive(); const r = await session.fromPartition('models').fetch(HUB + url, { signal: AbortSignal.any([stop.signal, stuck.signal]), headers: at ? { Range: `bytes=${at}-` } : {} }); if (!r.ok) throw new Error(`The download site answered with an error (${r.status}).`); if (at && r.status !== 206) throw new Error('The download could not be continued. Try again.');
        const f = await fs.open(part, 'a'); try { for await (const b of r.body) { alive(); hash.update(b); await f.writeFile(b); at += b.length; if (Date.now() - told > 200) { told = Date.now(); win?.webContents.send('pack', (before + at) / total); } } } finally { clearTimeout(watch); await f.close(); }
        if (hash.digest('hex') !== sum) { await fs.rm(part, { force: true }); throw new Error('The download arrived damaged. Try again.'); } await fs.rename(part, packFile(n));
      } before += size;
    } return true;
  } catch (e) { if (stop.signal.aborted) return false; throw e.cause || e.name === 'AbortError' || /net::|fetch|terminated|aborted/i.test(e.message) ? new Error('The download stopped. Check the internet connection and try again: it carries on where it left off.') : e; } finally { getting = null; }
});
on('packStop', () => getting?.abort());
// What went wrong, for when a song can't be separated. Kept in the app's data folder and shown in the app.
const note = async t => { const f = path.join(app.getPath('userData'), 'separator.log'); try { if ((await fs.stat(f).catch(() => null))?.size > 1e5) await fs.rm(f); await fs.appendFile(f, `${new Date().toISOString()} ${t}\n`); } catch { /* not worth stopping for */ } };
on('partsNote', t => note(String(t).slice(0, 500)));
let ai = null, aiId = 0; const waiting = new Map(), GPU = process.platform === 'win32' || !!(process.env.STAGE_TEST && process.env.BREAK), gpuTrouble = new Map();      // model: how often the graphics card failed it
function startAi() {
  const own = path.join(aiDir(), 'node.exe'), child = spawn(app.isPackaged ? own : process.env.NODE || 'node', [path.join(aiDir(), 'splitter.cjs')], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, NODE_OPTIONS: '' } }), me = { child, known: new Set() }; let said = '';
  child.stderr.on('data', d => { said = (said + d).slice(-400); });
  frames.receive(child.stdout, (m, parts) => { const w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); clearTimeout(w.t); m.error ? w.no(Object.assign(new Error(m.error), { gpu: m.gpu })) : w.ok({ on: m.ok, ms: m.ms, parts }); });
  const gone = why => { if (ai === me) ai = null; for (const [id, w] of waiting) if (w.me === me) { waiting.delete(id); clearTimeout(w.t); w.no(Object.assign(new Error(w.slow ? 'It took too long.' : `The separator stopped (${why?.message || why}). ${said.trim()}`.trim()), { died: true })); } };
  child.on('error', gone); child.on('exit', (code, sig) => gone(code ?? sig)); child.stdin.on('error', () => {});
  me.ask = (msg, ms, arrays) => new Promise((ok, no) => { const id = ++aiId, w = { ok, no, me, t: setTimeout(() => { w.slow = true; child.kill(); }, ms) }; waiting.set(id, w); frames.send(child.stdin, { id, ...msg }, arrays); }); return me;
}
const endAi = () => { const a = ai; ai = null; a?.child.kill(); };
on('partsReady', () => existsSync(base()) ? { best: havePack(), size: PACK.reduce((a, p) => a + p[3], 0), getting: !!getting } : null);
// One piece of sound through one model. Without sound it only gets the model ready.
//
// Graphics cards fail in many ways: the driver restarts, or a game has taken all the memory. A model that fails there gets one more try in a
// fresh program with all of the card's memory free again, and after that it runs on the processor. Other models may still use the card.
let aiQueue = Promise.resolve(), aiRest; on('partsRun', (model, l, r) => { const job = aiQueue.then(async () => {
  clearTimeout(aiRest); const file = modelFile(model); let again = 0; try { for (;;) {
    const gpu = GPU && (gpuTrouble.get(model) || 0) < 2, a = ai ||= startAi(), q = { model, file, gpu };
    try { if (!a.known.has(model)) { await a.ask(q, 180000); a.known.add(model); } return l ? await a.ask(q, gpu ? 90000 : 400000, [l, r]) : null; }
    catch (e) { note(`${model} on the ${gpu ? 'graphics card' : 'processor'}: ${e.message}`); endAi(); if (gpu) { gpuTrouble.set(model, e.gpu ? (gpuTrouble.get(model) || 0) + 1 : 2); continue; } if (!again++) continue; throw e; }
  } } finally { clearTimeout(aiRest); aiRest = setTimeout(endAi, 60000); }      // frees the memory once no song needs it
}); aiQueue = job.catch(() => {}); return job; });
app.on('will-quit', () => ai?.child.kill());

// Finished separations are kept, so a song is ready at once the next time. The oldest go when the space is used up.
const KEEP = 6e9, partsDir = () => path.join(app.getPath('userData'), 'parts');
const partsFile = async (p, how) => { if (!isAudio(p)) throw new Error('That is not a music file.'); const st = await fs.stat(p); return path.join(partsDir(), createHash('sha1').update([p, st.size, Math.round(st.mtimeMs), how === 'best' ? 'best-1' : 'base-2'].join('|')).digest('hex')); };
const pipe = (args, input) => new Promise((ok, no) => { const f = spawn(ffmpeg(), ['-v', 'error', '-nostdin', '-y', ...args], { windowsHide: true }), out = []; f.stdout.on('data', d => out.push(d)); f.stderr.resume(); f.stdin.on('error', () => {}); f.on('error', no); f.on('close', c => c ? no(new Error('FFmpeg failed.')) : ok(Buffer.concat(out))); f.stdin.end(input); });
const RAW = ['-f', 'f32le', '-ar', '44100', '-ch_layout', '5.0'];
on('partsGet', async (p, how) => { const f = await partsFile(p, how); if (!existsSync(f + '.json')) return null; const meta = JSON.parse(await fs.readFile(f + '.json', 'utf8')), b = await pipe(['-i', f + '.flac', '-af', 'volume=2', '-f', 'f32le', '-']); if (b.length !== meta.bytes) return null; const now = new Date(); fs.utimes(f + '.flac', now, now).catch(() => {}); return { meta, data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; });
on('partsPut', async (p, how, data, meta) => {
  const f = await partsFile(p, how), dir = partsDir(); await fs.mkdir(dir, { recursive: true }); const tmp = f + '.part'; try { await pipe([...RAW, '-i', 'pipe:0', '-af', 'volume=.5', '-c:a', 'flac', '-sample_fmt', 's32', '-f', 'flac', tmp], Buffer.from(data)); await fs.rename(tmp, f + '.flac'); } finally { await fs.rm(tmp, { force: true }); }
  await fs.writeFile(f + '.json', JSON.stringify({ ...meta, bytes: data.byteLength })); const all = []; for (const n of await fs.readdir(dir)) if (/^[0-9a-f]{40}\.flac$/.test(n)) { const st = await fs.stat(path.join(dir, n)); all.push([st.mtimeMs, st.size, path.join(dir, n)]); }
  let sum = 0; for (const [, size, n] of all.sort((a, b) => b[0] - a[0])) if ((sum += size) > KEEP) { await fs.rm(n.replace(/flac$/, 'json'), { force: true }); await fs.rm(n, { force: true }); }
});

const FORMATS = { wav: ['WAV', 'wav'], flac: ['FLAC', 'flac'], mp3: ['MP3', 'mp3'] };
on('askSave', async (name, kind, dir) => { const [label, ext] = kind === 'setup' ? ['Speaker setup', SETUP] : FORMATS[kind]; const r = await dialog.showSaveDialog(win, { defaultPath: path.join(dir || app.getPath(kind === 'setup' ? 'documents' : 'music'), name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 120) + '.' + ext), filters: [{ name: label, extensions: [ext] }] }); return r.canceled ? null : r.filePath; });
on('writeSong', async (file, kind, wav, source, title) => {
  const data = Buffer.from(wav); if (kind === 'wav') { await fs.writeFile(file, data); return file; }
  const tmp = file + '.part'; const args = ['-v', 'error', '-y', '-f', 'wav', '-i', 'pipe:0'];
  if (source && existsSync(source)) args.push('-i', source, '-map', '0:a', '-map', '1:v?', '-c:v', 'copy', '-disposition:v', 'attached_pic', '-map_metadata', '1'); if (title) args.push('-metadata', 'title=' + title);
  args.push(...(kind === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', '320k', '-id3v2_version', '3', '-f', 'mp3'] : ['-c:a', 'flac', '-compression_level', '8', '-f', 'flac']), tmp);
  const run = a => new Promise((ok, no) => { const f = spawn(ffmpeg(), a, { windowsHide: true }); let err = ''; f.stderr.on('data', d => { err = (err + d).slice(-400); }); f.stdin.on('error', () => {}); f.on('error', no); f.on('close', c => c ? no(new Error(err.trim() || 'Could not write the file.')) : ok()); f.stdin.end(data); });
  try { await run(args).catch(() => run(['-v', 'error', '-y', '-f', 'wav', '-i', 'pipe:0', ...args.slice(args.indexOf('-c:a'))])); await fs.rename(tmp, file); } finally { await fs.rm(tmp, { force: true }); } return file;
});
on('saveSetup', async (file, json) => { if (!file.toLowerCase().endsWith('.' + SETUP)) file += '.' + SETUP; await fs.writeFile(file, json); return file; });
on('openSetup', async p => { if (!p) p = (await dialog.showOpenDialog(win, { title: 'Open a speaker setup', properties: ['openFile'], filters: [{ name: 'Speaker setup', extensions: [SETUP] }] })).filePaths[0]; if (!p) return null; if (!p.toLowerCase().endsWith('.' + SETUP)) throw new Error('That is not a speaker setup.'); return { name: path.basename(p, '.' + SETUP), data: JSON.parse(await fs.readFile(p, 'utf8')) }; });
on('reveal', p => shell.showItemInFolder(p));
on('mediaKeys', want => { for (const [k, m] of [['MediaPlayPause', 'play'], ['MediaNextTrack', 'next'], ['MediaPreviousTrack', 'prev']]) { if (!want) globalShortcut.unregister(k); else if (!globalShortcut.isRegistered(k)) globalShortcut.register(k, () => win?.webContents.send('key', m)); } });
