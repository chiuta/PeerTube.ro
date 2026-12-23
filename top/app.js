'use strict';
const filters = []; // extra.js adds feed filters here
let pool = () => data.items;
let S = {}; // UI strings of the current language, from i18n/<lang>.json
const $ = (id) => document.getElementById(id);
const FIXED = document.documentElement.dataset.fixed || '';
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
let L = FIXED || (/^ro/i.test(navigator.language) ? 'ro' : 'en'), data = { items: [] }, shown = 24, tag = '', onlySaved = false;
let saved = store.get('top-saved', []), view = store.get('top-view', 'list');
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt) e.textContent = txt; if (cls) e.className = cls; return e; };
const button = (txt, cls, fn) => { const b = el('button', txt, cls); b.type = 'button'; b.onclick = fn; return b; };
const link = (url, node) => { const a = el('a'); a.href = url; a.rel = 'noopener noreferrer'; a.target = '_blank'; a.append(node); return a; };
const when = (d) => new Date(d).toLocaleDateString(L, { day: 'numeric', month: 'long', year: 'numeric' });
const clock = (s) => [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].filter((x, n) => n || x).map((x, n) => (n ? String(x).padStart(2, '0') : x)).join(':');
const names = (c) => { try { return new Intl.DisplayNames([c], { type: 'language' }).of(c); } catch { return c; } };
const SORTS = { score: (a, b) => b.score - a.score, likes: (a, b) => b.likes - a.likes || b.score - a.score, views: (a, b) => b.views - a.views,
  new: (a, b) => Date.parse(b.date) - Date.parse(a.date), old: (a, b) => Date.parse(a.date) - Date.parse(b.date), inst: (a, b) => a.server.localeCompare(b.server) || b.score - a.score };
