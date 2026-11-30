// feed.mjs — PeerTube.ro collector. Finds Romanian-language videos and working Romanian PeerTube instances.
// Used both by the 6-hourly GitHub Action (scripts/update.mjs) and, as a live fallback, by the page itself.
// ---- shared helpers (no dependencies; Node >= 24 and modern browsers) ----
const IS_NODE = typeof window === 'undefined';

// Network policy (exported so tests can tune it): bounded body size, bounded retries, global deadline.
export const NET = { retries: 2, backoffMs: 700, maxBytes: 4_000_000, maxRedirects: 3, deadline: 0, now: () => Date.now() };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A host we are willing to contact: a public-looking DNS name (no IP literals, ports, userinfo, localhost/internal suffixes).
export function isPublicHost(h) {
  h = String(h || '').trim().toLowerCase().replace(/\.$/, '');
  if (!h || h.length > 253 || !h.includes('.')) return false;
  if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(h)) return false;
  const tld = h.slice(h.lastIndexOf('.') + 1);
  if (!/^([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(tld)) return false;   // numeric TLD ⇒ IPv4 literal
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|test|invalid|example|onion)$/.test(h)) return false;
  return true;
}
export function cleanHost(h) { h = String(h || '').trim().toLowerCase().replace(/\.$/, ''); return isPublicHost(h) ? h : ''; }
export function hostOf(u) { try { return new URL(u).host.toLowerCase(); } catch { return ''; } }

// http(s) URL without credentials, with a public host, of sane length
export function safeUrl(u, httpsOnly = false) {
  try {
    const s = String(u ?? ''); if (!s || s.length > 2000) return '';
    const x = new URL(s);
    if (!(x.protocol === 'https:' || (!httpsOnly && x.protocol === 'http:'))) return '';
    if (x.username || x.password || !isPublicHost(x.hostname)) return '';
    return x.href;
  } catch { return ''; }
}

// Remove control characters, bidi overrides/isolates, zero-width and tag characters, lone surrogates; clip by code points
const BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB\u{E0000}-\u{E007F}]/gu;
export function cleanText(s, max = 500) {
  s = String(s ?? '').slice(0, max * 4 + 16).replace(BAD, '').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
  const a = Array.from(s); return (a.length > max ? a.slice(0, max).join('') : s).trim();
}
// counters: finite, non-negative, bounded (a hostile server cannot buy the top of the popular list)
export function num(x, max = 100000) { const n = typeof x === 'number' ? x : typeof x === 'string' && /^\d{1,12}$/.test(x) ? +x : 0; return Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 0), max) : 0; }
// timestamps: ISO string or null (invalid, in the future, or older than ~13 months)
export function isoDate(x, now = NET.now()) {
  if (typeof x !== 'string' && typeof x !== 'number') return null;
  let v = x;
  if (typeof v === 'string') { v = v.trim(); if (/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(v)) v = v.replace(' ', 'T') + 'Z'; }
  const t = typeof v === 'number' ? v : Date.parse(v);
  if (!Number.isFinite(t) || t > now + 10 * 60e3 || t < now - 400 * 864e5) return null;
  return new Date(t).toISOString();
}

async function readBody(r, maxBytes) {
  const len = +r.headers?.get?.('content-length');
  if (len > maxBytes) throw Object.assign(new Error('too large'), { noRetry: true });
  if (!r.body?.getReader) return r.json();   // minimal fetch implementations
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    n += value.length; if (n > maxBytes) { try { await rd.cancel(); } catch {} throw Object.assign(new Error('too large'), { noRetry: true }); }
    parts.push(value);
  }
  const buf = new Uint8Array(n); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}

