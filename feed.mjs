// feed.mjs — PeerTube.ro collector. Finds Romanian-language videos and working Romanian PeerTube instances.
// Used both by the 6-hourly GitHub Action (scripts/update.mjs) and, as a live fallback, by the page itself.
// ---- shared helpers (no dependencies; Node >= 24 and modern browsers) ----
import { readFileSync } from 'node:fs';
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
// Evidence per language = weighted function-word hits (diacritics folded, so "să"/"sa" are one word) + character-trigram profile
// coverage + script/diacritic hints. Linear time; input is capped. Romanian is accepted only if it clearly beats every other language.
const TRI_K = 0.9;
const NEED_S = 1.5;
const NEED_M = 2.0;
const NEED_L = 3.0;
const RATIO_LO = 1.5;
const RATIO_HI = 1.2;
const SHARE = 0.1;
const TRI_MIN_T = 12;
const TRI_GATE = 0.7;
const SOFT_MIN = 0.9;
const SOFT_RATIO = 1.0;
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
const TRI_RAW = {
  ca: 'es_ _de _la de_ la_ ar_ ent _a_ re_ _i_ _el _va _co _es _se ls_ _l_ tre men _al _qu que ue_ nt_ els _re ir_ ntr ns_ _me ia_ at_ res el_ an_ al_ er_ _pr _en les des en_ _un tar io_ esp com dor _ll ita ant _po tra per ra_ nen _le ans _te va_ nit pro est enc un_ _no _ca cio ure na_ sa_ pre vai aig ig_ ts_ van ca_ _pe ele _in nic gra ran ven _mo emp _an _fe ta_ nca ou_ str _ma man aci tat cia orm rmi mir it_ ana nar eta ard iu_ qui rib ui_ _ta or_ _si _am amb mb_ _di una _av avi via _mi tan ble le_ reu uni nir _pl pla lac _ce cen rar ini ici ave cor orr rre _pa ara ade _gr _ex exp ica ist ori rie ies _fa mol olt tem cal air _to tot _aj aju jud uda eni ime ome sta eri ria car nou di_ ost on_ ect ste tes _ad _do _ni evi tel _ab aba ban _d_ lli um_ tal all lle ret da_ ado _ri _tr ons iba rei _ve _bo sc_ rou mil _ar arr rri egi si_ ten nci ins nst seg egu gur eu_ alg lgu gun',
  cs: '_se sta _na _st _a_ li_ na_ im_ _po _pr ost ze_ ate ele ce_ se_ lav ti_ ek_ _de tar pri _do ani ci_ _ze _ro _je te_ vet je_ _sp spa _ob tel _ve nic sli avn vni nim ame est sti _os osl sla _za zac tek _me mez ezi zi_ ank si_ _vy _z_ ros pod ova sem em_ va_ ste uje _ne dos pan it_ et_ red ji_ at_ _ho odi din ne_ _te ho_ lid di_ eji _le oby byv yva vat le_ ves esn sni ice ses esl _hl hla nam mes _ab aby by_ avi vil ili aca cat _ja jar ara ra_ det eti pob obi bih iha hal aly ly_ tan nky ky_ zat ati tim imc mco co_ ars rsi vyp ypr pra rav ave vel eli rib ibe beh ehy hy_ _da dav vny nyc ych ch_ dob ob_ aro ta_ ode dek eko kov val al_ _vs vse _kd kdo do_ pom omo moh ohl hli _s_ _or org rga gan niz iza aci _ak akc kce _sl lib ibi bil il_ ris ist rok ok_ _bu bud ude de_ ava jes ets tsi _no nov stu tud udi die ie_ _uk uka kaz azu zuj ned edo tat nku ku_ _mu muz uze _ov ovl vli',
  de: 'en_ er_ _de ie_ _da die ich den cht ach _di sch und ein ten nd_ das _zu der che hen _un _ei _be ver _si _ve mme ier her ren as_ sie lte ch_ nn_ zu_ nde _st ere ss_ st_ ine chl _ko tig gen sen ht_ es_ ers amm em_ zen ntr tra len _um um_ ruh _fe ann wis sta _al alt ter _ge on_ te_ all ion tun fen ass _im im_ nac chs _ne neu stu hla laf nge hti hle nen ben men sse nic lie omm ner des fes sam sic _au dem _ze ent egi _fr fru eie ran _zw zwi isc and _wa ahr hre ges chi hte _vo _er erz rge ger rme mei ste dan bei gan nis ati tio nst tal ung geh _ha rac _na hst rde eue igt _sc ang gel is_ kon nze hig eit it_ ige _ka kan _fa feh ehl wac _bi _pr pro afe _me vie nsc _wi _ni me_ ins _se ric ig_ uss _ak akt _an wal ien in_ ler _fl kom _pi ick bew ewo woh ohn hne _do dor orf rfe rsa mel elt auf uf_ ral ale _pl pla lat atz tz_ beg gin inn uhl hli lin ing ngs gs_ fei ern rn_ _ki kin',
  en: '_th the he_ _an nd_ and ng_ ed_ ing _to to_ re_ _be er_ es_ for _yo you en_ at_ ts_ _fo in_ ent are tha hat _co on_ is_ _in _a_ _re _wa _is _wi rs_ ver _ha our ers _st all _ma or_ eve ou_ _on _ar an_ sta ly_ st_ _we _of _wh _ne est _ca com _se ll_ le_ _pr _no _fi _it ve_ _so ill ate te_ of_ one not ow_ rea ion ay_ it_ as_ ave her wee ld_ _fr _lo _ev ne_ nt_ _do ot_ use ur_ ome kin ce_ thi wit ith th_ al_ een ple pro ear _la can ry_ end _ho now _de et_ tur me_ _al ter ut_ _go ere ral old rom om_ who ad_ _he _wo _sh ack ty_ men hou ore _li ns_ _as _us ke_ _ba se_ ist _su _mu _sa lea lly tio _le _i_ _da _mo ice hin ead art hav pen red _sp _ch bet etw tal ls_ sto fro ong ho_ mis ext ew_ ws_ _ab ght any do_ _pa get mak ake _mi its res ove wil cat ch_ _if if_ ati hem _te ast day ste out tes ee_ was _vi age ath _ce cen tra ele nin hil twe tor rie ies han ery hel elp _or ven',
  eo: '_la la_ oj_ as_ is_ aj_ on_ _ka au_ kaj nte _in ant _de de_ ven _pl est ome ro_ ent kom _pr _ci _ma mo_ _en nto _vi _su _po _ko men int _ho ont _an ank pro _ke ke_ _re ndo en_ toj go_ _ku sur ur_ ntr tra sti ti_ enc noj ter er_ _du dum um_ tis sto ioj jn_ nta tau _ki _ve _es ran ova do_ ko_ dor orm vas oro res _se te_ cia umo sta mal ci_ io_ _lo gan vil lag ago kun eni _ce cen ra_ pla aco co_ por or_ _fe fes pri inf ano udo doj pli li_ hom omo moj kon ojn lon str _da iuj _he hel elp _ev rom sis non to_ os_ nko nda da_ _no _mo mon ras _do pov flu gi_ _fa kul ulo loj rek eko end _al ple kre esk rmi hor iti _te ono tig igo taj _ne ias kra rok ast ver ero le_ ia_ _bo _kr rka ena nas _au no_ alv fun el_ egi ins nst kci cio nci vi_ _pe pon unu ond log oga ila unv nve nis lac nco con rin tem emp mpo po_ nfa fan kur uri ris _bu bud _ag aga gaj _ra rak ako nti _hi his ist tor',
  es: '_de de_ os_ es_ as_ _la el_ _el _co _y_ la_ ent que _lo _en ue_ en_ ar_ ien los nte _se on_ _qu no_ do_ tra un_ _un te_ or_ ra_ _pr io_ ia_ las est _po des _ha tes pue _re com re_ _a_ sta _es _pe ant se_ _pa con aba cio to_ pro ion por _pu ntr ues res ta_ and ede esp dor ado ndo abi lo_ an_ _to tod _an ran _nu nue _su uen _ca aci ida dad _si _no _ac rio er_ _tr _vi sca _di go_ na_ hab par ara rar era cor orr tos ras _ma ore nta ace _mu _al gra odo ano mas str ued tar ad_ cia rec _ho hor ora _te _sa lla gur ro_ egu rab baj jo_ qui nsa ana per ert ier ero ron cen ele mie ima ver tre ori ria ias hac muc uch _ti tie emp po_ eci dos zar ome _fi eri nde uev _fa eno ect _me pac ali tas end ult sie tal men ido _in ins nst ala lar rta cer seg rid equ rro ajo ina vie ble ene _bu esc nes enc nci can mpr man sal ici pen _le ten le_ pre ya_ ita tan uni nie _pl pla _ce al_ omi enz',
  fr: 'es_ _le _de nt_ de_ ent les le_ re_ _et que er_ ue_ et_ ur_ _qu _re _la la_ ant _en _co te_ eur _po our _pr ne_ ez_ se_ _su _a_ is_ _pe ien _ma us_ _l_ pro _un on_ _pa _se ont tre res ous men ite _vo ts_ pou ns_ des eme lle _av ntr ire _to tou com che nts _vi ill son ce_ cou _au qui _ai it_ uve omm ati ion ure ier sse vou rs_ en_ _di _es est _so sur tra ete ut_ _on eta pen ens _d_ mai eve ven nne enc nde une _no man mme peu nce par ava eau _sa ave un_ sui vie _ch urs dis _si pos uis _ce nte end con tai oir aut ide ise ene nee ee_ ait and ouv il_ _me tio rec _do heu uit pas ere ard vez jou ive _fa iqu ons out au_ st_ ema ais me_ der _je je_ ose _li tan _pl ace _fe ter tal dan ist air ux_ ui_ aid ser cha ain ine cor ore gra ran nou vel nqu eil ste tes ir_ _he ele _be rde rer rre _jo _in ins nst sta don in_ are os_ hie _tr vai riv lem nes ass seu ute ech pre si_ mat ues',
  hu: '_a_ ek_ _me gy_ _az meg ak_ az_ ok_ sze tek en_ _ho hog ogy vas _ke et_ ott tt_ es_ egy lte _fo epe sz_ kez tet _ko koz egi ese ont nde nek ny_ _es _eg nt_ alu _os oss ssz ter ere ren unn nne nep lje jek _ta ava asz ete gye yer eke dek ozo zot aro _mi ben _id seb _re reg _to rte mes elt olg szo te_ seg end eny zer ert ore eg_ _le esz any _sz _al alv lva ron tja at_ ent kep ege sza zak ker _ja jak _fe udj dja jan nak kan _or lef _el an_ fol oly _cs sen omb _pe ped edi dig ig_ ezn ide _fa fal lu_ _la lak ako koi oi_ zeg gyu yul ult fot ote egu gun pel elj tav ezd zde det _gy rek kek _bo bod ode _fu fut utk tka kar roz ozt zta tak mik iko ozb zbe ido dos ose ebb bbe bek gi_ tor ort ten ene net ket sel _po pol lga gar arm rme est ste er_ egk gko kos osz zon nte min ind den enk nki kin ine _ak aki ki_ _se git ite ett dez ezv zve ven egs gsz erv rve vez eze zes ebe gig ige',
  it: 're_ to_ no_ _e_ _di di_ le_ are ent la_ ra_ _pr _co _il il_ _un lla ato ta_ ti_ _le che _pe _su ita _de per _in ro_ _ch he_ _la ne_ te_ _si _so ell tra con tti un_ gli li_ ono za_ io_ ima tor sta _se ett _no on_ tan son _ri er_ _l_ era _i_ _ha nno _tr men nta _tu _a_ pro and _ca ion _da na_ del si_ zio ni_ ann cor anc _an _st ori nto _or man sul ia_ one gio orn all _qu _pi est gia pri rim _te co_ gra azi tut utt ran nza ore ott nte _po _er qua tto ere tro _vi _gl ant nti _pa se_ zza cen ntr ggi iar ini so_ car lle anz ani ont ano _fa oro ess ssi ora nde str _pu ull _sp tar ma_ ce_ mi_ da_ ior rna oi_ _fi erc lo_ _ve chi ri_ _re ien una _gi dat pre tim pen do_ _ab _ne pia _ce egg niz izi ver han zia acc cco sto ie_ po_ nda col iut ven sso oss mo_ nco _gr de_ ost _ma can puo uo_ ire cit spe ist com _ag ult lti set tte evi _mo mol olt non _sc ard tam ame ura tta agg ten',
  la: 'um_ _in us_ it_ nt_ _et et_ is_ in_ _co _no es_ ter as_ ant _ma re_ _ho _vi ven unt er_ _qu qui _ad est ore em_ ni_ con _ut ut_ _ve nte _se rat omn omi ori ora _do hom min eni _es _am inc ae_ ro_ ini ent int nes _an ibu bus ati _or ius ost end iam am_ mor ult tat ate tem _su te_ _te _ex ta_ ion _ca st_ or_ nos _sa san lor ici ci_ _fo for ium ris ele are _cu ban _fa abu iqu qua mag str tra mni nib egi git ui_ tum _pr pro rom mo_ no_ ten _so som _me ria nim _la tis num sci iun men uit etu cit _fu _le tor one _de ato na_ _ci cum _tu ia_ ra_ _al col lae vic oro com omm onv ene ver eri _ce cel uer ri_ _ta tab sen bul ula uas nar rra aba atu tus _om tia adi diu era ran isi sit stu nov ste ndi lta ani imu den di_ _po sse se_ lti sua hor cte mnu vit _mu mul esc _lu lar rum _re _fl flu lum en_ _ei eiu _si erc rcu uum res aes ami niu ad_ ivi ect ex_ gio go_ cat to_ tu_ _ro oma',
  nl: 'en_ _de de_ _he et_ an_ het er_ men den te_ _te ver _en gen aan _in _va van in_ ere ren der sen _ve _ge ele pen _aa sla ent tra _be len ier nde sse ter een _da dat at_ _vo _ni nie _sl eve lap ape ken ome ers rs_ ame _op op_ cen ntr ale le_ _om om_ vie _ki end _tu tus uss raa _ou oud ede ert tel ees est ste ree ie_ geh _me ati tie st_ vol _gr gro _zo _ee zoe oek ek_ _to oon heu erm ten nen cht ht_ iet ens her _st str it_ _ko kom ick inw nwo won one ner _do dor orp rp_ _kw kwa wam _sa sam _ce ral _pl ple lei ein beg egi gin _le nte _vi kin ind _re _kr kra aam amp mpj pje jes es_ erw rwi wij ijl jl_ ude erh rha hal _la lan ang ng_ gel led rte eld lde _bu bur urg rge gem eme mee bed eda dan ank nkt kte _ie ied _di die _ha had ad_ eho hol olp lpe met _or org rga gan ani nis isa sat bel elo loo oof ofd fde _fe fee olg lge nd_ _ja jaa aar ar_ _no nog og_ rot ote zou ou_ _wo',
  pl: 'ie_ ze_ nie dzi rze _na na_ wie mie _ze sie _po _wi zie iec prz rzy ani _mi ali li_ _si ym_ ied edz zy_ _st ami _a_ _sp _la odz nia ia_ _i_ _pr _ro _je aja ja_ _do esz kan cy_ _ws si_ bra ate osn ny_ _dz eci ci_ bie dzy str tra gan mi_ sta tar _op opo wia ada ist tor zed ed_ lat iek ał_ zys orz _w_ acj cji ji_ arz eni eca cał łym _sw swi jes now pok _br _sn nu_ pły _za ros iu_ zin nik ele em_ oko ej_ jez ezd zdz dza zaj ies szk zka anc ncy wsi zeb ebr ral _gł gło łow own wny nym _pl pla lac acu cu_ _ab aby by_ _uc ucz czc zci cic ic_ poc ocz cza zat tek ek_ wio ios sny _bi ieg ega gał ały ły_ rag aga ana nam ars rsi pow owi iad dal _hi his sto ori rie spr at_ _bu bur urm rmi mis trz rz_ pod eko kow owa wał wsz szy yst stk tki kim im_ _kt kto pom omo mog ogl gli _or org rga niz iza zac _wy wyd yda dar zen _ob obi ysz szł zły rok oku ku_ iet eto to_ _be bed szc zcz cze',
  pt: 'de_ _de as_ os_ _co _e_ que _a_ _o_ es_ _pr ent _se ar_ _no ue_ nte ra_ te_ _qu com ara no_ _po em_ _os da_ ia_ _re am_ _as to_ res pro or_ um_ ao_ ado er_ ram tra _pa re_ _um dor tes _da se_ ca_ par _en _ma pre _ca sta ta_ _es cia ant ntr _in io_ ria nca cor is_ _ve lho _te tem dos _fa men ite sa_ dep esc enc _na _ce ini ici ver era anc orr rre vel nta ias uit ito gra ade ome est eri nda do_ pod ode tar pac rec ras por _do _at ura _pe alh rio _su ore _di ien go_ om_ ita _al dei aca ele rar nic rim _cr cri cas tre mai con ont ori ha_ _mu mui ama _ag ece _to tod iza ete _an nov emo apa dad cao esp eci end ora _sa orm gur aco iar epo poi ois ins nst ala egu che imp equ uen _tr rab aba bal ho_ qui iqu sca mpa pa_ nci co_ ert oss omp das per _ha tan eia uni na_ rac cen al_ pri ima rer _ba nqu nto ais elh hos ist tor emp mpo mar eu_ _aj aju jud uda zar _ev mo_ ser _ai ain',
  ro: '_in _de _si re_ _ca te_ _sa si_ ca_ le_ de_ ul_ sa_ are ii_ _pe est in_ ntr la_ ta_ ea_ ent _ma ele _cu ste it_ _la ori ar_ car ai_ at_ _pr _co int _po ate _se _o_ am_ ata tru sti tel ru_ iar tat ti_ _di ne_ tor au_ tre or_ mai na_ ine _am _au pen ri_ _ia ult _mu pe_ ie_ se_ rii _ce _a_ _re _es cu_ tar tit nta _or _st ita uti tul pro _vi _no _sp ite _te ni_ ra_ _ac _pa ile _da _su cat inc ari eni men _an va_ and dul til _ap imp _ra din pa_ aca ati asa sit tra ato put ara ani mul _fi ici man cul ura tie ica _ve per pre _pu chi unt ui_ una ala pri cop opi _ta mpl lor rea _va rat nt_ tea con ist rec ina nte _lu _tr zi_ _ai _fa ci_ ant nca za_ ple upa rez eca eze ei_ _as _fo uit _ad adu _pi gat rin pov ove ves rul tur uta toa oar un_ nou iu_ oat ect cit spe eci _do apt oam ame _nu act ezi ili par ere res _mi ech esc spu pun dac tem tin ide _du zit eme me_ _bi bin dis cut',
  sq: 'te_ ne_ _te _e_ dhe _ne he_ in_ me_ et_ _dh jet _me _pe per es_ oni _ke ni_ _sh _nd ete _gj se_ it_ esh _qe er_ ve_ sa_ _ng ga_ je_ mun end min _pr der rit ri_ nga _i_ gji ta_ ndi _se _nj nje _mu umi esi tet _rr sht re_ _di _u_ she _fe uar ill imi ere nin ave nde reg ist _ko _vj vje jit ith qe_ dih rje _vi sta edh on_ gju jum und oje tes aft _re jne _ek ite hte ker _ba ore ret hat tit _mb mbl hen en_ hes qen ndr fes est stu tua ar_ _fi fil lim ran ver emi mes ers rsa shu ari _tr tre ego gon ter _fa len oi_ the ihm _or zim jes hem em_ _do do_ _je im_ _ri esa mit nd_ koj _ku kuj _af fte ali lis kom man rri ate shm _pa par ara ra_ ume ine eni _lu mi_ rrj _li vij ijn erp udh _si sig igu gur uni ken _ha hap ire ues hme dis ka_ kon rin pro erk rko eki kip ipi pi_ ur_ at_ uri _es ban ano nor _fs fsh sha ati blo lod odh shi hin dro ror or_ lli pra anv nve res fem mij ije _vr',
  tr: 'in_ eri ele yor or_ ler lar _ya an_ kin nı_ dan nda da_ sın gin _ve _ge _ye iyo _sa ın_ ını ar_ _te ras ası man ve_ ni_ _bi _ko sak aki inl nle _ba aha arı asl _me rke _ar ara ınd en_ anl nla ard er_ _et igi ese se_ gel ece _da _bu uyu bir ir_ rma _uy ayı ini ile rin ya_ un_ ri_ bah har rın bas lan ıcı ama ak_ erk and _to top opl pla yas slı ıla ski rda edi anı etk tki nli lig _du enl mes den _he her lec buy gın _so rdi di_ eni uyk yku yı_ nsa san ant yet egi bil riy _uz gec mas _on ısı may kıy aya eli liy koy oyu yun sla ang ngı gıc cın _ku kut utl tla lam mak _ic ici cin mer kez ez_ mey eyd yda ndı dı_ _co coc ocu cuk ukl kla tez ezg zga gah ahl hla kos osa sar ark ken lıl _es esk ki_ _za zam _hi hik ika kay aye yel _an lat att ttı tı_ _be bel led diy iye ye_ ask ska kan duz uze zen len enm nme esi sin ine ne_ yar rdı dım ım_ _ed ede kes tes sek ekk kku kur ur_ ett'
};

