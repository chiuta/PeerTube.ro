// Thumbnails come from third-party servers, which see the visitor's IP address: they load only after consent.
(() => {
  const KEY = 'img-ok';
  let ok = false;
  try { ok = localStorage.getItem(KEY) === '1'; } catch { /* storage blocked */ }
  window.pimg = (im, src) => { if (ok) im.src = src; else im.hidden = true; };
  const ro = /^ro/i.test(document.documentElement.dataset.fixed || navigator.language);
  const bar = document.createElement('p'), b = document.createElement('button'), a = document.createElement('a');
  bar.className = 'imgbar'; b.type = 'button'; a.href = '/confidentialitate.html'; a.textContent = ro ? 'Detalii' : 'Details';
  b.textContent = ok ? (ro ? '🖼 Ascunde miniaturile' : '🖼 Hide thumbnails') : (ro ? '🖼 Arată miniaturile (se încarcă de pe serverele sursă)' : '🖼 Show thumbnails (loaded from the source servers)');
  b.onclick = () => { try { localStorage.setItem(KEY, ok ? '0' : '1'); } catch { ok = !ok; return; } location.reload(); };
  bar.append(b, ' ', a);
  const host = document.querySelector('.tools') || document.querySelector('#azi .toolbar');
  if (host) host.after(bar);
})();
