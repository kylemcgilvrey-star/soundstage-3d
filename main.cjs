const { app, BrowserWindow, protocol, ipcMain, dialog, shell, session, net, globalShortcut, Menu } = require('electron');
const path = require('node:path'), fs = require('node:fs/promises'), { existsSync } = require('node:fs'), { spawn } = require('node:child_process'), { pathToFileURL } = require('node:url');
const here = __dirname, ui = path.join(here, 'renderer');
const AUDIO = ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wma', 'aif', 'aiff', 'alac', 'ape', 'mka', 'webm', 'mp4', 'm4b', 'wv', 'ac3', 'dts'];
const isAudio = p => AUDIO.includes(path.extname(p).slice(1).toLowerCase()), SETUP = 'stage3d';
let win; const store = () => path.join(app.getPath('userData'), 'settings.json');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_, argv) => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); const f = argv.slice(1).filter(openable); if (f.length) win.webContents.send('open', f); });
const openable = p => !p.startsWith('-') && (isAudio(p) || p.toLowerCase().endsWith('.' + SETUP)) && existsSync(p);

app.whenReady().then(() => {
  protocol.handle('app', req => {
    const file = path.normalize(path.join(ui, decodeURIComponent(new URL(req.url).pathname)));
    return file.startsWith(ui + path.sep) ? net.fetch(pathToFileURL(file).toString()) : new Response('', { status: 403 });
  });
  // "media" only lets the app list output devices by name; nothing is ever recorded.
  session.defaultSession.setPermissionCheckHandler((_, p) => ['media', 'speaker-selection', 'fullscreen'].includes(p));
  session.defaultSession.setPermissionRequestHandler((_, p, done) => done(['speaker-selection', 'fullscreen'].includes(p)));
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
on('startup', async () => ({ settings: await fs.readFile(store(), 'utf8').then(JSON.parse).catch(() => null), music: app.getPath('music'), files: process.argv.slice(1).filter(openable), version: app.getVersion() }));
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
