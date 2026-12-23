import http from 'http'; import fs from 'fs'; import { createRequire } from 'module';
const { chromium } = createRequire('/opt/node-tools/')('playwright');
const srv = http.createServer((q, r) => { const p = '.' + q.url.split('?')[0]; if (!fs.existsSync(p)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }).end(fs.readFileSync(p)); }).listen(8123);
const b = await chromium.launch(), p = await b.newPage(); p.on('pageerror', e => { console.log('ERR', e.message, e.stack); process.exit(1); }); p.on('console', m => console.log('>', m.text()));
await p.goto('http://localhost:8123/test/sound.html'); await p.waitForFunction('window.result', null, { timeout: 110000 }); console.log(JSON.stringify(await p.evaluate('window.result'), null, 1).replace(/\n\s{3,}/g, ' ')); await b.close(); srv.close();
