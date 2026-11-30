// Renders a storyboard to JPEG frames with headless Chromium (parallel workers).
// usage: node render.mjs <storyboard.json> <outDir> [workers] [--preview t1,t2,...]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const here = path.dirname(fileURLToPath(import.meta.url));
const [sbPath, outDir, workersArg] = process.argv.slice(2);
const previewIdx = process.argv.indexOf('--preview');
const preview = previewIdx > 0 ? process.argv[previewIdx + 1].split(',').map(Number) : null;
fs.mkdirSync(outDir, { recursive: true });
const sbJSON = fs.readFileSync(sbPath);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/storyboard.json') { r.writeHead(200, { 'Content-Type': 'application/json' }); return r.end(sbJSON); }
  const p = path.join(here, u === '/' ? 'index.html' : u);
  if (!p.startsWith(here)) { r.writeHead(403); return r.end(); }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); r.end(d); });
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function worker(frames) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', e => console.error('PAGE ERROR', e.message));
  await page.goto(`http://127.0.0.1:${port}/index.html?sb=storyboard.json`);
  await page.waitForFunction('window.READY', null, { timeout: 120000 });
  for (const [name, t] of frames) {
    await page.evaluate(t => window.renderAt(t), t);
    await page.screenshot({ path: path.join(outDir, name), type: 'jpeg', quality: 90 });
  }
  await page.close();
}

const sb = JSON.parse(sbJSON);
const fps = sb.fps || 30;
let jobs;
if (preview) jobs = preview.map((t, i) => [`p${String(i).padStart(2, '0')}.jpg`, t]);
else { const n = Math.ceil(sb.duration * fps); jobs = Array.from({ length: n }, (_, f) => [`f${String(f).padStart(5, '0')}.jpg`, f / fps]); }
const W = Math.max(1, Math.min(Number(workersArg) || os.cpus().length, 8, jobs.length));
const t0 = Date.now();
const chunks = Array.from({ length: W }, (_, k) => jobs.filter((_, i) => i % W === k));
let done = 0;
const tick = setInterval(() => { const n = fs.readdirSync(outDir).length; if (n !== done) { done = n; console.log(`frames ${n}/${jobs.length} ${((Date.now() - t0) / 1000).toFixed(0)}s`); } }, 15000);
await Promise.all(chunks.map(worker));
clearInterval(tick);
console.log(`done ${jobs.length} frames in ${((Date.now() - t0) / 1000).toFixed(0)}s with ${W} workers`);
await browser.close(); srv.close();