function why(i) {
  const c = S, n = (x) => (x || 0).toLocaleString(L);
  return el('small', `${c.why}: ${c.rank} ${i.rank} · ${c.score} ${n(i.score)} = ${i.views > 1e5 ? `${n(1e5)} (max.; ${n(i.views)})` : n(i.views)} ${c.views.toLowerCase()} + 5 × ${n(i.likes)} ${c.likes.toLowerCase()} · ${c.win.replace('{d}', i.window)} · max. ${i.window === 14 && !FIXED ? `2/${S.ch}, 3/${c.inst.toLowerCase()}` : `3/${S.ch}`}`, 'why');
}
function thumb(i) {
  const b = link(i.url, ''); b.className = 'thumb'; b.setAttribute('aria-label', `${S.play}: ${i.title}`);
  if (i.image) { const im = el('img'); im.alt = ''; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer'; pimg(im, i.image); im.onerror = () => im.remove(); b.append(im); }
  b.append(el('span', '▶', 'play')); if (i.duration) b.append(el('span', clock(i.duration), 'dur'));
  return b;
}
function card(i) {
  const u = S, c = el('article'), body = el('div', '', 'body');
  const meta = el('p', '', 'meta'); meta.append(el('span', i.server, 'badge'), el('time', when(i.date)));
  const h = el('h2'), a = link(i.url, i.title || i.text.slice(0, 90)); if (i.lang) a.dataset.lang = i.lang; h.append(a);
  body.append(meta, h);
  if (i.text && i.text !== i.title) body.append(el('p', i.text.length > 200 ? i.text.slice(0, 200) + '…' : i.text, 'text'));
  const on = saved.some((s) => s.url === i.url);
  const act = el('div', '', 'act'); if (i.author) act.append(el('span', i.author, 'author'));
  const s = button(`${on ? '★' : '☆'} ${u.save}`, 'save', () => { saved = on ? saved.filter((x) => x.url !== i.url) : [i, ...saved].slice(0, 200); store.set('top-saved', saved); render(); });
  s.setAttribute('aria-pressed', on); act.append(s); body.append(act);
  const d = el('details'); d.append(el('summary', S.why), why(i)); if (i.rank) body.append(d);
  if (i.licence) act.append(el('span', `© ${i.licence}`, 'author'));
  const r = el('a', `⚑ ${S.report}`, 'report'); r.href = `mailto:alexio@trom.tf?subject=Raportare%20PeerTube.ro&body=${encodeURIComponent(i.url)}`; act.append(r);
  c.append(thumb(i), body); return c;
}
// Left column: six videos at a time, from different categories, rotating by itself.
const ROT = 6;
let rotList = [], rotAt = 0, rotStop = matchMedia('(prefers-reduced-motion: reduce)').matches;
function showLatest() {
  const n = rotList.length;
  rotAt = n ? ((rotAt % n) + n) % n : 0;
  $('latest').replaceChildren(...Array.from({ length: Math.min(ROT, n) }, (_, x) => rotList[(rotAt + x) % n]).map(([k, i]) => {
    const c = el('article'); const a = link(i.url, i.title); if (i.lang) a.dataset.lang = i.lang;
    const h = el('h4'); h.append(a); const d = el('div'); const s = el('small', i.server); s.append(el('span', when(i.date))); d.append(h, s, el('small', S.cats?.[k] || '')); c.append(thumb(i), d); return c;
  }));
  let nav = $('rot');
  if (!nav) {
    nav = el('div'); nav.id = 'rot';
    const add = (text, label, fn) => { const b = button(text, '', fn); b.title = label; b.setAttribute('aria-label', label); nav.append(b); };
    add('‹', 'Înapoi / Previous', () => step(-ROT)); add('', 'Pauză / Pause', () => { rotStop = !rotStop; showLatest(); }); add('›', 'Înainte / Next', () => step(ROT));
    $('latest').before(nav);
  }
  nav.hidden = n <= ROT;
  nav.children[1].textContent = rotStop ? '▶' : '❚❚';
  nav.children[1].setAttribute('aria-pressed', rotStop);
}
function step(d) { rotAt += d; showLatest(); }
setInterval(() => {
  const list = $('latest'), box = list.parentElement;
  if (rotStop || document.hidden || rotList.length <= ROT || box.matches(':hover') || box.contains(document.activeElement)) return;
  list.classList.add('out');
  setTimeout(() => { step(ROT); list.classList.remove('out'); }, 450);
}, 12000);
const BLOCKTAG = /^(misc|unknown)$/;
function side() {
  const count = {};
  for (const i of data.items) for (const t of new Set(i.tags || [])) count[t] = (count[t] || 0) + 1;
  const top = Object.entries(count).filter(([t]) => !BLOCKTAG.test(t)).sort((a, b) => b[1] - a[1]).slice(0, 24).sort((a, b) => a[0].localeCompare(b[0]));
  const max = Math.max(1, ...top.map(([, n]) => n));
  $('tags').replaceChildren(...top.map(([t, n]) => { const b = button(t, `tag s${Math.ceil((n / max) * 3)}`, () => { tag = tag === t ? '' : t; shown = 24; render(); }); b.title = n; b.setAttribute('aria-pressed', tag === t); return b; }));
  $('tagbox').hidden = !top.length;
  const groups = new Map();
  for (const i of [...(data.fresh || data.items)].sort(SORTS.new)) { const k = i.cat >= 1 && i.cat <= 18 ? i.cat : 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); }
  const cols = [...groups].sort((a, b) => (a[0] || 99) - (b[0] || 99)), total = cols.reduce((n, [, l]) => n + l.length, 0);
  rotList = [];
  for (let n = 0; rotList.length < total; n++) for (const [k, l] of cols) if (l[n]) rotList.push([k, l[n]]);
  showLatest();
}
// Featured box above the feed: newest (or top) videos, filtered by category.
let featNew = true, featCat = null, featUrl = '';
function featured(show) {
  const box = $('featured'), pool = (featNew ? [...(data.fresh || [])].sort(SORTS.new) : [...data.items].sort(SORTS.score)).filter((i) => i.image);
  box.hidden = !show || !pool.length;
  if (box.hidden) return;
  const id = (i) => (i.cat >= 1 && i.cat <= 18 ? i.cat : 0);
  const cats = [...new Set((data.fresh || []).map(id))].sort((a, b) => (a || 99) - (b || 99));
  const list = pool.filter((i) => featCat === null || !featNew || id(i) === featCat).slice(0, 6);
  if (!list.length) featCat = null;
  const cur = list.find((i) => i.url === featUrl) || list[0] || pool[0];
  const press = (text, on, fn) => { const b = button(text, 'chip', () => { fn(); featUrl = ''; featured(true); }); b.setAttribute('aria-pressed', on); return b; };
  const head = el('div', '', 'fhead'); head.append(el('h2', S.latest), press(S.new, featNew, () => { featNew = true; }), press('★ Top', !featNew, () => { featNew = false; }));
  const chips = el('div', '', 'fcats'); chips.hidden = !featNew;
  chips.append(press(S.all || '✱', featCat === null, () => { featCat = null; }), ...cats.map((c) => press(S.cats?.[c] || '', featCat === c, () => { featCat = c; })));
  const title = el('h3'), a = link(cur.url, cur.title); if (cur.lang) a.dataset.lang = cur.lang; title.append(a);
  const strip = el('div', '', 'fstrip'); strip.append(...list.map((i) => { const b = button('', '', () => { featUrl = i.url; featured(true); }); b.title = i.title; b.setAttribute('aria-label', i.title); b.setAttribute('aria-pressed', i === cur); const im = el('img'); im.alt = ''; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer'; pimg(im, i.image); b.append(im); return b; }));
  box.replaceChildren(head, chips, thumb(cur), title, el('small', `${cur.server} · ${when(cur.date)}`), strip);
}
function render() {
  const t = S, u = S, s = S, q = $('q').value.trim().toLowerCase();
  document.documentElement.lang = FIXED || L; $('sub').textContent = t.sub; $('q').placeholder = t.q; $('home').textContent = t.home; $('note').textContent = t.note;
  $('upd').textContent = data.updated ? `${Date.now() - Date.parse(data.updated) > 1728e5 ? '⚠ ' : ''}${t.upd}: ${when(data.updated)}` : '';
  if (!FIXED) $('lang').options[0].textContent = t.langs;
  for (const [id, k] of [['htags', 'tags'], ['hlatest', 'latest'], ['more', 'more']]) $(id).textContent = u[k];
  $('saved').textContent = `★ ${u.saved} (${saved.length})`; $('saved').setAttribute('aria-pressed', onlySaved);
  $('view').textContent = view === 'list' ? `▦ ${u.grid}` : `☰ ${u.list}`; $('theme').setAttribute('aria-label', u.theme);
  $('sort').setAttribute('aria-label', s.sort);
  for (const o of $('sort').options) o.textContent = `${s.sort}: ${o.value === 'new' || o.value === 'old' ? s[o.value] : s[o.value].toLowerCase()}`;
  side();
  featured(!q && !tag && !onlySaved);
  const list = (onlySaved ? saved : pool()).filter((i) => filters.every((f) => f(i)) && (!tag || (i.tags || []).includes(tag)) && (!q || `${i.title} ${i.text} ${i.author} ${i.server} ${(i.tags || []).join(' ')}`.toLowerCase().includes(q))).slice().sort(SORTS[$('sort').value] || SORTS.score);
  const out = list.slice(0, shown).map(card);
  $('feed').className = view; $('feed').replaceChildren(...(out.length ? out : [el('p', t.none, 'empty')]));
  $('more').hidden = list.length <= shown;
}
const reset = () => { shown = 24; render(); };
$('q').oninput = $('sort').onchange = reset;
$('saved').onclick = () => { onlySaved = !onlySaved; reset(); };
$('view').onclick = () => { view = view === 'list' ? 'grid' : 'list'; store.set('top-view', view); render(); };
$('more').onclick = () => { shown += 24; render(); };
const theme = (x) => { document.documentElement.dataset.theme = x; $('theme').textContent = x === 'dark' ? '☀' : '☾'; };
theme(store.get('top-theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
$('theme').onclick = () => { const x = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; store.set('top-theme', x); theme(x); };
$('ui').hidden = !!FIXED;
$('ui').onclick = async () => { L = L === 'ro' ? 'en' : 'ro'; await strings(); render(); };
$('lang').onchange = () => { location.href = `${FIXED ? '../' : ''}${$('lang').value ? $('lang').value + '/' : ''}`; };
$('today').textContent = new Date().toLocaleDateString(L, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const get = (u) => fetch(u, { cache: 'no-cache' }).then((r) => r.json());
const strings = () => get(`${FIXED ? '../' : ''}i18n/${L}.json`).catch(() => get(`${FIXED ? '../' : ''}i18n/en.json`)).then((x) => { S = x; });
const ready = strings();
ready.then(() => get('data.json')).then(async (d) => {
  data = d;
  const base = FIXED ? '../' : '', langs = Object.entries(d.languages || (await get('../data.json')).languages || {}).sort((a, b) => b[1] - a[1]);
  [...langs].sort().forEach(([c]) => $('lang').add(new Option(names(c), c)));
  $('lang').value = FIXED;
  $('langnav').replaceChildren(...[['', 'PeerTube'], ...langs.slice(0, 10).map(([c]) => [c, names(c)])].map(([c, n]) => { const a = el('a', c ? n : '★ Top'); a.href = base + (c ? `${c}/` : '') || './'; if (c === FIXED) a.setAttribute('aria-current', 'page'); return a; }));
  render();
}).catch(render);
// scroll infinit: butonul „mai multe” se apasă singur când te apropii de el
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting || $('more').hidden) return;
    $('more').onclick(); io.unobserve($('more')); io.observe($('more'));
  }, { rootMargin: '800px' });
  io.observe($('more'));
}
