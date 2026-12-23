'use strict';
const T = {
  de: {"all": "Alle", "q": "Suchen", "upd": "Aktualisiert", "none": "Nichts anzuzeigen.", "home": "PeerTube.ro-Portal", "note": "Die Inhalte gehören ihren Urhebern. Nur ausgewählte Server, mit Filter für sensible Inhalte.", "sub": "Die beliebtesten Beiträge im PeerTube, täglich aktualisiert", "ev": "Veranstaltung"},
  fr: {"all": "Tout", "q": "Rechercher", "upd": "Mis à jour", "none": "Rien à afficher.", "home": "Portail PeerTube.ro", "note": "Les contenus appartiennent à leurs auteurs. Serveurs sélectionnés, avec filtre des contenus sensibles.", "sub": "Les publications les plus appréciées du PeerTube, chaque jour", "ev": "Événement"},
  es: {"all": "Todo", "q": "Buscar", "upd": "Actualizado", "none": "Nada que mostrar.", "home": "Portal PeerTube.ro", "note": "El contenido pertenece a sus autores. Solo servidores seleccionados, con filtro de contenido sensible.", "sub": "Lo más apreciado del PeerTube, actualizado a diario", "ev": "Evento"},
  it: {"all": "Tutto", "q": "Cerca", "upd": "Aggiornato", "none": "Niente da mostrare.", "home": "Portale PeerTube.ro", "note": "I contenuti appartengono agli autori. Solo server selezionati, con filtro per contenuti sensibili.", "sub": "I post più apprezzati del PeerTube, aggiornati ogni giorno", "ev": "Evento"},
  pt: {"all": "Tudo", "q": "Pesquisar", "upd": "Atualizado", "none": "Nada para mostrar.", "home": "Portal PeerTube.ro", "note": "O conteúdo pertence aos autores. Apenas servidores selecionados, com filtro de conteúdo sensível.", "sub": "As publicações mais apreciadas do PeerTube, todos os dias", "ev": "Evento"},
  nl: {"all": "Alles", "q": "Zoeken", "upd": "Bijgewerkt", "none": "Niets te tonen.", "home": "PeerTube.ro-portaal", "note": "De inhoud is van de makers. Alleen geselecteerde servers, met filter voor gevoelige inhoud.", "sub": "De meest gewaardeerde berichten in de PeerTube, dagelijks bijgewerkt", "ev": "Evenement"},
  sv: {"all": "Alla", "q": "Sök", "upd": "Uppdaterad", "none": "Inget att visa.", "home": "PeerTube.ro-portalen", "note": "Innehållet tillhör upphovspersonerna. Endast utvalda servrar, med filter för känsligt innehåll.", "sub": "De mest uppskattade inläggen i PeerTube, uppdateras dagligen", "ev": "Evenemang"},
  fi: {"all": "Kaikki", "q": "Haku", "upd": "Päivitetty", "none": "Ei näytettävää.", "home": "PeerTube.ro-portaali", "note": "Sisältö kuuluu tekijöilleen. Vain valitut palvelimet, arkaluonteisen sisällön suodatus.", "sub": "PeerTuben arvostetuimmat julkaisut, päivittäin", "ev": "Tapahtuma"},
  da: {"all": "Alle", "q": "Søg", "upd": "Opdateret", "none": "Intet at vise.", "home": "PeerTube.ro-portalen", "note": "Indholdet tilhører ophavsfolkene. Kun udvalgte servere, med filter for følsomt indhold.", "sub": "De mest værdsatte opslag i PeerTubet, opdateres dagligt", "ev": "Begivenhed"},
  pl: {"all": "Wszystko", "q": "Szukaj", "upd": "Zaktualizowano", "none": "Brak treści.", "home": "Portal PeerTube.ro", "note": "Treści należą do autorów. Tylko wybrane serwery, z filtrem treści wrażliwych.", "sub": "Najbardziej doceniane wpisy w PeerTube, codziennie", "ev": "Wydarzenie"},
  ja: {"all": "すべて", "q": "検索", "upd": "更新", "none": "表示する内容がありません。", "home": "PeerTube.ro ポータル", "note": "コンテンツは作者に帰属します。選定したサーバーのみ、センシティブな内容は除外しています。", "sub": "PeerTubeで特に支持された投稿を毎日更新", "ev": "イベント"},
  eu: {"all": "Dena", "q": "Bilatu", "upd": "Eguneratua", "none": "Ez dago erakusteko ezer.", "home": "PeerTube.ro ataria", "note": "Edukia egileena da. Hautatutako zerbitzariak bakarrik, eduki hunkigarrien iragazkiarekin.", "sub": "PeerTube argitalpen estimatuenak, egunero", "ev": "Ekitaldia"},
  ro: { sub: 'Cele mai apreciate videoclipuri PeerTube, actualizate zilnic', all: 'Toate', q: 'Caută', langs: 'Orice limbă', upd: 'Actualizat', none: 'Nimic de afișat.', home: 'Portalul PeerTube.ro', note: 'Conținutul aparține autorilor. Doar servere dintr-o listă curată, cu filtru pentru conținut sensibil.', ev: 'Eveniment' },
  en: { sub: 'The most appreciated PeerTube videos, updated daily', all: 'All', q: 'Search', langs: 'Any language', upd: 'Updated', none: 'Nothing to show.', home: 'PeerTube.ro portal', note: 'Content belongs to its authors. Selected servers only, with a sensitive-content filter.', ev: 'Event' } };
