// Daily "best of PeerTube" collector → top/data.json. Run: node top/collect.mjs
import { writeFile, readFile, mkdir, readdir, rm } from 'node:fs/promises';
import { getJSON, pool, cleanText, safeUrl, familyFriendly, goodQuality, isoDate, num, cleanHost } from '../feed.mjs';

// Sources: every PeerTube instance in the official JoinPeerTube index that is not flagged as adult.
const CORE = ['tilvids.com', 'makertube.net', 'fair.tube', 'peer.tube'];
// Family-friendly safety net on top of each server's own moderation and sensitive flags.
const BLOCK = /\b(nsfw|porn\w*|xxx|hentai|nude|nudes|nudity|sex|sexual|onlyfans|lewd|erotic\w*|gore|casino|betting)\b|エロ|裸/i;
const DENY = ['ufasofilmebi.net']; // film re-uploads
const DAY = 864e5, MAIN = 48;
// Language pages: minimum appreciation per post, minimum posts for a page, maximum posts on it.
const MIN_SCORE = 5, MIN_ITEMS = 1, PER_LANG = 60;
// Declared language tags are unreliable (often left at "en"): non-Latin script or clear function-word evidence wins.
const WORDS = Object.fromEntries(Object.entries({
  en: 'the and is are of to with this that for you was have not it', de: 'der die das und ist nicht mit ein eine für auf auch ich sich', fr: 'le la les des est une pour pas dans sur avec qui ce et', es: 'el los las una por para con que del pero más como esta', it: 'il gli che di per non una sono della con anche più nel', pt: 'não uma com para mais dos das você está como mas ao em', nl: 'de het een en van niet voor met dat zijn ook maar op', sv: 'och att det som är för inte med en har på jag', da: 'og at det er ikke til med af en jeg har på', fi: 'ja on ei että se oli mutta kun myös tai ovat', pl: 'nie się jest na to że do jak ale dla czy', ro: 'și este nu pentru care din mai sunt să cu un o la', eu: 'eta da ez bat dira du baina ere izan dute', gl: 'non unha cunha polo pola máis tamén están', ca: 'els amb per és una que però més aquesta',
}).map(([k, v]) => [k, new Set(v.split(' '))]));
function language(text, declared) {
  const t = text.replace(/https?:\/\/\S+|[#@][\p{L}\p{N}_.@]+/gu, ' ');
  const n = (re) => (t.match(re) || []).length, letters = n(/\p{L}/gu);
  for (const [re, code] of [[/[\p{sc=Hiragana}\p{sc=Katakana}]/gu, 'ja'], [/\p{sc=Hangul}/gu, 'ko'], [/\p{sc=Han}/gu, declared === 'ja' ? 'ja' : 'zh'], [/\p{sc=Cyrillic}/gu, ['uk', 'bg', 'sr'].includes(declared) ? declared : /[іїєґ]/i.test(t) ? 'uk' : 'ru'], [/\p{sc=Greek}/gu, 'el'], [/\p{sc=Georgian}/gu, 'ka'], [/\p{sc=Arabic}/gu, declared === 'fa' ? 'fa' : 'ar'], [/\p{sc=Hebrew}/gu, 'he']])
    if (letters && n(re) > letters * 0.2) return code;
  const w = t.toLowerCase().match(/\p{L}+/gu) || [];
  const hits = Object.entries(WORDS).map(([k, set]) => [k, w.filter((x) => set.has(x)).length]).sort((a, b) => b[1] - a[1]);
  const own = hits.find(([k]) => k === declared)?.[1] || 0;
  if (hits[0][1] >= 3 && hits[0][1] > own * 1.5 && hits[0][1] > hits[1][1]) return hits[0][0];
  if (w.length >= 8 && WORDS[declared] && !own) return ''; // long text with no trace of the declared language
  return declared;
}
const q = (h, p) => getJSON(`https://${h}${p}`, 10000, { retries: 0 });

function item(platform, server, o) {
  const url = safeUrl(o.url, true), date = isoDate(o.date);
  const title = cleanText(o.title, 140), text = cleanText(o.text, 280);
  if (!url || o.sensitive || o.live || !(num(o.likes) >= 1) || !familyFriendly({ url, title, desc: String(o.text ?? '').slice(0, 1000), tags: String(o.tags || '').split(' '), channel: o.author }) || !goodQuality({ title, duration: o.duration }) || BLOCK.test(`${title} ${text} ${o.author} ${o.tags || ''} ${o.group || ''}`)) return null;
  return { platform, server, url, date, title, text, author: cleanText(o.author, 80), tags: (o.tagList || []).map((t) => cleanText(t, 30).toLowerCase()).filter(Boolean).slice(0, 6), licence: cleanText(o.licence || '').slice(0, 60), duration: num(o.duration, 1e6), image: safeUrl(o.image, true) || '', cat: num(o.cat, 99), cid: num(o.cid, 1e9), uuid: /^[0-9a-f-]{36}$/i.test(o.uuid) ? o.uuid : '',
    lang: language(`${title} ${text}`, /^[a-z]{2,3}/i.exec(o.lang || '')?.[0].toLowerCase() || ''), score: num(o.score, 1e7), views: num(o.views, 1e7), likes: num(o.likes, 1e6) };
}

// Trending, most liked and newest local videos of one instance, so that smaller languages are represented too.
async function videos(h) {
  const get = async (sort) => (await q(h, `/api/v1/videos?count=100&sort=${sort}&isLocal=true&nsfw=false`)).data;
  const first = await get('-trending');
  const more = first.length < 100 ? [] : (await Promise.all(['-likes', '-publishedAt'].map((x) => get(x).catch(() => [])))).flat();
  return [...first, ...more].map((v) => item('peertube', h, {
    url: v.url, date: v.publishedAt, title: v.name, text: v.truncatedDescription, author: v.channel?.displayName, tags: (v.tags || []).join(' '), tagList: [v.category?.id && v.category.id !== 18 ? v.category.label : '', ...(`${v.name} ${v.truncatedDescription || ''}`.match(/(?<![\p{L}\p{N}&\/])#\p{L}[\p{L}\p{N}_]{2,24}/gu) || []).map((t) => t.slice(1))], licence: v.licence?.id ? v.licence.label : '', duration: v.duration, live: v.isLive, cat: v.category?.id, cid: v.channel?.id, uuid: v.uuid,
    image: v.thumbnailPath && `https://${h}${v.thumbnailPath}`, lang: v.language?.id, sensitive: v.nsfw, views: v.views, likes: v.likes, score: num(v.views) + 5 * num(v.likes) }));
}

async function instances() {
  const hosts = [...CORE];
  for (let start = 0; start < 5000; start += 100) {
    const d = await getJSON(`https://instances.joinpeertube.org/api/v1/instances?count=100&start=${start}&sort=createdAt`);
    hosts.push(...d.data.filter((i) => !i.isNSFW).map((i) => cleanHost(i.host)));
    if (d.data.length < 100) break;
  }
  return [...new Set(hosts)].filter((h) => h && !DENY.includes(h) && !BLOCK.test(h));
}

const errors = [];
const hosts = await instances();
let working = 0;
const all = (await pool(hosts, 40, (h) => videos(h).then((v) => (working++, v), (e) => (errors.push(`${h}: ${e.message}`), [])))).flat().filter(Boolean);
console.log(`instances: ${working} working of ${hosts.length}; videos: ${all.length}`);
if (working < 100) { console.error('Too few instances answered; keeping the previous data.'); process.exit(1); }

let prev = { items: [] };
try { prev = JSON.parse(await readFile(new URL('data.json', import.meta.url), 'utf8')); } catch {}
const now = Date.now(), seen = new Set(), perServer = {}, authors = {};
const ranked = [...all].sort((a, b) => b.score - a.score);
const items = ranked.filter((i) => {
  const who = `${i.server} ${i.author}`;
  if (!i.date || now - Date.parse(i.date) > 14 * DAY || seen.has(i.url) || (perServer[i.server] || 0) >= 3 || (authors[who] || 0) >= 2) return false;
  seen.add(i.url); perServer[i.server] = (perServer[i.server] || 0) + 1; authors[who] = (authors[who] || 0) + 1; return true;
}).slice(0, MAIN).map((i, n) => ({ ...i, rank: n + 1, window: 14 }));
if (!items.length || items.length < (prev.items?.length || 0) / 2) { console.error('Too little collected; keeping the previous data.', errors.slice(0, 20)); process.exit(1); }
// Left column: the newest videos of every category (last 30 days, same filters).
function fresh(list, minLikes) {
  const seenF = new Set(), used = {};
  return [...list].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).filter((i) => {
    const key = `${i.cat} ${i.server}`, c = `c${i.cat}`;
    // New uploads have had little community review, so this column is stricter than the top.
    if (i.likes < minLikes || /exorcis|horror|horreur|terror|martyr|zombie|murder|\bkill(er|ing)?\b|tueur|asesin|trailer|bande.annonce/i.test(i.title)) return false;
    if (!i.date || now - Date.parse(i.date) > 30 * DAY || Date.parse(i.date) > now || seenF.has(i.url) || (used[key] || 0) >= 2 || (used[c] || 0) >= 6) return false;
    seenF.add(i.url); used[key] = (used[key] || 0) + 1; used[c] = (used[c] || 0) + 1; return true;
  }).map(({ url, date, title, server, duration, image, lang, cat, author, cid, uuid }) => ({ url, date, title, server, duration, image, lang, cat, author, cid, uuid }));
}
// Per-language pools: only posts with enough appreciation; older window than the main page.
const langs = {}, seenL = new Set(), authorsL = {};
for (const days of [30, 400]) {
  const had = new Set(Object.keys(langs));
  for (const i of ranked) {
    const key = `${i.lang} ${i.server} ${i.author}`;
    if (!i.lang || ['zxx', 'und', 'eng'].includes(i.lang) || had.has(i.lang) || i.score < MIN_SCORE || !i.date || now - Date.parse(i.date) > days * DAY || seenL.has(i.url) || (authorsL[key] || 0) >= 3) continue;
    const list = (langs[i.lang] ||= []);
    if (list.length >= PER_LANG) continue;
    list.push({ ...i, rank: list.length + 1, window: days }); seenL.add(i.url); authorsL[key] = (authorsL[key] || 0) + 1;
  }
}
for (const k of Object.keys(langs)) if (langs[k].length < MIN_ITEMS || !/^[a-z]{2,3}$/.test(k)) delete langs[k];

const freshAll = fresh(all, 3), freshBy = Object.fromEntries(Object.keys(langs).map((k) => [k, fresh(all.filter((i) => i.lang === k), 2)]));
// Subtitle languages of the listed videos only (one request per video).
const listed = [items, freshAll, ...Object.values(langs), ...Object.values(freshBy)].flat();
const cc = new Map();
await pool([...new Map(listed.filter((i) => i.uuid).map((i) => [i.url, i])).values()], 40, (i) => q(i.server, `/api/v1/videos/${i.uuid}/captions`)
  .then((r) => cc.set(i.url, r.data.map((c) => cleanText(c.language?.id, 8)).filter(Boolean)), () => {}));
for (const i of listed) { if (cc.get(i.url)?.length) i.cc = cc.get(i.url); }
console.log('with subtitles', [...cc.values()].filter((x) => x.length).length, 'of', cc.size);
// One static page per language, generated from index.html; pages of languages that dropped below the threshold are removed.
const template = await readFile(new URL('index.html', import.meta.url), 'utf8');
for (const d of await readdir(new URL('.', import.meta.url), { withFileTypes: true }))
  if (d.isDirectory() && /^[a-z]{2,3}$/.test(d.name) && !langs[d.name]) await rm(new URL(`${d.name}/`, import.meta.url), { recursive: true });
for (const [k, list] of Object.entries(langs)) {
  const dir = new URL(`${k}/`, import.meta.url);
  await mkdir(dir, { recursive: true });
  await writeFile(new URL('data.json', dir), JSON.stringify({ updated: new Date().toISOString(), items: list, fresh: freshBy[k] }) + '\n');
  const ui = JSON.parse(await readFile(new URL(`i18n/${k}.json`, import.meta.url), 'utf8').catch(() => readFile(new URL('i18n/en.json', import.meta.url), 'utf8')));
  await writeFile(new URL('index.html', dir), template.replace('Cele mai apreciate videoclipuri publice din PeerTube, actualizate zilnic.', ui.sub).replace('<html lang="ro">', `<html lang="${k}" data-fixed="${k}"${['ar', 'fa', 'he', 'yi'].includes(k) ? ' dir="rtl"' : ''}>`)
    .replace('href="https://peertube.ro/top/"', `href="https://peertube.ro/top/${k}/"`).replace('href="style.css"', 'href="../style.css"')
    .replace('src="app.js"', 'src="../app.js"').replace('src="extra.js"', 'src="../extra.js"').replace('href="../"', 'href="../../"'));
}
const counts = Object.fromEntries(Object.entries(langs).map(([k, l]) => [k, l.length]));
console.log('languages', counts);
await writeFile(new URL('data.json', import.meta.url), JSON.stringify({ updated: new Date().toISOString(), items, fresh: freshAll, languages: counts, instances: working, errors: errors.slice(0, 20) }, null, 1) + '\n');
console.log(items.length, 'videos on the main page;', errors.length, 'instances failed');

// RSS: everything, per category, per language and per language + category (feeds/).
const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const feedDir = new URL('feeds/', import.meta.url);
await rm(feedDir, { recursive: true, force: true });
await mkdir(feedDir, { recursive: true });
const rss = (name, list) => writeFile(new URL(`${name}.xml`, feedDir), `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>PeerTube.ro · ${xml(name)}</title><link>https://peertube.ro/top/</link><description>PeerTube.ro</description>\n${list.map((i) => `<item><title>${xml(i.title)}</title><link>${xml(i.url)}</link><guid>${xml(i.url)}</guid><pubDate>${new Date(i.date).toUTCString()}</pubDate></item>`).join('\n')}\n</channel></rss>\n`);
for (const [k, list] of [['', freshAll], ...Object.entries(freshBy)]) {
  if (!list.length) continue;
  await rss(k || 'all', list);
  for (const c of new Set(list.map((i) => i.cat).filter((c) => c >= 1 && c <= 18))) await rss(`${k || 'cat'}-${c}`, list.filter((i) => i.cat === c));
}