const FOLDMAP = { ß: 'ss', ø: 'o', đ: 'd', ł: 'l', ı: 'i', æ: 'ae', œ: 'oe' };
const fold = (w) => w.normalize('NFD').replace(/\p{Mn}/gu, '').replace(/[ßøđłıæœ]/g, (c) => FOLDMAP[c]);
const WORDS = new Map();
for (const [l, s] of Object.entries(STOP)) for (const w of new Set(s.split(/\s+/).filter(Boolean).map((x) => fold(x.toLowerCase())))) { const a = WORDS.get(w) || []; if (!a.includes(l)) a.push(l); WORDS.set(w, a); }
// words that only Romanian has (after folding) count extra
const RO_ONLY_BONUS = 0.5;
const TRI = {};
for (const [l, s] of Object.entries(TRI_RAW)) { const a = s.split(' '), m = new Map(); a.forEach((t, i) => m.set(t, 1 - i / a.length)); TRI[l] = m; }
const NONLATIN = /[Ͱ-ϿЀ-ԯ԰-֏֐-׿؀-ۿ܀-ࣿऀ-෿฀-໿က-႟Ⴀ-ჿᄀ-ᇿ぀-ヿ㐀-䶿一-鿿가-힯]/u;
const NONLATIN_G = new RegExp(NONLATIN.source, 'gu');
// Cyrillic/Greek letters that look like Latin ones: used inside otherwise-Latin words to dodge detection
const LOOK = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', і: 'i', ѕ: 's', ј: 'j', ԁ: 'd', ԛ: 'q', ԝ: 'w', А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X', І: 'I', α: 'a', ο: 'o', ν: 'v', ρ: 'p', τ: 't', ι: 'i', κ: 'k', Α: 'A', Β: 'B', Ε: 'E', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X', Ζ: 'Z' };
const NAMED = { acirc: 'â', Acirc: 'Â', icirc: 'î', Icirc: 'Î', abreve: 'ă', Abreve: 'Ă', scedil: 'ş', Scedil: 'Ş', tcedil: 'ţ', Tcedil: 'Ţ', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ntilde: 'ñ', ouml: 'ö', uuml: 'ü', auml: 'ä', szlig: 'ß', amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>' };
const CHARS = [
  ['ro', /[ăĂșȘțȚ]/gu, 2.2], ['ro', /[ţŢ]/gu, 2.2], ['ro', /[şŞ]/gu, 0.8], ['tr', /[şŞ]/gu, 1.2], ['ro', /[âîÂÎ]/gu, 0.5],
  ['fr', /[éèêëçàùœ]/giu, 0.8], ['es', /[ñ¿¡]/gu, 2], ['pt', /[ãõ]/giu, 1.5], ['de', /[ßäöü]/giu, 1], ['hu', /[őű]/giu, 3],
  ['tr', /[ğıİ]/gu, 3], ['pl', /[łąężśćńź]/giu, 2.5], ['cs', /[řěůťďň]/giu, 2.5], ['eo', /[ĉĝĥĵŝŭ]/giu, 3], ['sq', /ë/giu, 0.8],
];
const MAXCHARS = 6000;

function normalizeText(input) {
  let s = String(input == null ? '' : input).slice(0, MAXCHARS * 2).normalize('NFKC');
  s = s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e) => {
    try {
      if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    } catch { return ' '; }
    return NAMED[e] ?? NAMED[e.toLowerCase()] ?? ' ';
  });
  s = s.replace(/[­​-‏‪-‮⁠-⁤﻿]/gu, '').normalize('NFC');
  return s.slice(0, MAXCHARS);
}

