'use strict';
const T = { ro: { sub: 'Ce e mai apreciat în fediverse, actualizat zilnic', all: 'Toate', q: 'Caută', langs: 'Orice limbă', upd: 'Actualizat', none: 'Nimic de afișat.', home: 'Portalul PeerTube.ro', note: 'Conținutul aparține autorilor. Doar servere dintr-o listă curată, cu filtru pentru conținut sensibil.', ev: 'Eveniment' },
  en: { sub: 'The most appreciated posts in the Fediverse, updated daily', all: 'All', q: 'Search', langs: 'Any language', upd: 'Updated', none: 'Nothing to show.', home: 'PeerTube.ro portal', note: 'Content belongs to its authors. Selected servers only, with a sensitive-content filter.', ev: 'Event' } };
const $ = (id) => document.getElementById(id), NAMES = { peertube: 'PeerTube', mastodon: 'Mastodon', lemmy: 'Lemmy', piefed: 'PieFed', mbin: 'Mbin', pixelfed: 'Pixelfed', misskey: 'Misskey', sharkey: 'Sharkey', mobilizon: 'Mobilizon' };
let L = /^ro/i.test(navigator.language) ? 'ro' : 'en', data = { items: [] }, plat = '', shown = 30;
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt) e.textContent = txt; if (cls) e.className = cls; return e; };
const link = (url, node) => { const a = el('a'); a.href = url; a.rel = 'noopener noreferrer'; a.target = '_blank'; a.append(node); return a; };
const when = (d) => new Date(d).toLocaleDateString(L, { day: 'numeric', month: 'short', year: 'numeric' });
function card(i) {
  const c = el('article');
  if (i.image) { const im = el('img'); im.src = i.image; im.alt = ''; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer'; im.onerror = () => im.remove(); const a = link(i.url, im); a.tabIndex = -1; c.append(a); }
  const b = el('div');
  b.append(el('small', `${NAMES[i.platform]} · ${i.server} · ${i.event ? `${T[L].ev}: ${when(i.event)}` : when(i.date)}`));
  const h = el('h2'); h.append(link(i.url, i.title || i.text.slice(0, 90))); b.append(h);
  if (i.text && i.text !== i.title) b.append(el('p', i.text.length > 220 ? i.text.slice(0, 220) + '…' : i.text));
  if (i.author) b.append(el('small', i.author));
  c.append(b); return c;
}
// interleave platforms so "All" is not dominated by one of them
function mix(list) { const g = Object.values(Object.groupBy(list, (i) => i.platform)); const out = []; for (let k = 0; g.some((a) => k < a.length); k++) g.forEach((a) => a[k] && out.push(a[k])); return out; }
function render() {
  const t = T[L], q = $('q').value.trim().toLowerCase(), lang = $('lang').value;
  document.documentElement.lang = L; $('sub').textContent = t.sub; $('q').placeholder = t.q; $('home').textContent = t.home; $('note').textContent = t.note;
  $('upd').textContent = data.updated ? `${t.upd}: ${when(data.updated)}` : '';
  $('lang').options[0].textContent = t.langs;
  $('tabs').replaceChildren(...['', ...Object.keys(NAMES).filter((p) => data.items.some((i) => i.platform === p))].map((p) => {
    const b = el('button', p ? NAMES[p] : t.all); b.type = 'button'; b.setAttribute('aria-pressed', p === plat); b.onclick = () => { plat = p; shown = 30; render(); }; return b;
  }));
  const list = data.items.filter((i) => (!plat || i.platform === plat) && (!lang || i.lang === lang) && (!q || `${i.title} ${i.text} ${i.author}`.toLowerCase().includes(q)));
  const out = (plat ? list : mix(list)).slice(0, shown).map(card);
  $('feed').replaceChildren(...(out.length ? out : [el('p', t.none)]));
  $('more').hidden = list.length <= shown;
}
$('q').oninput = $('lang').onchange = () => { shown = 30; render(); };
$('more').onclick = () => { shown += 30; render(); };
$('ui').onclick = () => { L = L === 'ro' ? 'en' : 'ro'; render(); };
fetch('data.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => {
  data = d;
  const names = (c) => { try { return new Intl.DisplayNames([L], { type: 'language' }).of(c); } catch { return c; } };
  [...new Set(d.items.map((i) => i.lang).filter(Boolean))].sort().forEach((c) => $('lang').add(new Option(names(c), c)));
  render();
}).catch(render);
