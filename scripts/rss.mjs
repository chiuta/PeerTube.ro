// rss.xml from data.json: the newest videos, for feed readers.
import { readFileSync, writeFileSync } from 'node:fs';
const x = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const { newest = [] } = JSON.parse(readFileSync('data.json', 'utf8'));
const items = newest.map((v) => `<item><title>${x(v.title)}</title><link>${x(v.url)}</link><guid>${x(v.url)}</guid>${v.publishedAt ? `<pubDate>${new Date(v.publishedAt).toUTCString()}</pubDate>` : ''}<description>${x(`${v.channel || ''} · ${v.host}`)}</description></item>`);
writeFileSync('rss.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>PeerTube.ro</title><link>https://peertube.ro/</link><description>Videoclipuri noi în română</description><language>ro</language>\n${items.join('\n')}\n</channel></rss>\n`);
