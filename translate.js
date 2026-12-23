// Translate titles into one chosen language, on the device (browser Translator API). Nothing is sent to external services.
(() => {
  const SEL = '.vtitle, #feed h2 a, #latest h3 a';
  const LANGS = 'ro en de fr es it pt nl hu pl cs sk bg el uk ru tr sr hr sq sv da fi ja zh ar'.split(' ');
  const ro = () => document.documentElement.lang === 'ro';
  const get = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
  const host = document.querySelector('.tools') || document.querySelector('#azi .toolbar');
  if (!host) return;
  const box = document.createElement('span'), pick = document.createElement('select'), note = document.createElement('small');
  box.className = 'trbox'; note.setAttribute('role', 'status'); pick.setAttribute('aria-label', 'Traducere titluri / Translate titles');
  const names = (c) => { try { return new Intl.DisplayNames([c], { type: 'language' }).of(c); } catch { return c; } };
  pick.append(new Option('🌐 Original', ''), ...LANGS.map((c) => new Option(`🌐 ${names(c)}`, c)));
  pick.value = get('tr-lang'); box.append(pick, note); host.append(box);
  const made = new Map(), done = new Map();
  const translator = (from, to) => {
    const k = `${from}>${to}`;
    if (!made.has(k)) made.set(k, self.Translator.create({ sourceLanguage: from, targetLanguage: to }).catch((e) => { made.delete(k); throw e; }));
    return made.get(k);
  };
  let running = false, again = false;
  async function apply() {
    if (running) { again = true; return; }
    running = true;
    const to = pick.value; let failed = 0;
    note.textContent = '';
    if (to && !('Translator' in self)) {
      note.textContent = ro() ? 'Browserul nu poate traduce aici. Folosește „Tradu pagina” din meniul lui.' : 'This browser cannot translate here. Use “Translate page” from its menu.';
    }
    for (const el of document.querySelectorAll(SEL)) {
      const from = el.closest('[lang]:not(html)')?.lang || el.dataset.lang || 'ro';
      el.lang ||= from; el.dataset.lang ||= el.lang;
      el.dataset.orig ??= el.textContent;
      let text = el.dataset.orig, lang = el.dataset.lang;
      if (to && to !== lang && 'Translator' in self) {
        const k = `${to}|${text}`;
        try {
          if (!done.has(k)) done.set(k, await (await translator(lang, to)).translate(text));
          text = done.get(k); lang = to;
        } catch { failed++; }
      }
      if (el.textContent !== text) el.textContent = text;
      el.lang = lang; el.title = text === el.dataset.orig ? '' : el.dataset.orig;
    }
    if (failed) note.textContent = ro() ? `${failed} titluri au rămas în original.` : `${failed} titles kept in the original.`;
    running = false;
    if (again) { again = false; apply(); }
  }
  pick.addEventListener('change', () => { set('tr-lang', pick.value); apply(); });
  let timer;
  new MutationObserver((list) => {
    if (list.every((m) => m.target.closest?.('.trbox') || m.target.matches?.(SEL))) return;
    clearTimeout(timer); timer = setTimeout(apply, 200);
  }).observe(document.body, { childList: true, subtree: true });
  apply();
})();
