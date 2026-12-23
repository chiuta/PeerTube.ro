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
  ro: { sub: 'Ce e mai apreciat în fediverse, actualizat zilnic', all: 'Toate', q: 'Caută', langs: 'Orice limbă', upd: 'Actualizat', none: 'Nimic de afișat.', home: 'Portalul PeerTube.ro', note: 'Conținutul aparține autorilor. Doar servere dintr-o listă curată, cu filtru pentru conținut sensibil.', ev: 'Eveniment' },
  en: { sub: 'The most appreciated posts in the PeerTube, updated daily', all: 'All', q: 'Search', langs: 'Any language', upd: 'Updated', none: 'Nothing to show.', home: 'PeerTube.ro portal', note: 'Content belongs to its authors. Selected servers only, with a sensitive-content filter.', ev: 'Event' } };
const $ = (id) => document.getElementById(id);
const FIXED = document.documentElement.dataset.fixed || '';
let L = FIXED ? (T[FIXED] ? FIXED : 'en') : /^ro/i.test(navigator.language) ? 'ro' : 'en', data = { items: [] }, shown = 30;
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt) e.textContent = txt; if (cls) e.className = cls; return e; };
const link = (url, node) => { const a = el('a'); a.href = url; a.rel = 'noopener noreferrer'; a.target = '_blank'; a.append(node); return a; };
const when = (d) => new Date(d).toLocaleDateString(L, { day: 'numeric', month: 'short', year: 'numeric' });
const C = {"ro": {"sort": "Sortare", "score": "Scor", "likes": "Aprecieri", "views": "Vizualizări", "new": "Cele mai noi", "old": "Cele mai vechi", "inst": "Instanță", "rank": "Locul", "win": "publicat în ultimele {d} zile", "why": "De ce e în top"}, "en": {"sort": "Sort", "score": "Score", "likes": "Likes", "views": "Views", "new": "Newest", "old": "Oldest", "inst": "Instance", "rank": "Rank", "win": "published in the last {d} days", "why": "Why it is here"}, "de": {"sort": "Sortieren", "score": "Punkte", "likes": "Likes", "views": "Aufrufe", "new": "Neueste", "old": "Älteste", "inst": "Instanz", "rank": "Platz", "win": "in den letzten {d} Tagen veröffentlicht", "why": "Warum hier"}, "fr": {"sort": "Trier", "score": "Score", "likes": "J’aime", "views": "Vues", "new": "Plus récentes", "old": "Plus anciennes", "inst": "Instance", "rank": "Rang", "win": "publié ces {d} derniers jours", "why": "Pourquoi ici"}, "es": {"sort": "Ordenar", "score": "Puntuación", "likes": "Me gusta", "views": "Visualizaciones", "new": "Más recientes", "old": "Más antiguos", "inst": "Instancia", "rank": "Puesto", "win": "publicado en los últimos {d} días", "why": "Por qué está aquí"}, "it": {"sort": "Ordina", "score": "Punteggio", "likes": "Mi piace", "views": "Visualizzazioni", "new": "Più recenti", "old": "Meno recenti", "inst": "Istanza", "rank": "Posizione", "win": "pubblicato negli ultimi {d} giorni", "why": "Perché è qui"}, "pt": {"sort": "Ordenar", "score": "Pontuação", "likes": "Gostos", "views": "Visualizações", "new": "Mais recentes", "old": "Mais antigos", "inst": "Instância", "rank": "Posição", "win": "publicado nos últimos {d} dias", "why": "Porque está aqui"}, "nl": {"sort": "Sorteren", "score": "Score", "likes": "Likes", "views": "Weergaven", "new": "Nieuwste", "old": "Oudste", "inst": "Instantie", "rank": "Plaats", "win": "gepubliceerd in de laatste {d} dagen", "why": "Waarom hier"}};
const CH = { ro: 'canal', en: 'channel', de: 'Kanal', fr: 'chaîne', es: 'canal', it: 'canale', pt: 'canal', nl: 'kanaal' };
const SORTS = { score: (a, b) => b.score - a.score, likes: (a, b) => b.likes - a.likes || b.score - a.score, views: (a, b) => b.views - a.views,
  new: (a, b) => Date.parse(b.date) - Date.parse(a.date), old: (a, b) => Date.parse(a.date) - Date.parse(b.date), inst: (a, b) => a.server.localeCompare(b.server) || b.score - a.score };