// linear-time tokenisation: URLs, e-mails and @mentions are dropped, #CamelCase hashtags are split into words
function words(s) {
  const out = []; out.tags = [];
  for (let tok of s.split(/\s+/u)) {
    if (!tok) continue;
    if (/^(https?:|www\.|ftp:)/i.test(tok) || tok.includes('@') || tok.includes('://')) continue;
    const isTag = tok[0] === '#';
    if (isTag) tok = tok.slice(1).replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2');
    for (let w of tok.match(/\p{L}[\p{L}\p{M}]*/gu) || []) {
      if (NONLATIN.test(w) && /[A-Za-zÀ-ɏ]/.test(w)) w = w.replace(/[^\u0000-ɏ]/gu, (c) => LOOK[c] || c); // mixed-script word: undo lookalikes
      out.push(w); out.tags.push(isTag);
    }
  }
  return out;
}

export function detectLang(input) {
  const s = normalizeText(input), ws = words(s), letters = ws.reduce((a, w) => a + w.length, 0);
  if (!letters) return { ro: false, lang: '', n: 0, conf: 0, ro_score: 0, other: 0 };
  const nl = (ws.join('').match(NONLATIN_G) || []).length;
  if (nl / letters > 0.25) return { ro: false, lang: 'non-latin', n: ws.length, conf: 1, ro_score: 0, other: 0 };
  const lw = ws.map((w) => w.toLowerCase()), fw = lw.map(fold), n = fw.length;
  const sc = {}; let roOnly = 0;
  for (const t of fw) { const a = WORDS.get(t); if (a) { for (const l of a) sc[l] = (sc[l] || 0) + 1 / a.length; if (a.length === 1 && a[0] === 'ro') roOnly++; } }
  sc.ro = (sc.ro || 0) + roOnly * RO_ONLY_BONUS;
  const joined = lw.filter((_, i) => !ws.tags[i]).join(' ');
  for (const [l, re, w] of CHARS) { const c = (joined.match(re) || []).length; if (c) sc[l] = (sc[l] || 0) + Math.min(c, 4) * w; }
  // trigram coverage, scaled so that a 12-word sentence of its own language scores about as much as its function words
  let T = 0; const tri = {};
  for (const w of fw) { if (w.length < 2) continue; const p = '_' + w + '_'; for (let i = 0; i + 3 <= p.length; i++) { T++; const t = p.slice(i, i + 3); for (const l in TRI) { const v = TRI[l].get(t); if (v) tri[l] = (tri[l] || 0) + v; } } }
  let triRo = 0, triBest = 0;
  if (T) for (const l in tri) { const v = tri[l] / T; if (l === 'ro') triRo = v; else if (v > triBest) triBest = v; sc[l] = (sc[l] || 0) + v * Math.min(T, 60) * TRI_K; }
  const ro = sc.ro || 0;
  let best = '', bv = 0;
  for (const [l, v] of Object.entries(sc)) if (l !== 'ro' && v > bv) { best = l; bv = v; }
  const need = n <= 3 ? NEED_S : n <= 8 ? NEED_M : NEED_L;
  const yes = ro >= need && ro >= (ro >= 3 ? RATIO_HI : RATIO_LO) * bv && (n < 6 || ro / n >= SHARE) && (T < TRI_MIN_T || triRo >= TRI_GATE * triBest);
  const r1 = (x) => Math.round(x * 10) / 10;
  return { ro: yes, lang: yes ? 'ro' : (bv > 0 ? best : ''), n, conf: r1(ro - bv), ro_score: r1(ro), other: r1(bv) };
}
// text has no linguistic evidence at all (names, numbers, emoji…): caller may fall back to host/declared-language priors
export const unscorable = (r) => !r.ro && r.n <= 5 && (r.lang === '' || r.lang === undefined) && r.lang !== 'non-latin';
// accept a text: strictly Romanian, or (declared Romanian AND from a host that is demonstrably Romanian) with weak-but-uncontradicted evidence
export function acceptRo(r, declared, trusted) {
  if (r.ro) return true;
  if (!declared || !trusted || r.lang === 'non-latin') return false;
  return unscorable(r) || (r.ro_score >= SOFT_MIN && r.ro_score >= SOFT_RATIO * r.other);
}
export const isRomanian = (text) => detectLang(text).ro;
// hosts whose own content proves they are Romanian: >=2 strictly-Romanian items and >=40% of their sample
export function trustedHosts(items, getHost, getRo) {
  const st = new Map();
  for (const it of items) { const h = getHost(it); if (!h) continue; const x = st.get(h) || { ro: 0, n: 0 }; x.n++; if (getRo(it)) x.ro++; st.set(h, x); }
  const out = new Set(); for (const [h, x] of st) if (x.ro >= 2 && x.ro / x.n >= 0.4) out.add(h);
  return { trusted: out, stats: st };
}


