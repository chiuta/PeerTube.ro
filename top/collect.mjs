// Daily "best of the Fediverse" collector → top/data.json. Run: node top/collect.mjs
import { writeFile, readFile, mkdir, readdir, rm } from 'node:fs/promises';
import { getJSON, postJSON, pool, cleanText, safeUrl, htmlToText, mdToText, isoDate, num, cleanHost } from '../feed.mjs';

const SERVERS = {
  peertube: ['tilvids.com', 'makertube.net', 'fair.tube', 'peer.tube'],
  mastodon: ['mastodon.social', 'mastodon.online', 'fosstodon.org', 'mastodon.scot', 'social.coop',
    'troet.cafe', 'social.tchncs.de', 'chaos.social', 'piaille.fr', 'mamot.fr', 'masto.es', 'mastodon.eus', 'mastodon.uno', 'mastodon.nl', 'mstdn.jp', 'mastodontti.fi', 'mastodon.nu', 'helvede.net', '101010.pl', 'mastodon.com.br', 'ayom.media', 'mastodon.gal', 'social.politicaconciencia.org'],
  lemmy: ['lemmy.world', 'programming.dev', 'sopuli.xyz', 'feddit.org', 'jlai.lu', 'feddit.it', 'feddit.nl', 'szmer.info', 'lemmy.pt', 'feddit.dk', 'feddit.nu', 'lemmy.eco.br'],
  piefed: ['piefed.social'],
  mbin: ['fedia.io'],
  pixelfed: ['pixelfed.social'],
  misskey: ['misskey.io'],
  sharkey: ['blahaj.zone'],
  mobilizon: ['mobilizon.fr'],
};
// Family-friendly safety net on top of each server's own moderation and sensitive flags.
const BLOCK = /\b(nsfw|porn\w*|xxx|hentai|nude|nudes|nudity|sex|sexual|onlyfans|lewd|erotic\w*|gore|casino|betting)\b|エロ|裸/i;
const DENY = ['ufasofilmebi.net']; // film re-uploads
const DAY = 864e5, PER_PLATFORM = 24;
// Language pages: minimum appreciation per post, minimum posts for a page, maximum posts on it.
const MIN_SCORE = 5, MIN_ITEMS = 8, PER_LANG = 60;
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
const q = (h, p) => getJSON(`https://${h}${p}`);

function item(platform, server, o) {
  const url = safeUrl(o.url, true), date = isoDate(o.date);
  const title = cleanText(o.title, 140), text = cleanText(o.text, 280);
  if (!url || !(title || text) || o.sensitive || BLOCK.test(`${title} ${text} ${o.author} ${o.tags || ''} ${o.group || ''}`)) return null;
  return { platform, server, url, date, title, text, author: cleanText(o.author, 80), image: safeUrl(o.image, true) || '',
    lang: language(`${title} ${text}`, /^[a-z]{2,3}/i.exec(o.lang || '')?.[0].toLowerCase() || ''), score: num(o.score, 1e7) };
}

const status = (p, h, s) => item(p, h, { url: s.url || s.uri, date: s.created_at, text: htmlToText(s.content || s.content_text), author: s.account?.acct,
  image: s.media_attachments?.[0]?.preview_url || s.card?.image, lang: s.language, sensitive: s.sensitive || !!s.spoiler_text,
  tags: (s.tags || []).map((t) => t.name).join(' '), score: num(s.favourites_count ?? s.favourites_count, 1e6) + 2 * num(s.reblogs_count, 1e6) });
const note = (p, h, n) => item(p, h, { url: n.url || n.uri || `https://${h}/notes/${encodeURIComponent(n.id)}`, date: n.createdAt, text: n.text,
  author: n.user?.host ? `${n.user.username}@${n.user.host}` : n.user?.username, image: n.files?.[0]?.thumbnailUrl, lang: n.lang,
  sensitive: !!n.cw || n.files?.some((f) => f.isSensitive), tags: (n.tags || []).join(' '),
  score: Object.values(n.reactions || {}).reduce((a, b) => a + num(b), 0) + 2 * num(n.renoteCount) });
