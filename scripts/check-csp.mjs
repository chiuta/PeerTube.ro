// Fails if an inline script or style in any page is not allowed by that page's CSP (the page would stay on "loading").
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';

let bad = 0;
for (const file of execSync('git ls-files "*.html"').toString().split('\n').filter(Boolean)) {
  const html = readFileSync(file, 'utf8');
  const csp = html.match(/Content-Security-Policy"\s+content="([^"]*)"/i)?.[1];
  if (!csp) continue;
  for (const [, tag, attrs, body] of html.matchAll(/<(script|style)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    if (/\bsrc=|ld\+json|application\/json/i.test(attrs)) continue;
    const hash = `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
    const rule = csp.match(new RegExp(`${tag.toLowerCase()}-src ([^;]*)`))?.[1] ?? '';
    if (!rule.includes(hash) && !rule.includes("'unsafe-inline'")) { console.error(`${file}: <${tag}> is missing ${hash}`); bad++; }
  }
}
if (bad) process.exit(1);
console.log('CSP ok');
