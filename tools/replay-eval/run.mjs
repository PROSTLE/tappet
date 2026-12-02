// node tools/replay-eval/run.mjs <dataDir> <id,id> [chromePath]
// Serves the repo and the data folder on localhost, opens index.html in headless Chrome, prints the JSON result.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const [dataDir, ids, chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'] = process.argv.slice(2);
if (!dataDir || !ids) { console.error('usage: node tools/replay-eval/run.mjs <dataDir> <id,id> [chromePath]'); process.exit(2); }
const { default: puppeteer } = await import('puppeteer-core');
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.wav': 'audio/wav' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = u.startsWith('/data/') ? path.join(dataDir, u.slice(6)) : path.join(repo, u);
  fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' }); res.end(buf); });
}).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, protocolTimeout: 1800000 });
const page = await browser.newPage();
page.on('console', (m) => console.error('[page]', m.text()));
await page.goto(`http://127.0.0.1:${port}/tools/replay-eval/${process.env.PAGE ?? 'index.html'}?data=/data&ids=${ids}`);
await page.waitForFunction('window.__result || window.__error', { timeout: 1800000, polling: 1000 });
const { result, error } = await page.evaluate(() => ({ result: window.__result, error: window.__error }));
await browser.close(); server.close();
if (error) { console.error(error); process.exit(1); }
console.log(JSON.stringify(result, null, 1));