const $ = (id) => document.getElementById(id);
const FIXED = document.documentElement.dataset.fixed || '';
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
let L = FIXED ? (T[FIXED] ? FIXED : 'en') : /^ro/i.test(navigator.language) ? 'ro' : 'en', data = { items: [] }, shown = 24, tag = '', onlySaved = false;
let saved = store.get('top-saved', []), view = store.get('top-view', 'list');
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt) e.textContent = txt; if (cls) e.className = cls; return e; };
const button = (txt, cls, fn) => { const b = el('button', txt, cls); b.type = 'button'; b.onclick = fn; return b; };
const link = (url, node) => { const a = el('a'); a.href = url; a.rel = 'noopener noreferrer'; a.target = '_blank'; a.append(node); return a; };
const when = (d) => new Date(d).toLocaleDateString(L, { day: 'numeric', month: 'long', year: 'numeric' });
const clock = (s) => [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].filter((x, n) => n || x).map((x, n) => (n ? String(x).padStart(2, '0') : x)).join(':');
const names = (c) => { try { return new Intl.DisplayNames([c], { type: 'language' }).of(c); } catch { return c; } };
const U = {"ro": {"tags": "Etichete populare", "latest": "Ultimele videoclipuri", "saved": "De văzut", "grid": "Grilă", "list": "Listă", "play": "Redă", "save": "Salvează", "close": "Închide", "open": "Deschide pe instanță", "more": "Mai multe", "theme": "Temă"}, "en": {"tags": "Popular tags", "latest": "Latest videos", "saved": "Watch later", "grid": "Grid", "list": "List", "play": "Play", "save": "Save", "close": "Close", "open": "Open on instance", "more": "Load more", "theme": "Theme"}, "de": {"tags": "Beliebte Tags", "latest": "Neueste Videos", "saved": "Später ansehen", "grid": "Raster", "list": "Liste", "play": "Abspielen", "save": "Merken", "close": "Schließen", "open": "Auf der Instanz öffnen", "more": "Mehr laden", "theme": "Design"}, "fr": {"tags": "Tags populaires", "latest": "Dernières vidéos", "saved": "À voir", "grid": "Grille", "list": "Liste", "play": "Lire", "save": "Garder", "close": "Fermer", "open": "Ouvrir sur l’instance", "more": "Voir plus", "theme": "Thème"}, "es": {"tags": "Etiquetas populares", "latest": "Últimos vídeos", "saved": "Ver después", "grid": "Cuadrícula", "list": "Lista", "play": "Reproducir", "save": "Guardar", "close": "Cerrar", "open": "Abrir en la instancia", "more": "Cargar más", "theme": "Tema"}, "it": {"tags": "Tag popolari", "latest": "Ultimi video", "saved": "Da vedere", "grid": "Griglia", "list": "Elenco", "play": "Riproduci", "save": "Salva", "close": "Chiudi", "open": "Apri sull’istanza", "more": "Carica altri", "theme": "Tema"}, "pt": {"tags": "Etiquetas populares", "latest": "Vídeos recentes", "saved": "Ver depois", "grid": "Grelha", "list": "Lista", "play": "Reproduzir", "save": "Guardar", "close": "Fechar", "open": "Abrir na instância", "more": "Carregar mais", "theme": "Tema"}, "nl": {"tags": "Populaire tags", "latest": "Nieuwste video’s", "saved": "Later kijken", "grid": "Raster", "list": "Lijst", "play": "Afspelen", "save": "Bewaren", "close": "Sluiten", "open": "Openen op instantie", "more": "Meer laden", "theme": "Thema"}};
const C = {"ro": {"sort": "Sortare", "score": "Scor", "likes": "Aprecieri", "views": "Vizualizări", "new": "Cele mai noi", "old": "Cele mai vechi", "inst": "Instanță", "rank": "Locul", "win": "publicat în ultimele {d} zile", "why": "De ce e în top"}, "en": {"sort": "Sort", "score": "Score", "likes": "Likes", "views": "Views", "new": "Newest", "old": "Oldest", "inst": "Instance", "rank": "Rank", "win": "published in the last {d} days", "why": "Why it is here"}, "de": {"sort": "Sortieren", "score": "Punkte", "likes": "Likes", "views": "Aufrufe", "new": "Neueste", "old": "Älteste", "inst": "Instanz", "rank": "Platz", "win": "in den letzten {d} Tagen veröffentlicht", "why": "Warum hier"}, "fr": {"sort": "Trier", "score": "Score", "likes": "J’aime", "views": "Vues", "new": "Plus récentes", "old": "Plus anciennes", "inst": "Instance", "rank": "Rang", "win": "publié ces {d} derniers jours", "why": "Pourquoi ici"}, "es": {"sort": "Ordenar", "score": "Puntuación", "likes": "Me gusta", "views": "Visualizaciones", "new": "Más recientes", "old": "Más antiguos", "inst": "Instancia", "rank": "Puesto", "win": "publicado en los últimos {d} días", "why": "Por qué está aquí"}, "it": {"sort": "Ordina", "score": "Punteggio", "likes": "Mi piace", "views": "Visualizzazioni", "new": "Più recenti", "old": "Meno recenti", "inst": "Istanza", "rank": "Posizione", "win": "pubblicato negli ultimi {d} giorni", "why": "Perché è qui"}, "pt": {"sort": "Ordenar", "score": "Pontuação", "likes": "Gostos", "views": "Visualizações", "new": "Mais recentes", "old": "Mais antigos", "inst": "Instância", "rank": "Posição", "win": "publicado nos últimos {d} dias", "why": "Porque está aqui"}, "nl": {"sort": "Sorteren", "score": "Score", "likes": "Likes", "views": "Weergaven", "new": "Nieuwste", "old": "Oudste", "inst": "Instantie", "rank": "Plaats", "win": "gepubliceerd in de laatste {d} dagen", "why": "Waarom hier"}};
const CH = { ro: 'canal', en: 'channel', de: 'Kanal', fr: 'chaîne', es: 'canal', it: 'canale', pt: 'canal', nl: 'kanaal' };
const SORTS = { score: (a, b) => b.score - a.score, likes: (a, b) => b.likes - a.likes || b.score - a.score, views: (a, b) => b.views - a.views,
  new: (a, b) => Date.parse(b.date) - Date.parse(a.date), old: (a, b) => Date.parse(a.date) - Date.parse(b.date), inst: (a, b) => a.server.localeCompare(b.server) || b.score - a.score };