const threadi = (p, h, list) => list.map(({ post, creator, community, counts }) => item(p, h, { url: post.ap_id, date: post.published, title: post.name || post.title,
  text: mdToText(post.body), author: creator?.name || creator?.user_name, image: post.thumbnail_url, group: community?.name,
  sensitive: post.nsfw || community?.nsfw, score: counts?.score }));

const FETCH = {
  peertube: async (h) => (await q(h, '/api/v1/videos?count=100&sort=-trending&isLocal=true&nsfw=false')).data.map((v) => item('peertube', h, {
    url: v.url, date: v.publishedAt, title: v.name, text: v.truncatedDescription, author: v.channel?.displayName, tags: (v.tags || []).join(' '),
    image: v.thumbnailPath && `https://${h}${v.thumbnailPath}`, lang: v.language?.id, sensitive: v.nsfw, score: num(v.views) + 5 * num(v.likes) })),
  mastodon: async (h) => (await Promise.all([0, 40, 80].map((o) => q(h, `/api/v1/trends/statuses?limit=40&offset=${o}`).catch((e) => { if (!o) throw e; return []; })))).flat().map((s) => status('mastodon', h, s)),
  pixelfed: async (h) => (await q(h, '/api/pixelfed/v2/discover/posts/trending?range=daily')).map((s) => status('pixelfed', h, s)),
  lemmy: async (h) => threadi('lemmy', h, (await q(h, '/api/v3/post/list?sort=TopDay&limit=25&type_=Local')).posts),
  piefed: async (h) => threadi('piefed', h, (await q(h, '/api/alpha/post/list?sort=TopDay&limit=25&type_=Local')).posts),
  mbin: async (h) => (await q(h, '/api/entries?sort=top&time=1d&perPage=25')).items.map((e) => item('mbin', h, {
    url: `https://${h}/m/${encodeURIComponent(e.magazine?.name)}/t/${num(e.entryId, 1e12)}`, date: e.createdAt, title: e.title, text: mdToText(e.body),
    author: e.user?.username, image: e.image?.storageUrl, lang: e.lang, sensitive: e.isAdult, group: e.magazine?.name, score: num(e.favourites) + 2 * num(e.uv) })),
  misskey: async (h) => (await postJSON(`https://${h}/api/notes/featured`, { limit: 40 })).map((n) => note('misskey', h, n)),
  sharkey: async (h) => (await postJSON(`https://${h}/api/notes/featured`, { limit: 40 })).map((n) => note('sharkey', h, n)),
  mobilizon: async (h) => (await postJSON(`https://${h}/api`, { query: `{searchEvents(limit:30,beginsOn:"${new Date().toISOString()}"){elements{title url beginsOn picture{url} tags{title}}}}` })).data.searchEvents.elements.map((e) => {
    // events are upcoming: show the start time, which isoDate would reject as "future"
    const it = item('mobilizon', h, { url: e.url, title: e.title, image: e.picture?.url, tags: (e.tags || []).map((t) => t.title).join(' ') });
    return it && { ...it, event: e.beginsOn };
  }),
};

// PeerTube discovery: official JoinPeerTube index, only instances that hide sensitive content and need approval or have signup closed.
async function discoverPeerTube() {
  const d = await getJSON('https://instances.joinpeertube.org/api/v1/instances?count=100&sort=-totalLocalVideos');
  return d.data.filter((i) => !i.isNSFW && i.defaultNSFWPolicy === 'do_not_list' && (!i.signupAllowed || i.signupRequiresApproval) && i.health > 90
    // only instances declaring educational / creative categories (music, art, how-to, education, science)
    && i.categories?.length && i.categories.every((c) => [1, 4, 12, 13, 15].includes(c)) && !DENY.includes(i.host))
    .map((i) => cleanHost(i.host)).filter(Boolean).slice(0, 20);
}

