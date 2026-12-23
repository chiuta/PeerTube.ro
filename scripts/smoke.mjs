// Opens the pages in a real browser: no script errors, content shown, no third-party request before consent.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname } from 'node:path';
import { chromium } from 'playwright-core';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(req.url.split('?')[0]));
  if (p.endsWith('/')) p += 'index.html';
  try { const body = await readFile(join(process.cwd(), p)); res.writeHead(200, { 'content-type': `${TYPES[extname(p)] || 'application/octet-stream'}; charset=utf-8` }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(8765);
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
let bad = 0;
for (const [path, selector] of [['/', 'h1'], ['/top/', '#feed article'], ['/top/en/', '#feed article'], ['/confidentialitate.html', 'h1']]) {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } }), problems = [], outside = new Set();
  page.on('pageerror', (e) => problems.push(e.message));
  // Fresh data.json is committed, so the portal has no reason to call other servers either.
  await page.route('**/*', (r) => { const u = new URL(r.request().url()); if (u.hostname === 'localhost' || u.protocol === 'data:' || u.protocol === 'blob:') return r.continue(); outside.add(u.hostname); return r.abort(); });
  await page.goto(`http://localhost:8765${path}`, { waitUntil: 'networkidle' });
  await page.waitForSelector(selector, { timeout: 10000 }).catch(() => problems.push(`missing ${selector}`));
  await page.mouse.wheel(0, 20000); await page.waitForTimeout(1500);
  if (outside.size) problems.push(`third-party requests: ${[...outside].join(', ')}`);
  console.log(path, problems.length ? problems.join(' | ') : 'ok'); bad += problems.length;
  await page.close();
}
await browser.close(); server.close();
process.exit(bad ? 1 : 0);
