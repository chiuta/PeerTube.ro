// feed.mjs — PeerTube.ro collector. Finds Romanian-language videos and working Romanian PeerTube instances.
// Used both by the daily GitHub Action (scripts/update.mjs) and, as a live fallback, by the page itself.
// ---- shared helpers (no dependencies; Node >= 24 and modern browsers) ----
const IS_NODE = typeof window === 'undefined';

export async function getJSON(url, timeout = 12000) {
  const headers = { accept: 'application/json' };
  if (IS_NODE) headers['user-agent'] = 'RO-portal/1.0 (+https://github.com/chiuta)';
  const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers });
  if (!r.ok) throw new Error(r.status + ' ' + url);
  return r.json();
}

export async function postJSON(url, body, timeout = 12000) {
  const headers = { accept: 'application/json', 'content-type': 'application/json' };
  if (IS_NODE) headers['user-agent'] = 'RO-portal/1.0 (+https://github.com/chiuta)';
  const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(timeout), headers, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(r.status + ' ' + url);
  return r.json();
}

export function hostOf(u) { try { return new URL(u).host.toLowerCase(); } catch { return ''; } }
export function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : ''; } catch { return ''; }
}
export function cleanHost(h) {
  h = String(h || '').trim().toLowerCase();
  return /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(h) && h.includes('.') ? h : '';
}

export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      try { out[k] = await fn(items[k], k); } catch { out[k] = null; }
    }
  }));
  return out;
}