const errors = [];
const found = await discoverPeerTube().catch((e) => (errors.push(`discovery: ${e.message}`), []));
SERVERS.peertube = [...new Set([...SERVERS.peertube, ...found])];
const jobs = Object.entries(SERVERS).flatMap(([p, hs]) => hs.map((h) => [p, h]));
const all = (await pool(jobs, 6, ([p, h]) => FETCH[p](h).catch((e) => (errors.push(`${p} ${h}: ${e.message}`), [])))).flat().filter(Boolean);

let prev = { items: [] };
try { prev = JSON.parse(await readFile(new URL('data.json', import.meta.url), 'utf8')); } catch {}
const now = Date.now(), seen = new Set(), items = [];
for (const p of Object.keys(SERVERS)) {
  const maxAge = p === 'peertube' ? 14 * DAY : 3 * DAY, perServer = SERVERS[p].length > 1 ? 5 : PER_PLATFORM, count = {}, authors = {};
  let best = all.filter((i) => i.platform === p && (i.event || (i.date && now - Date.parse(i.date) < maxAge)))
    .sort((a, b) => b.score - a.score).filter((i) => {
      if (seen.has(i.url) || (count[i.server] || 0) >= perServer || (authors[i.author] || 0) >= 2) return false;
      seen.add(i.url); count[i.server] = (count[i.server] || 0) + 1; if (i.author) authors[i.author] = (authors[i.author] || 0) + 1; return true;
    }).slice(0, PER_PLATFORM);
  if (!best.length) best = prev.items.filter((i) => i.platform === p && now - Date.parse(i.date || prev.updated) < 7 * DAY); // server outage: keep yesterday's
  items.push(...best);
}
if (!items.length) { console.error('Nothing collected', errors); process.exit(1); }
// Per-language pools: only posts with enough appreciation; older window than the main page.
const langs = {}, seenL = new Set(), authorsL = {};
for (const i of [...all].sort((a, b) => b.score - a.score)) {
  const max = i.platform === 'peertube' ? 30 * DAY : 7 * DAY, key = `${i.lang} ${i.author}`;
  if (!i.lang || i.score < MIN_SCORE || !i.date || now - Date.parse(i.date) > max || seenL.has(i.url) || (authorsL[key] || 0) >= 3) continue;
  const list = (langs[i.lang] ||= []);
  if (list.length >= PER_LANG) continue;
  list.push(i); seenL.add(i.url); authorsL[key] = (authorsL[key] || 0) + 1;
}
for (const k of Object.keys(langs)) if (langs[k].length < MIN_ITEMS || !/^[a-z]{2,3}$/.test(k)) delete langs[k];

// One static page per language, generated from index.html; pages of languages that dropped below the threshold are removed.
const template = await readFile(new URL('index.html', import.meta.url), 'utf8');
for (const d of await readdir(new URL('.', import.meta.url), { withFileTypes: true }))
  if (d.isDirectory() && /^[a-z]{2,3}$/.test(d.name) && !langs[d.name]) await rm(new URL(`${d.name}/`, import.meta.url), { recursive: true });
for (const [k, list] of Object.entries(langs)) {
  const dir = new URL(`${k}/`, import.meta.url);
  await mkdir(dir, { recursive: true });
  await writeFile(new URL('data.json', dir), JSON.stringify({ updated: new Date().toISOString(), items: list }) + '\n');
  await writeFile(new URL('index.html', dir), template.replace('<html lang="ro">', `<html lang="${k}" data-fixed="${k}"${['ar', 'fa', 'he'].includes(k) ? ' dir="rtl"' : ''}>`)
    .replace('href="https://peertube.ro/top/"', `href="https://peertube.ro/top/${k}/"`).replace('href="style.css"', 'href="../style.css"')
    .replace('src="app.js"', 'src="../app.js"').replace('href="../"', 'href="../../"'));
}
const counts = Object.fromEntries(Object.entries(langs).map(([k, l]) => [k, l.length]));
console.log('languages', counts);
await writeFile(new URL('data.json', import.meta.url), JSON.stringify({ updated: new Date().toISOString(), items, languages: counts, errors }, null, 1) + '\n');
const by = items.reduce((a, i) => ((a[i.platform] = (a[i.platform] || 0) + 1), a), {});
console.log(items.length, by, errors);
