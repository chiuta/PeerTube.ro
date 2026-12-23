// Daily "best of the Fediverse" collector → top/data.json. Run: node top/collect.mjs
import { writeFile, readFile } from 'node:fs/promises';
import { getJSON, postJSON, pool, cleanText, safeUrl, htmlToText, mdToText, isoDate, num, cleanHost } from '../feed.mjs';

const SERVERS = {
  peertube: ['tilvids.com', 'makertube.net', 'fair.tube', 'peer.tube'],
  mastodon: ['mastodon.social', 'mastodon.online', 'fosstodon.org', 'mastodon.scot', 'social.coop'],
  lemmy: ['lemmy.world', 'programming.dev', 'sopuli.xyz', 'slrpnk.net'],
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
const q = (h, p) => getJSON(`https://${h}${p}`);

function item(platform, server, o) {
  const url = safeUrl(o.url, true), date = isoDate(o.date);
  const title = cleanText(o.title, 140), text = cleanText(o.text, 280);
  if (!url || !(title || text) || o.sensitive || BLOCK.test(`${title} ${text} ${o.author} ${o.tags || ''} ${o.group || ''}`)) return null;
  return { platform, server, url, date, title, text, author: cleanText(o.author, 80), image: safeUrl(o.image, true) || '',
    lang: /^[a-z]{2,3}/i.exec(o.lang || '')?.[0].toLowerCase() || '', score: num(o.score, 1e7) };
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
  peertube: async (h) => (await q(h, '/api/v1/videos?count=20&sort=-trending&isLocal=true&nsfw=false')).data.map((v) => item('peertube', h, {
    url: v.url, date: v.publishedAt, title: v.name, text: v.truncatedDescription, author: v.channel?.displayName, tags: (v.tags || []).join(' '),
    image: v.thumbnailPath && `https://${h}${v.thumbnailPath}`, lang: v.language?.id, sensitive: v.nsfw, score: num(v.views) + 5 * num(v.likes) })),
  mastodon: async (h) => (await q(h, '/api/v1/trends/statuses?limit=30')).map((s) => status('mastodon', h, s)),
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
await writeFile(new URL('data.json', import.meta.url), JSON.stringify({ updated: new Date().toISOString(), items, errors }, null, 1) + '\n');
const by = items.reduce((a, i) => ((a[i.platform] = (a[i.platform] || 0) + 1), a), {});
console.log(items.length, by, errors);