export function htmlToText(html) {
  const ent = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (m, e) => ent[e])
    .replace(/&#(\d+);/g, (m, n) => { try { return String.fromCodePoint(+n); } catch { return ''; } })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}


export const CONFIG = {
  lang: 'ro',
  sepia: 'https://sepiasearch.org',            // public search index across PeerTube instances
  index: 'https://instances.joinpeertube.org', // public instance directory
  newestCount: 24,
  popularCount: 12,
  popularDays: [30, 365],                      // widen the window when too few results
  maxInstances: 40,
  seeds: [],                                   // add known Romanian PeerTube hosts here, e.g. 'video.example.ro'
};

function normVideo(v, queriedHost) {
  const host = cleanHost(v.channel?.host || v.account?.host) || hostOf(v.url) || queriedHost || '';
  const url = safeUrl(v.url) || (host && v.shortUUID ? `https://${host}/w/${v.shortUUID}` : '');
  const thumb = safeUrl(v.thumbnailUrl) || (queriedHost && v.thumbnailPath ? safeUrl(`https://${queriedHost}${v.thumbnailPath}`) : '');
  if (!url) return null;
  return {
    id: v.uuid || url, title: String(v.name || '').slice(0, 160), url, thumb,
    duration: v.duration | 0, views: v.views | 0, likes: v.likes | 0,
    publishedAt: v.publishedAt || v.createdAt || null,
    tags: (Array.isArray(v.tags) ? v.tags : []).map((x) => String(x).toLowerCase().replace(/\s+/g, '').slice(0, 40)).filter((x) => x.length >= 2).slice(0, 5),
    channel: String(v.channel?.displayName || v.channel?.name || '').slice(0, 80), host,
  };
}
const okVideo = (v) => v && !v.isLive && !v.nsfw;

async function sepia(params) {
  const u = new URL('/api/v1/search/videos', CONFIG.sepia);
  const q = { languageOneOf: CONFIG.lang, nsfw: 'false', count: 50, ...params };
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  const j = await getJSON(u.href);
  return (j.data || []).filter(okVideo).map((v) => normVideo(v)).filter(Boolean);
}

async function instanceVideos(host, sort) {
  const u = new URL(`https://${host}/api/v1/videos`);
  for (const [k, v] of Object.entries({ languageOneOf: CONFIG.lang, nsfw: 'false', count: 30, sort })) u.searchParams.set(k, v);
  const j = await getJSON(u.href, 10000);
  return (j.data || []).filter(okVideo).map((v) => normVideo(v, host)).filter(Boolean);
}

async function checkInstance(host) {
  const c = await getJSON(`https://${host}/api/v1/config`, 8000);
  let roVideos = null;
  try {
    const j = await getJSON(`https://${host}/api/v1/videos?count=1&languageOneOf=${CONFIG.lang}&nsfw=false&isLocal=true`, 8000);
    roVideos = j.total | 0;
  } catch { /* optional */ }
  return {
    host, name: String(c.instance?.name || host).slice(0, 80), software: 'PeerTube', version: c.serverVersion || '',
    signup: c.signup?.allowed ? (c.signup?.requiresApproval ? 'approval' : 'open') : 'closed',
    roVideos, up: true, url: `https://${host}/`,
  };
}

async function discoverHosts(errors) {
  const hosts = new Map(); // host -> priority (lower first)
  for (const h of CONFIG.seeds) { const x = cleanHost(h); if (x) hosts.set(x, 0); }
  try {
    const j = await getJSON(`${CONFIG.index}/api/v1/instances?start=0&count=1000&healthy=true`, 20000);
    for (const i of j.data || []) {
      const h = cleanHost(i.host);
      if (!h) continue;
      if ((i.languages || []).includes(CONFIG.lang) || h.endsWith('.ro')) hosts.set(h, Math.min(hosts.get(h) ?? 9, 1));
    }
  } catch (e) { errors.push('index: ' + e.message); }
  return hosts;
}

export async function collect(opts = {}) {
  const errors = [];
  const now = Date.now();
  const iso = (days) => new Date(now - days * 864e5).toISOString();
  let newest = [], popular = [], popularDays = CONFIG.popularDays[0];

  try { newest = (await sepia({ sort: '-publishedAt' })).slice(0, CONFIG.newestCount); } catch (e) { errors.push('sepia new: ' + e.message); }
  for (const d of CONFIG.popularDays) {
    try {
      popular = (await sepia({ sort: '-views', startDate: iso(d) })).slice(0, CONFIG.popularCount);
      popularDays = d;
      if (popular.length >= 6) break;
    } catch (e) { errors.push('sepia pop: ' + e.message); break; }
  }

  // instances: directory + seeds + hosts that actually publish Romanian videos
  const hosts = await discoverHosts(errors);
  for (const v of [...newest, ...popular]) if (v.host) hosts.set(v.host, Math.min(hosts.get(v.host) ?? 9, 2));
  const list = [...hosts.entries()].sort((a, b) => a[1] - b[1]).slice(0, CONFIG.maxInstances).map(([h]) => h);
  const checked = (await pool(list, 8, checkInstance)).filter(Boolean);
  const instances = checked
    .filter((i) => i.roVideos > 0 || i.host.endsWith('.ro') || CONFIG.seeds.includes(i.host))
    .sort((a, b) => (b.roVideos | 0) - (a.roVideos | 0));

  // fallback when the search index is unavailable: ask the working instances directly
  if (!newest.length && instances.length) {
    const lists = (await pool(instances.slice(0, 12), 6, (i) => instanceVideos(i.host, '-publishedAt'))).filter(Boolean).flat();
    const seen = new Set();
    newest = lists.filter((v) => !seen.has(v.url) && seen.add(v.url)).sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)).slice(0, CONFIG.newestCount);
  }
  if (!popular.length && instances.length) {
    const lists = (await pool(instances.slice(0, 12), 6, (i) => instanceVideos(i.host, '-trending'))).filter(Boolean).flat();
    const seen = new Set();
    popular = lists.filter((v) => !seen.has(v.url) && seen.add(v.url)).sort((a, b) => b.views - a.views).slice(0, CONFIG.popularCount);
  }

  const tc = new Map();
  for (const v of [...newest, ...popular]) for (const g of new Set(v.tags || [])) tc.set(g, (tc.get(g) || 0) + 1);
  const tags = [...tc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24);
  return { schema: 2, tags, generatedAt: new Date(now).toISOString(), lang: CONFIG.lang, popularDays, instances, newest, popular, errors };
}