async function request(url, init, timeout, o = {}) {
  const retries = o.retries ?? NET.retries, maxBytes = o.maxBytes ?? NET.maxBytes;
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      if (NET.deadline && NET.now() > NET.deadline) throw Object.assign(new Error('deadline'), { noRetry: true });
      let u = String(url), method = init.method || 'GET', body = init.body, hops = 0, r;
      for (;;) {
        const x = new URL(u);
        if (x.protocol !== 'https:' || x.username || x.password || (x.port && x.port !== '443') || !isPublicHost(x.hostname))
          throw Object.assign(new Error('blocked url ' + x.host), { noRetry: true });
        r = await fetch(u, { ...init, method, body, redirect: IS_NODE ? 'manual' : 'follow', signal: AbortSignal.timeout(timeout) });
        if (IS_NODE && [301, 302, 303, 307, 308].includes(r.status) && r.headers?.get?.('location')) {
          if (++hops > NET.maxRedirects) throw Object.assign(new Error('too many redirects'), { noRetry: true });
          u = new URL(r.headers.get('location'), u).href;
          if (r.status !== 307 && r.status !== 308) { method = 'GET'; body = undefined; }
          continue;
        }
        break;
      }
      if (!r.ok) {
        const e = new Error(r.status + ' ' + url);
        if (r.status === 429 || r.status >= 500) { e.retryAfter = Math.min(8000, (+r.headers?.get?.('retry-after') || 0) * 1000); }
        else e.noRetry = true;
        throw e;
      }
      return await readBody(r, maxBytes);
    } catch (e) {
      lastErr = e;
      if (e.noRetry || e.name === 'TimeoutError' || e.name === 'AbortError' || e instanceof SyntaxError || attempt === retries) break;
      await sleep(e.retryAfter || NET.backoffMs * 2 ** attempt);
    }
  }
  throw lastErr;
}

