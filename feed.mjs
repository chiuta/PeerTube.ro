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
    desc: String(v.description || '').slice(0, 300),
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

  try { newest = await sepia({ sort: '-publishedAt', count: 100 }); } catch (e) { errors.push('sepia new: ' + e.message); }
  for (const d of CONFIG.popularDays) {
    try {
      popular = (await sepia({ sort: '-views', startDate: iso(d), count: 100 }));
      popularDays = d;
      if (popular.length >= 12) break;
    } catch (e) { errors.push('sepia pop: ' + e.message); break; }
  }

  // instances: directory + seeds + hosts that actually publish Romanian videos
  const hosts = await discoverHosts(errors);
  for (const h of opts.prevHosts || []) { const x = cleanHost(h); if (x && !hosts.has(x)) hosts.set(x, 3); }
  for (const v of [...newest, ...popular]) if (v.host) hosts.set(v.host, Math.min(hosts.get(v.host) ?? 9, 2));
  const list = [...hosts.entries()].sort((a, b) => a[1] - b[1]).slice(0, CONFIG.maxInstances).map(([h]) => h);
  const checked = (await pool(list, 8, checkInstance)).filter(Boolean);

  // language verification: the language tag set by uploaders/instances is unreliable, so every video is also judged by its own text
  const sample = (await pool(checked, 8, (i) => instanceVideos(i.host, '-publishedAt'))).filter(Boolean).flat();
  const judge = (v) => { v.r = detectLang(`${v.title}. ${v.desc} ${(v.tags || []).join(' ')}`); return v; };
  const everything = [...newest, ...popular, ...sample].map(judge);
  const { trusted } = trustedHosts(everything, (v) => v.host, (v) => v.r.ro);
  const tldRo = (h) => h.endsWith('.ro');
  const keep = (v) => acceptRo(v.r, true, trusted.has(v.host) || tldRo(v.host));
  const verified = new Map();
  for (const v of everything) if (keep(v)) verified.set(v.host, (verified.get(v.host) || 0) + 1);
  const dedupe = (a) => { const s = new Set(); return a.filter((v) => keep(v) && !s.has(v.url) && s.add(v.url)); };
  newest = dedupe(newest).slice(0, CONFIG.newestCount); popular = dedupe(popular).slice(0, CONFIG.popularCount);
  const instances = checked
    .map((i) => ({ ...i, roVideos: verified.get(i.host) || 0 }))
    .filter((i) => i.roVideos >= 3 || tldRo(i.host) || CONFIG.seeds.includes(i.host))
    .sort((a, b) => b.roVideos - a.roVideos);

  // fallback when the search index is unavailable: ask the working instances directly
  if (!newest.length && instances.length) {
    const lists = (await pool(instances.slice(0, 12), 6, (i) => instanceVideos(i.host, '-publishedAt'))).filter(Boolean).flat();
    const seen = new Set();
    newest = lists.map(judge).filter((v) => keep(v) && !seen.has(v.url) && seen.add(v.url)).sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)).slice(0, CONFIG.newestCount);
  }
  if (!popular.length && instances.length) {
    const lists = (await pool(instances.slice(0, 12), 6, (i) => instanceVideos(i.host, '-trending'))).filter(Boolean).flat();
    const seen = new Set();
    popular = lists.map(judge).filter((v) => keep(v) && !seen.has(v.url) && seen.add(v.url)).sort((a, b) => b.views - a.views).slice(0, CONFIG.popularCount);
  }

  const tc = new Map();
  for (const v of [...newest, ...popular]) for (const g of new Set(v.tags || [])) tc.set(g, (tc.get(g) || 0) + 1);
  const tags = [...tc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24);
  for (const v of [...newest, ...popular]) { delete v.r; delete v.desc; }
  return { schema: 2, tags, generatedAt: new Date(now).toISOString(), lang: CONFIG.lang, popularDays, instances, newest, popular, errors };
}