function why(i) {
  const c = C[L] || C.en, n = (x) => (x || 0).toLocaleString(L);
  return el('small', `${c.why}: ${c.rank} ${i.rank} · ${c.score} ${n(i.score)} = ${i.views > 1e5 ? `${n(1e5)} (max.; ${n(i.views)})` : n(i.views)} ${c.views.toLowerCase()} + 5 × ${n(i.likes)} ${c.likes.toLowerCase()} · ${c.win.replace('{d}', i.window)} · max. ${i.window === 14 && !FIXED ? `2/${CH[L] || CH.en}, 3/${c.inst.toLowerCase()}` : `3/${CH[L] || CH.en}`}`, 'why');
}
function card(i) {
  const c = el('article');
  if (i.image) { const im = el('img'); im.src = i.image; im.alt = ''; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer'; im.onerror = () => im.remove(); const a = link(i.url, im); a.tabIndex = -1; c.append(a); }
  const b = el('div');
  b.append(el('small', `${i.server} · ${i.event ? `${T[L].ev}: ${when(i.event)}` : when(i.date)}`));
  const h = el('h2'); h.append(link(i.url, i.title || i.text.slice(0, 90))); b.append(h);
  if (i.text && i.text !== i.title) b.append(el('p', i.text.length > 220 ? i.text.slice(0, 220) + '…' : i.text));
  if (i.author) b.append(el('small', i.author));
  b.append(why(i)); c.append(b); return c;
}
function render() {
  const t = T[L], q = $('q').value.trim().toLowerCase(), lang = FIXED ? '' : $('lang').value;
  document.documentElement.lang = FIXED || L; $('sub').textContent = t.sub; $('q').placeholder = t.q; $('home').textContent = t.home; $('note').textContent = t.note;
  $('upd').textContent = data.updated ? `${t.upd}: ${when(data.updated)}` : '';
  if (!FIXED) $('lang').options[0].textContent = t.langs;
  const s = C[L] || C.en;
  $('sort').setAttribute('aria-label', s.sort);
  for (const o of $('sort').options) o.textContent = `${s.sort}: ${o.value === 'new' || o.value === 'old' ? s[o.value] : s[o.value].toLowerCase()}`;
  const list = data.items.filter((i) => (!lang || i.lang === lang) && (!q || `${i.title} ${i.text} ${i.author}`.toLowerCase().includes(q)));
  list.sort(SORTS[$('sort').value] || SORTS.score);
  const out = list.slice(0, shown).map(card);
  $('feed').replaceChildren(...(out.length ? out : [el('p', t.none)]));
  $('more').hidden = list.length <= shown;
}
$('q').oninput = (() => { shown = 30; render(); });
$('lang').onchange = () => { location.href = `${FIXED ? '../' : ''}${$('lang').value ? $('lang').value + '/' : ''}`; };
$('sort').onchange = () => { shown = 30; render(); };
$('more').onclick = () => { shown += 30; render(); };
$('ui').hidden = !!FIXED;
$('ui').onclick = () => { L = L === 'ro' ? 'en' : 'ro'; render(); };
const names = (c) => { try { return new Intl.DisplayNames([c], { type: 'language' }).of(c); } catch { return c; } };
const get = (u) => fetch(u, { cache: 'no-cache' }).then((r) => r.json());
get('data.json').then(async (d) => {
  data = d;
  const langs = d.languages || (await get('../data.json')).languages || {};
  Object.keys(langs).sort().forEach((c) => $('lang').add(new Option(names(c), c)));
  $('lang').value = FIXED;
  render();
}).catch(render);