export function getJSON(url, timeout = 12000, o = {}) {
  const headers = { accept: 'application/json' };
  if (IS_NODE) headers['user-agent'] = 'RO-portal/1.0 (+https://github.com/chiuta)';
  return request(url, { headers }, timeout, o);
}
export function postJSON(url, body, timeout = 12000, o = {}) {
  const headers = { accept: 'application/json', 'content-type': 'application/json' };
  if (IS_NODE) headers['user-agent'] = 'RO-portal/1.0 (+https://github.com/chiuta)';
  return request(url, { method: 'POST', headers, body: JSON.stringify(body) }, timeout, o);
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

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
export function htmlToText(html) {
  return String(html ?? '').slice(0, 20000)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (m, e) => ENT[e])
    .replace(/&#(\d{1,7});/g, (m, n) => { try { return String.fromCodePoint(+n); } catch { return ''; } })
    .replace(/&#x([0-9a-f]{1,6});/gi, (m, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch { return ''; } })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
// Markdown (Lemmy/Mbin bodies) → plain text
export function mdToText(md) {
  return htmlToText(String(md ?? '').slice(0, 20000)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '').replace(/^\s{0,3}>\s?/gm, '').replace(/(\*\*|__|~~|`{1,3})/g, ''));
}

// ---------- Romanian-language detection from text (declared language tags are unreliable) ----------
const STOP = {
  ro: 'și si sau este e sunt nu da dar care pentru din cu pe la un o unei unui unor ale al ai am are avem aveți au vă va vor ne se le lui lor său sale mai foarte acest această aceasta aceste acum azi ce cum când cand unde fost fi fie fiind nici deja doar chiar tot toate toți către catre spre prin după dupa până pana înainte inainte între intre despre fără fara într intr cât cat câte cate așa asa însă insa ci dacă daca decât decat poate pot putem vrea vreau sunteți suntem eu tu el ea noi voi ei ele meu mea tău ta lui noastră noastra voastră mele tale nostru vostru românia romania român română romani românesc romanesc românește romaneste dublat subtitrat ro lei ziua zile zi an ani luni săptămâna saptamana anul cei cea cel aceea acela iunie iulie ianuarie februarie martie aprilie septembrie octombrie noiembrie decembrie ati aveti faceti gasit gasi gasit parere incepatori incepe pas-cu-pas sa ca ar ma te mi ti ii cat cum ce ai vreti vrei avea face fac stiu stim vedeti vezi citeste citit scris unde azi maine ieri acum atunci deci totusi totuși oricum fiindca deoarece pentru ca cand dupa inainte imediat romana romanesc marți marti miercuri joi vineri sâmbătă sambata duminică duminica',
  en: 'the of and to in is that it for on with as was be by this are or from at an have has had not but they you we he she his her their our my your its which what when where who how why will would can could should may might do does did been being were am than then there here also just only more most very about into over after before out up down off all any some no yes if so because while these those them him us me one two new like get got make made see time year today video watch live',
  fr: 'le la les un une des du de et est en que qui dans pour pas sur au aux avec ce cette ces son sa ses il elle ils elles nous vous je tu on ne se mais ou où donc car plus très être avoir fait fait faire comme tout tous aussi sans sous entre par mon ma mes notre votre leur leurs quand comment pourquoi bien déjà encore',
  es: 'el la los las un una unos unas de del y en que es por con para no se su sus al lo como más pero sí ya o este esta estos estas ese esa muy también todo todos hay ser está están fue han ha he nos les me te mi tu entre sobre sin desde cuando donde quien porque así',
  it: 'il lo la i gli le un uno una di del della dei delle e è che in per con non si su da al alla ai come più ma anche o questo questa questi quello quella sono ha hanno essere molto tutto tutti nel nella nei sul sulla quando dove chi perché così già ancora',
  pt: 'o a os as um uma uns de do da dos das e é que em para por com não se seu sua seus suas ao aos como mais mas também ou este esta isso esse essa muito todo todos tem têm ser está estão foi já nos nas na no pelo pela quando onde quem porque então ainda',
  de: 'der die das den dem des ein eine einen einem einer und ist in zu mit von für auf nicht sich auch es an als bei aus nach wie wir sie er ich du ihr sind war wird werden hat haben kann oder aber noch nur über unter schon sehr wenn dann diese dieser dieses im am zum zur um durch gegen ohne',
  hu: 'a az egy és is nem hogy de ez azt van volt meg már még csak vagy mint el ki be fel le át rá ha mert vagyok vagyunk vannak lesz nagyon minden ami aki ahol amikor hanem szerint után előtt között alatt felett mellett kell lehet tudom magyar',
  tr: 'bir bu ve de da ile için ne çok daha en gibi var yok ama ben sen biz siz onlar olarak olan olduğu kadar sonra önce her hiç şey mi mı mu mü değil evet hayır neden nasıl nerede kim ise ki ya veya',
  nl: 'de het een en van in is dat op te voor met niet zijn aan er maar om ook als bij dan nog wel naar uit door over zo hij zij wij jullie ik je dit deze die dat wat wie waar hoe waarom',
  pl: 'i w z na do się nie to jest że o jak ale po co tak za od czy już tylko dla przez przed pod nad być był była było są będzie bardzo jeszcze który która które ten ta te tego tym',
  cs: 'a v ve se na je to že s z do pro jako ale po co tak od už jen před pod nad být byl byla bylo jsou bude velmi ještě který která které ten ta tento tato',
  eo: 'la kaj de en estas al por kun ne ĉi ĝi li ŝi ni vi ili mi tio tiu kiu kio kiel kial kie kiam ankaŭ sed aŭ ĉar nur jam tre pli plej ĉiu ĉio multe iu io ĉe sur sub inter dum antaŭ post pri el da ol',
  la: 'et in est non ad cum ut qui quae quod sed ab ex de per pro sunt esse erat sit atque aut vel nec etiam enim autem tamen quoque iam nunc hic haec hoc ille illa illud ipse ubi cur quomodo',
  sq: 'dhe në një të për me nga që është janë nuk si por ose ky kjo këta këto ai ajo ata ato unë ti ne ju kam ka kemi keni kanë shumë gjithë ishte do',
};
const ROSUF = /(ului|ilor|elor|arii|ării|ească|ești|ește|iunea|iunii|tății|tatii|ității|ațiile|atiile|ește)$/u;
const WORDS = new Map();
for (const [l, s] of Object.entries(STOP)) for (const w of new Set(s.split(/\s+/).filter(Boolean))) { const a = WORDS.get(w) || []; a.push(l); WORDS.set(w, a); }
const NONLATIN = /[Ͱ-ϿЀ-ԯ԰-֏֐-׿؀-ۿ܀-ࣿऀ-෿฀-໿က-႟Ⴀ-ჿᄀ-ᇿ぀-ヿ㐀-䶿一-鿿가-힯]/gu;
const CHARS = [
  ['ro', /[ăȘșȚț]/gu, 2.2], ['ro', /[Ţţ]/gu, 2.2], ['ro', /[Şş]/gu, 0.8], ['tr', /[Şş]/gu, 1.2], ['ro', /[âî]/giu, 0.6],
  ['fr', /[éèêëçàùœ]/giu, 0.8], ['es', /[ñ¿¡]/gu, 2], ['pt', /[ãõ]/giu, 1.5], ['de', /[ßäöü]/giu, 1], ['hu', /[őű]/giu, 3],
  ['tr', /[ğıİ]/gu, 3], ['pl', /[łąężśćńź]/giu, 2.5], ['cs', /[řěůťďň]/giu, 2.5], ['eo', /[ĉĝĥĵŝŭ]/giu, 3], ['sq', /ë/giu, 0.8],
];

export function detectLang(input) {
  let s = String(input || '').normalize('NFC')
    .replace(/https?:\/\/\S+/gi, ' ').replace(/\b[\w.-]+@[\w.-]+\.\w+\b/g, ' ').replace(/@\w+/g, ' ').replace(/[#_]/g, ' ');
  const letters = (s.match(/\p{L}/gu) || []).length;
  if (!letters) return { ro: false, lang: '', n: 0, conf: 0 };
  const nl = (s.match(NONLATIN) || []).length;
  if (nl / letters > 0.25) return { ro: false, lang: 'non-latin', n: letters, conf: 1 };
  const toks = s.toLowerCase().match(/\p{L}+/gu) || [];
  const sc = {};
  for (const t of toks) { const a = WORDS.get(t); if (a) for (const l of a) sc[l] = (sc[l] || 0) + 1 / a.length; }
  for (const [l, re, w] of CHARS) { const c = (s.match(re) || []).length; if (c) sc[l] = (sc[l] || 0) + Math.min(c, 4) * w; }
  let suf = 0; for (const t of toks) if (t.length >= 6 && ROSUF.test(t)) suf++;
  if (suf) sc.ro = (sc.ro || 0) + Math.min(suf, 3) * 0.8;
  const n = toks.length, ro = sc.ro || 0;
  let best = '', bv = 0;
  for (const [l, v] of Object.entries(sc)) if (l !== 'ro' && v > bv) { best = l; bv = v; }
  const need = n <= 3 ? 1.5 : n <= 8 ? 2 : 3;
  const yes = ro >= need && ro >= (ro >= 3 ? 1.2 : 1.5) * bv && (n < 6 || ro / n >= 0.1);
  return { ro: yes, lang: yes ? 'ro' : (bv > 0 ? best : ''), n, conf: Math.round((ro - bv) * 10) / 10, ro_score: Math.round(ro * 10) / 10, other: Math.round(bv * 10) / 10 };
}
// text has no linguistic evidence at all (names, numbers, emoji…): caller may fall back to host/declared-language priors
export const unscorable = (r) => !r.ro && r.n <= 5 && (r.lang === '' || r.lang === undefined) && r.lang !== 'non-latin';
// accept a text: strictly Romanian, or (declared Romanian AND from a host that is demonstrably Romanian) with weak-but-uncontradicted evidence
export function acceptRo(r, declared, trusted) {
  if (r.ro) return true;
  if (!declared || !trusted || r.lang === 'non-latin') return false;
  return unscorable(r) || (r.ro_score >= 0.9 && r.ro_score >= r.other);
}
export const isRomanian = (text) => detectLang(text).ro;
// hosts whose own content proves they are Romanian: >=2 strictly-Romanian items and >=40% of their sample
export function trustedHosts(items, getHost, getRo) {
  const st = new Map();
  for (const it of items) { const h = getHost(it); if (!h) continue; const x = st.get(h) || { ro: 0, n: 0 }; x.n++; if (getRo(it)) x.ro++; st.set(h, x); }
  const out = new Set(); for (const [h, x] of st) if (x.ro >= 2 && x.ro / x.n >= 0.4) out.add(h);
  return { trusted: out, stats: st };
}


export const CONFIG = {
  lang: 'ro',
  sepia: 'https://sepiasearch.org',            // public search index across PeerTube instances
  index: 'https://instances.joinpeertube.org', // public instance directory
  newestCount: 24,
  popularCount: 12,
  popularDays: [30, 365],                      // widen the window when too few (verified) results
  maxInstances: 120,
  sepiaPages: 3,                               // pages of 100 results for the "newest" list
  perChannelNewest: 4,                         // one channel cannot flood a list
  perChannelPopular: 3,
  minVerified: 3,                              // a non-.ro host is listed only with this many verified Romanian videos
  budgetMs: 9 * 60e3,                          // soft time budget for the optional phases
  directoryQueries: ['', 'search=.ro', 'search=romania', 'search=romanian', 'search=român', 'search=romana'],
  seeds: ['utube.ro'],                         // known Romanian PeerTube hosts (still verified every run)
};

const BROWSER = typeof window !== 'undefined';
const CTRL = /[\u{0}-\u{1f}\u{7f}-\u{9f}\u{200b}-\u{200f}\u{2028}-\u{202e}\u{2066}-\u{2069}\u{feff}]/gu; // control + bidi/zero-width spoofing characters
const clean = (s, n) => String(s ?? '').replace(CTRL, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const arr = (x) => (Array.isArray(x) ? x : []);

// A host we are willing to contact: no IP literals, no ports, no local/internal names (the collector runs inside CI).
function publicHost(h) {
  h = cleanHost(h);
  if (!h || h.length > 253 || h.split('.').some((l) => !l || l.length > 63)) return '';
  if (/^[\d.]+$/.test(h)) return '';
  if (/(^|\.)(localhost|local|localdomain|internal|lan|intranet|corp|home|private|test|invalid|example)$/.test(h)) return '';
  return h;
}
const tldRo = (h) => h.endsWith('.ro');
const toHttps = (u) => (u && u.startsWith('http://') ? 'https://' + u.slice(7) : u);
function plainUrl(s) { // http(s) URL without embedded credentials
  const x = safeUrl(s); if (!x) return '';
  try { const u = new URL(x); return u.username || u.password ? '' : u.href; } catch { return ''; }
}

function normVideo(v, queriedHost) {
  if (!v || typeof v !== 'object') return null;
  const raw = plainUrl(v.url);
  const urlHost = raw ? new URL(raw).host.toLowerCase() : '';
  // the video's own URL decides the origin host; channel/account host are only fallbacks (a hostile instance can claim anything there)
  const host = publicHost(urlHost) || publicHost(v.channel?.host) || publicHost(v.account?.host) || publicHost(queriedHost);
  if (!host) return null;
  const short = String(v.shortUUID || '');
  const url = (raw && urlHost === host) ? raw : (/^[\w-]{6,40}$/.test(short) ? `https://${host}/w/${short}` : '');
  if (!url) return null;
  const qh = publicHost(queriedHost);
  const thumb = toHttps(plainUrl(v.thumbnailUrl)) || (qh && typeof v.thumbnailPath === 'string' && v.thumbnailPath.startsWith('/') ? plainUrl(`https://${qh}${v.thumbnailPath}`) : '');
  const t = Date.parse(v.publishedAt || v.createdAt || '');
  const lang = v.language && typeof v.language === 'object' ? v.language.id : null;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v.uuid)) ? String(v.uuid).toLowerCase() : '';
  const chanName = clean(v.channel?.name, 80).toLowerCase();
  return {
    id: uuid || url, title: clean(v.name, 160), url, thumb,
    duration: num(v.duration), views: num(v.views), likes: num(v.likes),
    publishedAt: Number.isFinite(t) ? new Date(t).toISOString() : null,
    tags: arr(v.tags).map((x) => String(x).toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, '').slice(0, 40)).filter((x) => x.length >= 2).slice(0, 5),
    desc: clean(v.description, 300),
    channel: clean(v.channel?.displayName || v.channel?.name, 80), host,
    chan: `${chanName}@${host}`,
    declared: lang === null ? null : lang === CONFIG.lang,
  };
}
// public, published, non-live, non-sensitive, not blocked
const okVideo = (v) => v && typeof v === 'object' && !v.isLive && !v.nsfw && !v.nsfwFlags && !v.blacklisted
  && (v.privacy?.id === undefined || v.privacy.id === 1) && (v.state?.id === undefined || v.state.id === 1);

function mapVideos(j, queriedHost, declared) {
  return arr(j?.data).filter(okVideo).map((v) => normVideo(v, queriedHost)).filter(Boolean).map((v) => (declared ? { ...v, declared: true } : v));
}

async function sepia(params, start = 0) {
  const u = new URL('/api/v1/search/videos', CONFIG.sepia);
  const q = { languageOneOf: CONFIG.lang, nsfw: 'false', count: 100, start, ...params };
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  return mapVideos(await getJSON(u.href, 20000), '', true);
}
async function sepiaPages(params, pages, errors, label) {
  const out = [];
  for (let p = 0; p < pages; p++) {
    try { const r = await sepia(params, p * 100); out.push(...r); if (r.length < 20) break; }
    catch (e) { errors.push(`sepia ${label}#${p}: ${e.message}`); break; }
  }
  return out;
}

async function instanceVideos(host, sort, { tagged = true, count = 30 } = {}) {
  const u = new URL(`https://${host}/api/v1/videos`);
  const q = { nsfw: 'false', isLocal: 'true', count, sort };
  if (tagged) q.languageOneOf = CONFIG.lang;
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  return mapVideos(await getJSON(u.href, 10000), host, tagged);
}

async function checkInstance(host) {
  const c = await getJSON(`https://${host}/api/v1/config`, 8000);
  if (!c || typeof c !== 'object' || typeof c.serverVersion !== 'string') throw new Error('not a PeerTube instance');
  let roVideos = null, localTotal = null;
  try { roVideos = num((await getJSON(`https://${host}/api/v1/videos?count=1&languageOneOf=${CONFIG.lang}&nsfw=false&isLocal=true`, 8000)).total); } catch { /* optional */ }
  try { localTotal = num((await getJSON(`https://${host}/api/v1/videos?count=1&nsfw=false&isLocal=true`, 8000)).total); } catch { /* optional */ }
  return {
    host, name: clean(c.instance?.name || host, 80), software: 'PeerTube', version: clean(c.serverVersion, 30),
    signup: c.signup?.allowed ? (c.signup?.requiresApproval ? 'approval' : 'open') : 'closed',
    roVideos, localTotal, up: true, url: `https://${host}/`,
  };
}

const RO_HINT = /rom[aâ]n|\.ro\b|\bromania\b|\brou?\b/i;
async function discoverHosts(errors) {
  const hosts = new Map(); // host -> priority (lower first)
  const put = (h, p) => { const x = publicHost(h); if (x) hosts.set(x, Math.min(hosts.get(x) ?? 9, p)); };
  for (const h of CONFIG.seeds) put(h, 0);
  const queries = BROWSER ? CONFIG.directoryQueries.slice(0, 2) : CONFIG.directoryQueries;
  await pool(queries, 3, async (qs) => {
    for (let start = 0; start < 1500; start += 100) {
      let j;
      try { j = await getJSON(`${CONFIG.index}/api/v1/instances?healthy=true&count=100&start=${start}${qs ? '&' + qs : ''}`, 20000); }
      catch (e) { errors.push(`index[${qs || 'all'}]@${start}: ${e.message}`); return; }
      const data = arr(j?.data);
      for (const i of data) {
        if (!i || typeof i !== 'object') continue;
        const h = publicHost(i.host); if (!h) continue;
        const langs = arr(i.languages);
        if (langs.includes(CONFIG.lang) || tldRo(h)) put(h, 1);
        else if (qs && RO_HINT.test(`${i.name || ''} ${i.shortDescription || ''}`)) put(h, 4);
      }
      if (data.length < 100 || (qs && start >= 200)) break;
    }
  });
  return hosts;
}

const ts = (v) => { const t = Date.parse(v.publishedAt || ''); return Number.isFinite(t) ? t : 0; };
const score = (v) => v.views + 25 * v.likes;
function capPerChannel(list, cap) {
  const c = new Map();
  return list.filter((v) => { const n = (c.get(v.chan) || 0) + 1; c.set(v.chan, n); return n <= cap; });
}

export async function collect(opts = {}) {
  const errors = [];
  const now = Date.now(), T0 = now;
  const left = () => CONFIG.budgetMs - (Date.now() - T0);
  const iso = (days) => new Date(now - days * 864e5).toISOString();
  const maxInst = BROWSER ? Math.min(CONFIG.maxInstances, 25) : CONFIG.maxInstances;
  const notFuture = (v) => !v.publishedAt || Date.parse(v.publishedAt) <= now + 36e5;

  // 1) search index: newest (several pages) and most viewed, per window (the window is chosen after language verification)
  const newestRaw = await sepiaPages({ sort: '-publishedAt' }, BROWSER ? 1 : CONFIG.sepiaPages, errors, 'new');
  const popRaw = new Map();
  for (const d of CONFIG.popularDays) popRaw.set(d, await sepiaPages({ sort: '-views', startDate: iso(d) }, 1, errors, 'pop' + d));

  // 2) instances: directory + seeds + previously working hosts + hosts seen in search results
  const hosts = await discoverHosts(errors);
  for (const h of opts.prevHosts || []) { const x = publicHost(h); if (x && !hosts.has(x)) hosts.set(x, 3); }
  for (const v of [...newestRaw, ...[...popRaw.values()].flat()]) hosts.set(v.host, Math.min(hosts.get(v.host) ?? 9, 2));
  const list = [...hosts.entries()].sort((a, b) => a[1] - b[1]).slice(0, maxInst).map(([h]) => h);
  const checked = (await pool(list, 8, checkInstance)).filter(Boolean);

  // 3) per-instance samples (local videos only, so a federated copy is never credited to the wrong host)
  const sample = (await pool(checked, 8, (i) => instanceVideos(i.host, '-publishedAt'))).filter(Boolean).flat();
  const judge = (v) => { v.r = detectLang(`${v.title}. ${v.desc} ${(v.tags || []).join(' ')}`); return v; };
  const dedupe = (a) => { const s = new Set(); return a.filter((v) => !s.has(v.id) && !s.has(v.url) && s.add(v.id) && s.add(v.url)); };
  let everything = dedupe([...newestRaw, ...[...popRaw.values()].flat(), ...sample]).map(judge);
  let { trusted } = trustedHosts(everything, (v) => v.host, (v) => v.r.ro);

  // 4) videos nobody tagged with a language: look at them on Romanian hosts only; the text decides (declared language must be Romanian or strictly detected)
  let extra = [];
  if (!BROWSER && left() > 60e3) {
    const targets = checked.filter((i) => tldRo(i.host) || trusted.has(i.host) || CONFIG.seeds.includes(i.host));
    extra = (await pool(targets, 6, (i) => instanceVideos(i.host, '-publishedAt', { tagged: false }))).filter(Boolean).flat();
    const seen = new Set(everything.map((v) => v.id));
    const fresh = dedupe(extra).filter((v) => !seen.has(v.id) && !seen.has(v.url)).map(judge);
    everything = everything.concat(fresh); extra = fresh;
    ({ trusted } = trustedHosts(everything, (v) => v.host, (v) => v.r.ro));
  }
  const keep = (v) => notFuture(v) && acceptRo(v.r, v.declared === true, trusted.has(v.host) || tldRo(v.host));
  const verified = new Map();
  for (const v of everything) if (keep(v)) verified.set(v.host, (verified.get(v.host) || 0) + 1);

  const instances = checked
    .map((i) => ({ ...i, roVideos: verified.get(i.host) || 0 }))
    .filter((i) => i.roVideos >= CONFIG.minVerified || CONFIG.seeds.includes(i.host)
      || (tldRo(i.host) && (i.roVideos >= 1 || (i.localTotal !== null && i.localTotal <= 3))))
    .sort((a, b) => b.roVideos - a.roVideos);
  const listed = new Set(instances.map((i) => i.host));

  // 5) lists. Candidates = search results + samples of listed instances, all verified by text.
  const pickable = (v) => keep(v) && (listed.has(v.host) || newestRaw.includes(v) || [...popRaw.values()].some((l) => l.includes(v)));
  const pool_ = everything.filter(pickable);
  const newest = capPerChannel(pool_.slice().sort((a, b) => ts(b) - ts(a)), CONFIG.perChannelNewest).slice(0, CONFIG.newestCount);

  // most-viewed videos of the best hosts (used to complete the popular list, e.g. when the search index is down)
  let viewed = [];
  if (!BROWSER && left() > 30e3) {
    const best = instances.filter((i) => i.roVideos >= 1).slice(0, 12);
    viewed = dedupe((await pool(best, 6, (i) => instanceVideos(i.host, '-views', { count: 20 }))).filter(Boolean).flat()).map(judge)
      .filter((v) => keep(v) && !everything.some((e) => e.id === v.id));
  }
  const candidates = pool_.concat(viewed);
  let popular = [], popularDays = CONFIG.popularDays[0];
  for (const d of CONFIG.popularDays) {
    popularDays = d;
    const since = now - d * 864e5;
    popular = capPerChannel(candidates.filter((v) => ts(v) >= since && v.views > 0).sort((a, b) => score(b) - score(a)), CONFIG.perChannelPopular).slice(0, CONFIG.popularCount);
    if (popular.length >= CONFIG.popularCount) break;
  }

  const tc = new Map();
  for (const v of [...newest, ...popular]) for (const g of new Set(v.tags || [])) tc.set(g, (tc.get(g) || 0) + 1);
  const tags = [...tc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24);
  for (const v of [...newest, ...popular]) { delete v.r; delete v.desc; delete v.chan; delete v.declared; }
  return { schema: 2, tags, generatedAt: new Date(now).toISOString(), lang: CONFIG.lang, popularDays, instances: instances.map(({ localTotal, ...i }) => i), newest, popular, errors };
}
