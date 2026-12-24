const { contextBridge, ipcRenderer, webUtils } = require('electron');
const call = name => async (...a) => { const r = await ipcRenderer.invoke(name, ...a); if (r.error) throw new Error(r.error); return r.ok; };
const api = {}; for (const n of ['startup', 'saveSettings', 'pickSongs', 'pickFolder', 'scan', 'tags', 'read', 'convert', 'partsReady', 'partsRun', 'partsNote', 'packGet', 'packStop', 'partsGet', 'partsPut', 'askSave', 'writeSong', 'saveSetup', 'openSetup', 'reveal', 'mediaKeys', 'centreKey', 'soundSettings', 'gameStatus', 'gameOn', 'gameOff', 'gameInstall', 'gameTone', 'gamePlayers', 'openLink']) api[n] = call(n);
api.pathOf = f => webUtils.getPathForFile(f); api.onOpen = fn => ipcRenderer.on('open', (_, f) => fn(f)); api.onPack = fn => ipcRenderer.on('pack', (_, p) => fn(p)); api.onKey = fn => ipcRenderer.on('key', (_, k) => fn(k));
ipcRenderer.on('game-sound', e => window.postMessage('game-sound', location.origin, [...e.ports])); api.onGameEnd = fn => ipcRenderer.on('game-end', (_, why) => fn(why));
api.testing = process.argv.includes('--stage-test');
contextBridge.exposeInMainWorld('pc', api);