function why(i) {
  const c = C[L] || C.en, n = (x) => (x || 0).toLocaleString(L);
  return el('small', `${c.why}: ${c.rank} ${i.rank} · ${c.score} ${n(i.score)} = ${i.views > 1e5 ? `${n(1e5)} (max.; ${n(i.views)})` : n(i.views)} ${c.views.toLowerCase()} + 5 × ${n(i.likes)} ${c.likes.toLowerCase()} · ${c.win.replace('{d}', i.window)} · max. ${i.window === 14 && !FIXED ? `2/${CH[L] || CH.en}, 3/${c.inst.toLowerCase()}` : `3/${CH[L] || CH.en}`}`, 'why');
}
const embed = (u) => { const m = /^(https:\/\/[^/]+)\/(?:videos\/watch|w)\/([\w-]+)/.exec(u); return m && `${m[1]}/videos/embed/${m[2]}?autoplay=1`; };

function play(i) {
  const src = embed(i.url);
  if (!src) return window.open(i.url, '_blank', 'noopener');
  const f = el('iframe'); f.src = src; f.title = i.title; f.allow = 'autoplay; fullscreen; picture-in-picture'; f.referrerPolicy = 'no-referrer';
  f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups');
  $('frame').replaceChildren(f); $('ptitle').textContent = i.title; $('popen').href = i.url; $('player').showModal();
}
function thumb(i) {
  const b = button('', 'thumb', () => play(i)); b.setAttribute('aria-label', `${(U[L] || U.en).play}: ${i.title}`);
  if (i.image) { const im = el('img'); im.src = i.image; im.alt = ''; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer'; im.onerror = () => im.remove(); b.append(im); }
  b.append(el('span', '▶', 'play')); if (i.duration) b.append(el('span', clock(i.duration), 'dur'));
  return b;
}
function card(i) {
  const u = U[L] || U.en, c = el('article'), body = el('div', '', 'body');
  const meta = el('p', '', 'meta'); meta.append(el('span', i.server, 'badge'), el('time', when(i.date)));
  const h = el('h2'); h.append(link(i.url, i.title || i.text.slice(0, 90)));
  body.append(meta, h);
  if (i.text && i.text !== i.title) body.append(el('p', i.text.length > 200 ? i.text.slice(0, 200) + '…' : i.text, 'text'));
  const on = saved.some((s) => s.url === i.url);
  const act = el('div', '', 'act'); if (i.author) act.append(el('span', i.author, 'author'));
  const s = button(`${on ? '★' : '☆'} ${u.save}`, 'save', () => { saved = on ? saved.filter((x) => x.url !== i.url) : [i, ...saved].slice(0, 200); store.set('top-saved', saved); render(); });
  s.setAttribute('aria-pressed', on); act.append(s); body.append(act);
  const d = el('details'); d.append(el('summary', (C[L] || C.en).why), why(i)); body.append(d);
  c.append(thumb(i), body); return c;
}
const BLOCKTAG = /^(misc|unknown)$/;
function side() {
  const count = {};
  for (const i of data.items) for (const t of new Set(i.tags || [])) count[t] = (count[t] || 0) + 1;
  const top = Object.entries(count).filter(([t]) => !BLOCKTAG.test(t)).sort((a, b) => b[1] - a[1]).slice(0, 24).sort((a, b) => a[0].localeCompare(b[0]));
  const max = Math.max(1, ...top.map(([, n]) => n));
  $('tags').replaceChildren(...top.map(([t, n]) => { const b = button(t, `tag s${Math.ceil((n / max) * 3)}`, () => { tag = tag === t ? '' : t; shown = 24; render(); }); b.title = n; b.setAttribute('aria-pressed', tag === t); return b; }));
  $('tagbox').hidden = !top.length;
  $('latest').replaceChildren(...[...data.items].sort(SORTS.new).slice(0, 5).map((i) => { const c = el('article'); const h = el('h3'); h.append(link(i.url, i.title)); c.append(thumb(i), el('small', i.server), h); return c; }));
}
function render() {
  const t = T[L], u = U[L] || U.en, s = C[L] || C.en, q = $('q').value.trim().toLowerCase();
  document.documentElement.lang = FIXED || L; $('sub').textContent = t.sub; $('q').placeholder = t.q; $('home').textContent = t.home; $('note').textContent = t.note;
  $('upd').textContent = data.updated ? `${t.upd}: ${when(data.updated)}` : '';
  if (!FIXED) $('lang').options[0].textContent = t.langs;
  for (const [id, k] of [['htags', 'tags'], ['hlatest', 'latest'], ['more', 'more'], ['pclose', 'close'], ['popen', 'open']]) $(id).textContent = u[k];
  $('saved').textContent = `★ ${u.saved} (${saved.length})`; $('saved').setAttribute('aria-pressed', onlySaved);
  $('view').textContent = view === 'list' ? `▦ ${u.grid}` : `☰ ${u.list}`; $('theme').setAttribute('aria-label', u.theme);
  $('sort').setAttribute('aria-label', s.sort);
  for (const o of $('sort').options) o.textContent = `${s.sort}: ${o.value === 'new' || o.value === 'old' ? s[o.value] : s[o.value].toLowerCase()}`;
  side();
  const list = (onlySaved ? saved : data.items).filter((i) => (!tag || (i.tags || []).includes(tag)) && (!q || `${i.title} ${i.text} ${i.author} ${i.server} ${(i.tags || []).join(' ')}`.toLowerCase().includes(q))).slice().sort(SORTS[$('sort').value] || SORTS.score);
  const out = list.slice(0, shown).map(card);
  $('feed').className = view; $('feed').replaceChildren(...(out.length ? out : [el('p', t.none, 'empty')]));
  $('more').hidden = list.length <= shown;
}
const reset = () => { shown = 24; render(); };
$('q').oninput = $('sort').onchange = reset;
$('saved').onclick = () => { onlySaved = !onlySaved; reset(); };
$('view').onclick = () => { view = view === 'list' ? 'grid' : 'list'; store.set('top-view', view); render(); };
$('more').onclick = () => { shown += 24; render(); };
$('pclose').onclick = () => $('player').close();
$('player').onclose = () => $('frame').replaceChildren();
$('player').onclick = (e) => { if (e.target === $('player')) $('player').close(); };
const theme = (x) => { document.documentElement.dataset.theme = x; $('theme').textContent = x === 'dark' ? '☀' : '☾'; };
theme(store.get('top-theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
$('theme').onclick = () => { const x = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; store.set('top-theme', x); theme(x); };
$('ui').hidden = !!FIXED;
$('ui').onclick = () => { L = L === 'ro' ? 'en' : 'ro'; render(); };
$('lang').onchange = () => { location.href = `${FIXED ? '../' : ''}${$('lang').value ? $('lang').value + '/' : ''}`; };
$('today').textContent = new Date().toLocaleDateString(L, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const get = (u) => fetch(u, { cache: 'no-cache' }).then((r) => r.json());
get('data.json').then(async (d) => {
  data = d;
  const base = FIXED ? '../' : '', langs = Object.entries(d.languages || (await get('../data.json')).languages || {}).sort((a, b) => b[1] - a[1]);
  [...langs].sort().forEach(([c]) => $('lang').add(new Option(names(c), c)));
  $('lang').value = FIXED;
  $('langnav').replaceChildren(...[['', 'PeerTube'], ...langs.slice(0, 10).map(([c]) => [c, names(c)])].map(([c, n]) => { const a = el('a', c ? n : '★ Top'); a.href = base + (c ? `${c}/` : '') || './'; if (c === FIXED) a.setAttribute('aria-current', 'page'); return a; }));
  render();
}).catch(render);