// ---------- family-friendly and quality filter (shared by the portal and the Top) ----------
const plain = (s) => String(s ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase();
const UNFIT = new RegExp('(?<![\\p{L}\\p{N}])(?:' + [
  // adult
  'nsfw', 'porn\\p{L}*', 'xxx', 'hentai', 'nud[ei]', 'nudes', 'nudity', 'nuditate', 'sex', 'sexe', 'sexo', 'sexy', 'sexual\\p{L}*', 'erotic\\p{L}*', 'onlyfans', 'lewd', 'fetish', 'escort\\p{L}*', 'порно\\p{L}*', 'секс\\p{L}*', 'hazbin', 'helluva',
  // violence, profanity, drugs, gambling
  'gore', 'behead\\p{L}*', 'decapit\\p{L}*', 'public execution', 'إعدام', 'اعدام', 'مقتل', 'massacre\\p{L}*', 'masacru\\p{L}*', 'tortur\\p{L}*', 'murder\\p{L}*', 'rape', 'viol', 'violat\\p{L}', 'suicid\\p{L}*', 'accident(?:e|s|ul|ului)?', 'blesses par', 'fuck\\p{L}*', 'shit', 'bitch', 'pula', 'muie', 'futu\\p{L}*',
  'cocaine', 'heroin\\p{L}?', 'cannabis', 'marijuana', 'casino\\p{L}*', 'cazino\\p{L}*', 'betting', 'pariuri', 'jackpot',
  // medical misinformation and conspiracy theories
  'ivermectin\\p{L}*', 'antivax\\p{L}*', 'plandemi\\p{L}*', 'chemtrail\\p{L}*', 'flat ?earth', 'qanon', 'meryl nass', 'glidden', 'coldwell', '(?:adevar\\p{L}*|ascuns\\p{L}*)[^.]{0,40}(?:vaccin|chimioterap|cancer)\\p{L}*', 'vaccin\\p{L}*[^.]{0,40}(?:mercur|formaldehid|autism)\\p{L}*', 'chimioterapi\\p{L}*', 'cancerul nu\\b',
  // unauthorised re-uploads
  'dublat\\p{L}*', 'film (?:nou|complet|intreg)', 'full movie', 'pelicula completa', 'ქართულად', 'torrent', 'crack(?:ed)?', 'keygen',
].join('|') + ')(?![\\p{L}\\p{N}])', 'u');
const BAD_CHANNELS = /^(nicolae ?fericitu|shining light studios|portalul timpului.*)$/;
const RAW_NAME = /^(?:vid|video|video-output|img|pxl|mov|dsc|wa)[-_ ]?[\w-]*\d{4,}|\.(?:ts|mp4|mov|mkv|avi|webm)$|\bpage ?\d+$/i;
// War and violence, and titles that look like unauthorised film re-uploads: kept out of a family page.
const SENSITIVE = /\b(gaza|genocid\w*|war crimes?|wars? in|guerra|guerre|krieg|r[ăa]zboi\w*|massacre\w*|masacr\w*|killed|killing|murder\w*|bombing|airstrikes?|terror\w*|horrors?|execution|suicide)\b|война|війна|геноцид/i;
const PIRACY = /\b(film completo|full movie|pel[ií]cula completa|film complet|ganzer film|film subtitrat|sub[ -]?ita|in streaming|streaming (ita|vf|vostfr))\b/i;
// Hand-maintained block list: addresses, servers or words (blocked.json).
const LIST = JSON.parse(readFileSync(new URL('blocked.json', import.meta.url), 'utf8'));
export const blocked = ({ url = '', title = '' }) => SENSITIVE.test(title) || PIRACY.test(title) || LIST.urls.includes(url) || LIST.hosts.some((h) => url.startsWith(`https://${h}/`)) || LIST.words.some((w) => title.toLowerCase().includes(w.toLowerCase()));
export const familyFriendly = ({ url = '', title = '', desc = '', tags = [], channel = '' }) =>
  !blocked({ url, title }) && !UNFIT.test(plain(`${title}. ${desc}. ${tags.join(' ')}. ${channel}`).normalize('NFC')) && !BAD_CHANNELS.test(plain(channel).trim());
// at least a minute long, a real title (not a camera file name)
export const goodQuality = ({ title = '', duration = 0 }) => duration >= 60 && title.trim().length >= 8 && !RAW_NAME.test(title.trim());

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
    licence: v.licence?.id ? clean(v.licence.label, 60) : '',
    duration: num(v.duration), views: num(v.views, 1e10), likes: num(v.likes, 1e9),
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
  return arr(j?.data).filter(okVideo).map((v) => normVideo(v, queriedHost)).filter((v) => v && familyFriendly(v) && goodQuality(v)).map((v) => (declared ? { ...v, declared: true } : v));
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
  try { roVideos = num((await getJSON(`https://${host}/api/v1/videos?count=1&languageOneOf=${CONFIG.lang}&nsfw=false&isLocal=true`, 8000)).total, 1e9); } catch { /* optional */ }
  try { localTotal = num((await getJSON(`https://${host}/api/v1/videos?count=1&nsfw=false&isLocal=true`, 8000)).total, 1e9); } catch { /* optional */ }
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
