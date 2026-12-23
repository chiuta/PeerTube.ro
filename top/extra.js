'use strict';
// Extras on top of app.js (shares its globals): surprise, "new", subtitles, follow + OPML, weekly picks, TV.
const all = () => [...new Map([...(data.fresh || []), ...data.items].map((i) => [i.url, i])).values()];
let followed = store.get('top-follow', []), onlyFollow = false, onlyCC = false;
const chan = (i) => `${i.server} ${i.cid}`;
const isFollowed = (i) => followed.some((f) => chan(f) === chan(i));
pool = () => (onlyFollow ? all() : data.items);
filters.push((i) => !onlyFollow || isFollowed(i), (i) => !onlyCC || i.cc?.length > 0);

const tools = document.querySelector('.tools'), bar = el('div', '', 'xbar wrap');
const xb = {};
const add = (key, fn) => { xb[key] = button('', 'x', fn); bar.append(xb[key]); };
add('surprise', () => {
  const list = all().filter((i) => featCat === null || i.cat === featCat);
  const i = (list.length ? list : all())[Math.floor(Math.random() * (list.length || all().length))];
  if (i) window.open(i.url, '_blank', 'noopener,noreferrer');
});
add('tv', () => tv());
add('cc', () => { onlyCC = !onlyCC; reset(); });
add('followed', () => { onlyFollow = !onlyFollow; reset(); });
add('opml', () => {
  const x = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const doc = `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><title>PeerTube.ro</title></head><body>\n${followed.map((f) => `<outline type="rss" text="${x(f.name)}" xmlUrl="https://${x(f.server)}/feeds/videos.xml?videoChannelId=${Number(f.cid)}"/>`).join('\n')}\n</body></opml>\n`;
  const a = el('a'); a.href = URL.createObjectURL(new Blob([doc], { type: 'text/x-opml' })); a.download = 'peertube-ro.opml'; a.click(); URL.revokeObjectURL(a.href);
});
const feedLink = el('a', 'RSS', 'x'); feedLink.target = '_blank'; feedLink.rel = 'noopener'; bar.append(feedLink);
tools.after(bar);

// "New" = not listed at the previous visit (kept only in this browser).
const seenKey = `top-seen-${FIXED || 'all'}`, before = new Set(store.get(seenKey, []));
function decorate() {
  if (!S.surprise) return;
  const byUrl = new Map(all().map((i) => [i.url, i]));
  for (const a of document.querySelectorAll('#feed h2 a, #latest h4 a, #featured h3 a')) {
    const h = a.parentElement;
    if (before.size && byUrl.has(a.href) && !before.has(a.href) && !h.querySelector('.nou')) h.append(el('span', S.nou, 'nou'));
  }
  for (const c of document.querySelectorAll('#feed article')) {
    const i = byUrl.get(c.querySelector('h2 a')?.href), act = c.querySelector('.act');
    if (!i?.cid || !act || act.querySelector('.follow')) continue;
    const on = isFollowed(i);
    const b = button(`${on ? '✓' : '+'} ${S.follow}`, 'save follow', () => {
      followed = on ? followed.filter((f) => chan(f) !== chan(i)) : [...followed, { server: i.server, cid: i.cid, name: i.author || i.server }].slice(-200);
      store.set('top-follow', followed); render();
    });
    b.setAttribute('aria-pressed', on); b.title = i.author || ''; act.append(b);
  }
}
function paint() {
  if (!S.surprise) return;
  if (data.items.length) store.set(seenKey, [...new Set([...all().map((i) => i.url), ...before])].slice(0, 3000));
  const set = (b, text, on) => { if (b.textContent !== text) b.textContent = text; if (on !== undefined) b.setAttribute('aria-pressed', on); };
  set(xb.surprise, `🎲 ${S.surprise}`); set(xb.tv, `📺 ${S.tv}`);
  set(xb.cc, `CC ${S.cc}`, onlyCC); set(xb.followed, `✓ ${S.followed} (${followed.length})`, onlyFollow);
  set(xb.opml, '⬇ OPML'); xb.opml.hidden = !followed.length;
  const base = FIXED ? '../feeds/' : 'feeds/';
  feedLink.href = `${base}${featCat ? `${FIXED || 'cat'}-${featCat}` : FIXED || 'all'}.xml`;
  decorate();
}
const watch = new MutationObserver(() => paint());
for (const id of ['feed', 'latest', 'featured']) watch.observe($(id), { childList: true });

// TV: plays one after another. The player is the video's own server, loaded only after the click.
function tv() {
  const list = all().filter((i) => i.duration && (featCat === null || i.cat === featCat) && (!onlyCC || i.cc?.length));
  if (!list.length) return;
  let n = 0, timer = 0, auto = true;
  const box = el('dialog', '', 'tv'), title = el('h2'), frame = el('div', '', 'screen'), nav = el('div', '', 'tvnav');
  const show = (d) => {
    n = (n + d + list.length) % list.length; clearTimeout(timer);
    const i = list[n], f = el('iframe');
    title.textContent = i.title;
    f.src = `https://${i.server}/videos/embed/${encodeURIComponent(i.url.split('/').pop())}?autoplay=1&p2p=0`;
    f.allow = 'autoplay; fullscreen'; f.referrerPolicy = 'no-referrer'; f.title = i.title;
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-presentation');
    frame.replaceChildren(f);
    if (auto) timer = setTimeout(() => show(1), (i.duration + 8) * 1000);
  };
  const pause = button('⏭ auto ✓', '', () => { auto = !auto; pause.textContent = `⏭ auto ${auto ? '✓' : '✗'}`; if (!auto) clearTimeout(timer); });
  nav.append(button('‹', '', () => show(-1)), button('›', '', () => show(1)), pause, button('✕', '', () => box.close()));
  box.append(title, frame, nav, el('small', S.tvnote));
  box.onclose = () => { clearTimeout(timer); box.remove(); };
  document.body.append(box); box.showModal(); show(0);
}

// Pick of the week: hand-written list in alese.json ({items:[{url,title,note}]}); hidden while empty.
ready.then(() => get(`${FIXED ? '../' : ''}alese.json`)).then((d) => {
  const list = (d.items || []).filter((i) => /^https:\/\//.test(i.url)).slice(0, 5);
  if (!list.length) return;
  const sec = el('section', '', 'box picks'); sec.append(el('h2', S.picks), ...list.map((i) => { const p = el('p'); p.append(link(i.url, i.title || i.url), el('small', i.note || '')); return p; }));
  $('featured').before(sec);
}).catch(() => {});
